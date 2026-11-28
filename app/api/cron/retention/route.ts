import { NextRequest, NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { transaction } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Pulizia automatica dei dati (termini approvati dal titolare il 28/11/2026).
 *
 * - Iscrizioni e check-in (registrations, con registration_events, communications e le
 *   righe di campaign_sends collegate): 12 mesi dopo la data dell'evento della loro fascia
 *   (open_day_slots.event_date), per ogni edizione (open-days-2026, natale-2026, ...).
 * - Richieste di preventivo (contact_requests): 24 mesi da created_at. La tabella non ha una
 *   colonna di ultimo contatto (email_sent_at è solo l'avviso al team, subito dopo l'invio).
 * - Registro delle scelte cookie (consent_log): 24 mesi da created_at.
 * - email_suppressions NON viene mai toccata: è la lista di chi si è disiscritto e serve a
 *   non scrivergli più (art. 21 GDPR, art. 130 Codice privacy). Contiene solo l'indirizzo.
 *
 * Di default è una PROVA A SECCO: transazione READ ONLY che conta e non cancella nulla.
 * Cancella davvero solo con RETENTION_PURGE_ENABLED=true.
 * Stessa protezione del cron comunicazioni: Authorization: Bearer <CRON_SECRET>.
 * La query equivalente da lanciare a mano è in db/retention-dry-run.sql.
 */

const REGISTRATION_MONTHS = 12;
const CONTACT_REQUEST_MONTHS = 24;
const CONSENT_LOG_MONTHS = 24;

/** Iscrizioni scadute: la fascia è di oltre 12 mesi fa (data italiana). */
const EXPIRED_REGISTRATIONS = `
  SELECT r.id FROM registrations r
  JOIN open_day_slots s ON s.id = r.slot_id
  WHERE (s.event_date + interval '${REGISTRATION_MONTHS} months') < (now() AT TIME ZONE 'Europe/Rome')::date`;

type Step = { table: string; where: string; optional?: boolean };

/** Ordine di cancellazione: prima le tabelle figlie, poi registrations (rispetta le FK). */
const STEPS: Step[] = [
  // campaign_sends ha ON DELETE SET NULL: senza questa riga l'email resterebbe nel registro.
  // Le righe già orfane (iscrizione cancellata a mano) seguono lo stesso termine di 12 mesi.
  {
    table: 'campaign_sends', optional: true,
    where: `registration_id IN (${EXPIRED_REGISTRATIONS})
      OR (registration_id IS NULL AND created_at < now() - interval '${REGISTRATION_MONTHS} months')`,
  },
  // Cancellate comunque in cascata con registrations: le esplicitiamo per contarle.
  { table: 'registration_events', where: `registration_id IN (${EXPIRED_REGISTRATIONS})` },
  { table: 'communications', where: `registration_id IN (${EXPIRED_REGISTRATIONS})` },
  { table: 'registrations', where: `id IN (${EXPIRED_REGISTRATIONS})` },
  { table: 'contact_requests', optional: true, where: `created_at < now() - interval '${CONTACT_REQUEST_MONTHS} months'` },
  { table: 'consent_log', optional: true, where: `created_at < now() - interval '${CONSENT_LOG_MONTHS} months'` },
];

type Outcome = {
  mode: 'dry-run' | 'purge';
  counts: Record<string, number>;
  registrationsByEdition: Record<string, number>;
  missingTables: string[];
};

async function run(client: PoolClient, purge: boolean): Promise<Outcome> {
  // La prova a secco non può scrivere: qualsiasi DELETE fallirebbe.
  if (!purge) await client.query('SET TRANSACTION READ ONLY');
  await client.query(`SET LOCAL statement_timeout = '40s'`);

  const existing = await client.query<{ name: string; present: boolean }>(
    `SELECT t AS name, to_regclass('public.' || t) IS NOT NULL AS present
     FROM unnest($1::text[]) AS t`,
    [STEPS.map(step => step.table)],
  );
  const present = new Set(existing.rows.filter(row => row.present).map(row => row.name));
  const missingTables = STEPS.filter(step => !present.has(step.table)).map(step => step.table);
  const required = missingTables.filter(table => !STEPS.find(step => step.table === table)?.optional);
  if (required.length) throw new Error(`Tabelle mancanti: ${required.join(', ')}`);

  const byEdition = await client.query<{ edition: string; n: number }>(
    `SELECT edition, count(*)::int AS n FROM registrations WHERE id IN (${EXPIRED_REGISTRATIONS}) GROUP BY edition ORDER BY edition`,
  );

  const counts: Record<string, number> = {};
  for (const step of STEPS) {
    if (!present.has(step.table)) continue;
    // I nomi di tabella vengono solo da STEPS (costanti), mai dall'esterno.
    const sql = purge
      ? `DELETE FROM ${step.table} WHERE ${step.where}`
      : `SELECT count(*)::int AS n FROM ${step.table} WHERE ${step.where}`;
    const result = await client.query<{ n: number }>(sql);
    counts[step.table] = purge ? (result.rowCount ?? 0) : (result.rows[0]?.n ?? 0);
  }

  return {
    mode: purge ? 'purge' : 'dry-run',
    counts,
    registrationsByEdition: Object.fromEntries(byEdition.rows.map(row => [row.edition, row.n])),
    missingTables,
  };
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const purge = process.env.RETENTION_PURGE_ENABLED === 'true';
  try {
    const outcome = await transaction(client => run(client, purge));
    // Solo conteggi: nessun dato personale nei log.
    console.log('[retention]', JSON.stringify(outcome));
    return NextResponse.json({
      ...outcome,
      terms: {
        registrations: `${REGISTRATION_MONTHS} mesi dopo la data dell'evento della fascia`,
        contact_requests: `${CONTACT_REQUEST_MONTHS} mesi da created_at`,
        consent_log: `${CONSENT_LOG_MONTHS} mesi da created_at`,
        email_suppressions: 'conservata (lista di chi si è disiscritto)',
      },
      note: purge
        ? 'Cancellazione eseguita.'
        : 'Prova a secco: nulla è stato cancellato. Per cancellare impostare RETENTION_PURGE_ENABLED=true.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Unknown error';
    console.error('[retention] errore', message);
    return NextResponse.json({ error: 'Pulizia non riuscita', mode: purge ? 'purge' : 'dry-run' }, { status: 500 });
  }
}
