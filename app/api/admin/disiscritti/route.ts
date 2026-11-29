import { loadSuppressions, suppressionSourceLabel } from '@/lib/suppressions';

export const dynamic = 'force-dynamic';

function csvCell(value: unknown) {
  const s = value == null ? '' : String(value);
  // Neutralizza le formule quando il file viene aperto in Excel.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** CSV della lista disiscritti (/admin/disiscritti). Area staff, protetta dal proxy. */
export async function GET() {
  const rows = await loadSuppressions();
  const header = ['disiscritto_il', 'email', 'origine'];
  const lines = rows.map(r => [r.created, r.email, suppressionSourceLabel(r.source)]);
  const body = '﻿' + [header, ...lines].map(row => row.map(csvCell).join(';')).join('\r\n');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="damai-disiscritti-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
