import { NextRequest, NextResponse } from 'next/server';
import { transaction } from '@/lib/db';
import { EVENT } from '@/lib/event';
import { ARCHIVE_READ_ONLY_MESSAGE, isArchivedRegistration } from '@/lib/edition-guard';
import { queueThankYou } from '@/lib/communications';
import { trackMetaEvent } from '@/lib/meta-capi';

/**
 * Check-in dello staff: registra solo l'INGRESSO (scansione del QR).
 * Uscita e cadeau non sono previsti: la permanenza è di 30 minuti per fascia.
 */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const token = String(form.get('token') || '');
  const action = String(form.get('action') || 'entry');
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new NextResponse('Token non valido', { status: 400 });
  if (action === 'exit' || action === 'gift') {
    return new NextResponse('Uscita e cadeau non sono previsti per questo evento: si registra solo l’ingresso', { status: 400 });
  }
  if (action !== 'entry') return new NextResponse('Azione non valida', { status: 400 });

  const result = await transaction(async client => {
    const found = await client.query<{
      id: string; status: string; registration_code: string; marketing_consent: boolean;
      email: string; phone: string; first_name: string; last_name: string;
    }>(
      `SELECT id::text, status, registration_code, marketing_consent, email, phone, first_name, last_name
       FROM registrations WHERE qr_token=$1::uuid AND edition=$2 FOR UPDATE`, [token, EVENT.edition]
    );
    if (!found.rowCount) return { ok: false as const, code: 404, message: 'Registrazione non trovata' };
    const row = found.rows[0];
    if (row.status === 'cancelled') return { ok: false as const, code: 409, message: 'Registrazione annullata' };

    // Scansione ripetuta: nessun effetto (stato, eventi e ringraziamento restano unici).
    if (row.status === 'registered') {
      await client.query(`UPDATE registrations SET status='checked_in', checked_in_at=now(), updated_at=now() WHERE id=$1`, [row.id]);
      await client.query(`INSERT INTO registration_events (registration_id,event_type,metadata) VALUES ($1,'checked_in','{}'::jsonb)`, [row.id]);
      await queueThankYou(client, row.id);
      // Consenso agli annunci: è salvato nell'evento 'registered' (consents.ads). Le iscrizioni
      // precedenti alla separazione dei consensi non lo hanno: per loro vale "no".
      const ads = await client.query<{ ads: boolean | null }>(
        `SELECT (metadata->'consents'->>'ads')::boolean AS ads FROM registration_events
         WHERE registration_id=$1 AND event_type='registered' AND (metadata->'consents'->>'separated')::boolean IS TRUE
         ORDER BY created_at LIMIT 1`, [row.id]
      );
      return { ok: true as const, firstEntry: { ...row, adsConsent: ads.rows[0]?.ads === true } };
    }
    return { ok: true as const, firstEntry: null };
  });

  // Meta Conversions API: presenza effettiva, solo al primo ingresso e solo con il consenso agli
  // annunci personalizzati (non basta quello alle comunicazioni).
  // action_source 'physical_store': la conversione avviene di persona in sede (non sul sito e non
  // generata in automatico da un sistema). Niente IP/user agent: sarebbero quelli dello staff.
  if (result.ok && result.firstEntry?.adsConsent) {
    const guest = result.firstEntry;
    trackMetaEvent(guest.id, {
      eventName: 'Attended',
      eventId: `att-${guest.registration_code}`,
      actionSource: 'physical_store',
      user: { email: guest.email, phone: guest.phone, firstName: guest.first_name, lastName: guest.last_name },
      customData: { content_name: 'christmas_village_2026' },
    });
  }

  if (!result.ok) {
    if (result.code === 404 && await isArchivedRegistration('qr_token', token)) return new NextResponse(ARCHIVE_READ_ONLY_MESSAGE, { status: 409 });
    return new NextResponse(result.message, { status: result.code });
  }
  return NextResponse.redirect(new URL(`/admin/checkin/${token}?ok=entry`, req.url), 303);
}
