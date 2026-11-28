import { NextRequest } from 'next/server';
import { CURRENT_EDITION, findEdition } from '@/lib/event';
import { loadChannelReport } from '@/lib/channel-report';

export const dynamic = 'force-dynamic';

function csvCell(value: unknown) {
  const s = value == null ? '' : String(value);
  return `"${s.replaceAll('"','""')}"`;
}

/** CSV del report /admin/fonti: gli stessi aggregati della pagina, nessun dato personale. */
export async function GET(req: NextRequest) {
  // `ed` assente = edizione corrente; valore non in allowlist = richiesta rifiutata.
  const requested = req.nextUrl.searchParams.get('ed');
  const edition = requested ? findEdition(requested) : CURRENT_EDITION;
  if (!edition) return new Response('Edizione non valida', { status: 400 });

  const { channels, campaigns, total } = await loadChannelReport(edition);
  const header = ['tabella', 'canale', 'campagna', 'inserzione', 'iscrizioni_attive', 'persone', 'ingressi_persone', 'ingressi_iscrizioni', 'quota_iscrizioni_pct'];
  const rows: unknown[][] = [
    ...channels.map((r) => ['canale', r.channel, '', '', r.registrations, r.people, r.enteredPeople, r.entered, r.share.toFixed(1).replace('.', ',')]),
    ['totale', 'Totale', '', '', total.registrations, total.people, total.enteredPeople, total.entered, total.registrations ? '100,0' : ''],
    ...campaigns.map((r) => ['campagna', r.channel, r.campaign, r.content, r.registrations, r.people, r.enteredPeople, r.entered, '']),
  ];
  const body = '﻿' + [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="damai-fonti-${edition.id}-${new Date().toISOString().slice(0,10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
