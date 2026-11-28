import { query } from '@/lib/db';
import { CHANNELS, PAID_CHANNELS, classifyChannel, type Channel } from '@/lib/channel';
import type { Edition } from '@/lib/event';

/**
 * Aggregati del report "Fonti delle iscrizioni" (/admin/fonti e il suo CSV).
 * La query restituisce già righe raggruppate per i soli campi di provenienza:
 * nessun nome, telefono o email esce dal database.
 */

type SourceRow = {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  registration_mode: string | null;
  source: string | null;
  referrer_host: string | null;
  has_fbclid: boolean;
  has_gclid: boolean;
  registrations: number;
  people: number;
  entered: number;
  entered_people: number;
};

export type Totals = { registrations: number; people: number; entered: number; enteredPeople: number };
export type ChannelRow = Totals & { channel: Channel; share: number };
export type CampaignRow = Totals & { channel: Channel; campaign: string; content: string };
export type ChannelReport = { channels: ChannelRow[]; campaigns: CampaignRow[]; total: Totals };

const NO_CAMPAIGN = '(non indicata)';
const NO_CONTENT = '(non indicata)';

const empty = (): Totals => ({ registrations: 0, people: 0, entered: 0, enteredPeople: 0 });

function add(target: Totals, row: SourceRow) {
  target.registrations += row.registrations;
  target.people += row.people;
  target.entered += row.entered;
  target.enteredPeople += row.entered_people;
}

export async function loadChannelReport(edition: Edition): Promise<ChannelReport> {
  // Iscrizioni attive e persone (1 + accompagnatori) con gli stati attivi dell'edizione, come nel resto
  // dell'area staff; ingressi = 'checked_in' (nelle edizioni in archivio anche 'exited', già entrati).
  // attribution: dall'evento 'registered' (assente nelle righe precedenti al 28/11/2026 e nei walk-in).
  const result = await query<SourceRow>(`
    SELECT r.utm_source, r.utm_medium, r.utm_campaign, ev.attr->>'utm_content' AS utm_content,
      r.registration_mode, r.source, ev.attr->>'referrer_host' AS referrer_host,
      COALESCE(ev.attr->>'fbclid' = 'true', false) AS has_fbclid,
      COALESCE(ev.attr->>'gclid' = 'true', false) AS has_gclid,
      COUNT(*) FILTER (WHERE r.status = ANY($2::text[]))::int AS registrations,
      COALESCE(SUM(1 + r.companions) FILTER (WHERE r.status = ANY($2::text[])), 0)::int AS people,
      COUNT(*) FILTER (WHERE r.status IN ('checked_in','exited'))::int AS entered,
      COALESCE(SUM(1 + r.companions) FILTER (WHERE r.status IN ('checked_in','exited')), 0)::int AS entered_people
    FROM registrations r
    LEFT JOIN LATERAL (
      SELECT e.metadata->'attribution' AS attr
      FROM registration_events e
      WHERE e.registration_id = r.id AND e.event_type = 'registered'
      ORDER BY e.created_at, e.id
      LIMIT 1
    ) ev ON true
    WHERE r.edition = $1 AND r.status <> 'cancelled'
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
  `, [edition.id, edition.activeStatuses]);

  const byChannel = new Map<Channel, Totals>(CHANNELS.map((channel) => [channel, empty()]));
  const byCampaign = new Map<string, CampaignRow>();
  const total = empty();

  for (const row of result.rows) {
    if (!row.registrations && !row.entered) continue;
    const channel = classifyChannel({
      utmSource: row.utm_source,
      utmMedium: row.utm_medium,
      referrerHost: row.referrer_host,
      hasFbclid: row.has_fbclid,
      hasGclid: row.has_gclid,
      registrationMode: row.registration_mode,
      source: row.source,
    });
    add(byChannel.get(channel)!, row);
    add(total, row);

    if (PAID_CHANNELS.includes(channel)) {
      const campaign = row.utm_campaign?.trim() || NO_CAMPAIGN;
      const content = row.utm_content?.trim() || NO_CONTENT;
      const key = JSON.stringify([channel, campaign.toLowerCase(), content.toLowerCase()]);
      const current = byCampaign.get(key) ?? { channel, campaign, content, ...empty() };
      add(current, row);
      byCampaign.set(key, current);
    }
  }

  const channels = [...byChannel.entries()]
    .map(([channel, totals]) => ({
      channel,
      ...totals,
      share: total.registrations ? (totals.registrations / total.registrations) * 100 : 0,
    }))
    .filter((row) => row.registrations > 0 || row.entered > 0)
    .sort((a, b) => b.registrations - a.registrations || CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel));

  const campaigns = [...byCampaign.values()].sort((a, b) => b.registrations - a.registrations);

  return { channels, campaigns, total };
}

/** Quota con una cifra decimale, in formato italiano (12,5%). */
export function formatShare(value: number): string {
  return `${value.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}
