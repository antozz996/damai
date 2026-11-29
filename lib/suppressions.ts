import { query } from '@/lib/db';

/** Riga della lista di chi si è disiscritto dalle comunicazioni promozionali (tabella email_suppressions). */
export type SuppressionRow = { email: string; source: string; created: string };

export const SUPPRESSION_SOURCE_LABEL: Record<string, string> = {
  unsubscribe_link: 'Link di disiscrizione nell’email',
};

export function suppressionSourceLabel(source: string): string {
  return SUPPRESSION_SOURCE_LABEL[source] ?? source;
}

/** Elenco completo, dal più recente. Data e ora in fuso Europe/Rome. */
export async function loadSuppressions(): Promise<SuppressionRow[]> {
  const result = await query<SuppressionRow>(`
    SELECT email, source,
      to_char(created_at AT TIME ZONE 'Europe/Rome', 'DD/MM/YYYY HH24:MI') AS created
    FROM email_suppressions
    ORDER BY created_at DESC, email
  `);
  return result.rows;
}
