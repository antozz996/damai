/**
 * Canale di provenienza di una registrazione, per il report /admin/fonti.
 *
 * Funzione pura: usa solo i dati salvati con la registrazione
 * (colonne utm_* e registration_mode/source di registrations, più
 * metadata.attribution dell'evento 'registered', presente dal 28/11/2026).
 * Le righe vecchie senza attribution vengono classificate con i soli utm e source.
 *
 * Le regole sono valutate in ordine: vince la prima che corrisponde.
 */

export const CHANNELS = [
  'Pubblicità Meta',
  'Google Ads',
  'Meta (non distinguibile)',
  'Instagram organico',
  'Facebook organico',
  'Google organico',
  'WhatsApp',
  'Email',
  'In sede',
  'Diretto / sconosciuto',
] as const;

export type Channel = (typeof CHANNELS)[number];

/** Canali a pagamento: hanno anche il dettaglio per campagna e inserzione. */
export const PAID_CHANNELS: readonly Channel[] = ['Pubblicità Meta', 'Google Ads'];

export type ChannelInput = {
  utmSource?: string | null;
  utmMedium?: string | null;
  /** Solo il dominio del sito di provenienza (metadata.attribution.referrer_host). */
  referrerHost?: string | null;
  /** La visita aveva un fbclid / un gclid (gbraid, wbraid) nell'URL. */
  hasFbclid?: boolean | null;
  hasGclid?: boolean | null;
  /** registrations.registration_mode: 'walk_in' per le registrazioni in sede. */
  registrationMode?: string | null;
  /** registrations.source ('desk_staff' / 'walk_in_qr' per i walk-in). */
  source?: string | null;
};

/** utm_medium delle inserzioni a pagamento (quelle Meta usano utm_medium=paid). */
const PAID_MEDIUMS = new Set(['paid', 'cpc', 'ppc', 'paid_social', 'paidsocial', 'paid-social', 'ads']);
/** utm_source di Meta: {{site_source_name}} vale fb, ig, an (Audience Network) o msg (Messenger). */
const META_SOURCES = new Set(['fb', 'facebook', 'ig', 'instagram', 'meta', 'an', 'msg', 'messenger']);
const INSTAGRAM_SOURCES = new Set(['ig', 'instagram']);
const FACEBOOK_SOURCES = new Set(['fb', 'facebook']);
const GOOGLE_SOURCES = new Set(['google', 'adwords']);
const EMAIL_MEDIUMS = new Set(['email', 'e-mail', 'newsletter']);
const WHATSAPP_SOURCES = new Set(['whatsapp', 'wa']);
/** Valori di registrations.source assegnati da lib/walk-in.ts. */
const WALK_IN_SOURCES = new Set(['desk_staff', 'walk_in_qr']);

const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();

/** true se host è il dominio indicato o un suo sottodominio (l.instagram.com → instagram.com). */
function isHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** google.it, www.google.com, google.co.uk... */
const GOOGLE_HOST = /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/;

export function classifyChannel(input: ChannelInput): Channel {
  const source = norm(input.utmSource);
  const medium = norm(input.utmMedium);
  const host = norm(input.referrerHost);
  const paid = PAID_MEDIUMS.has(medium);

  // 1. In sede: walk-in registrati al desk o con il QR all'ingresso (lib/walk-in.ts).
  if (norm(input.registrationMode) === 'walk_in' || WALK_IN_SOURCES.has(norm(input.source))) return 'In sede';

  // 2. Pubblicità Meta: medium a pagamento + sorgente Meta. Le inserzioni del Christmas Village
  //    hanno utm_source={{site_source_name}}, utm_medium=paid dal 28/11/2026.
  if (paid && META_SOURCES.has(source)) return 'Pubblicità Meta';

  // 3. Google Ads: clic con gclid/gbraid/wbraid, oppure utm google con medium cpc/paid.
  //    'google-ads' è il valore che il vecchio form scriveva quando c'era solo il gclid.
  if (input.hasGclid || source === 'google-ads' || (GOOGLE_SOURCES.has(source) && paid)) return 'Google Ads';

  // 4. Righe vecchie: il form scriveva utm_source='meta' quando c'era solo il fbclid, senza medium.
  //    Il fbclid c'è sia nelle inserzioni sia nei post organici: non si può distinguere.
  if (source === 'meta') return 'Meta (non distinguibile)';

  // 5. Email: link delle nostre email (utm_medium=email, es. invito La Dolce Vita).
  if (EMAIL_MEDIUMS.has(medium) || (!medium && source === 'email')) return 'Email';

  // 6. WhatsApp: utm_source=whatsapp o arrivo da whatsapp.com / wa.me.
  if (WHATSAPP_SOURCES.has(source) || isHost(host, 'whatsapp.com') || isHost(host, 'whatsapp.net') || isHost(host, 'wa.me')) return 'WhatsApp';

  // 7. Instagram organico: utm ig/instagram non a pagamento (es. link in bio ig/social)
  //    o arrivo da instagram.com / l.instagram.com.
  if (INSTAGRAM_SOURCES.has(source) || isHost(host, 'instagram.com')) return 'Instagram organico';

  // 8. Facebook organico: utm fb/facebook non a pagamento, fbclid senza utm a pagamento
  //    (dal 28/11/2026 le inserzioni hanno sempre utm_medium=paid) o arrivo da facebook.com.
  if (FACEBOOK_SOURCES.has(source) || input.hasFbclid || isHost(host, 'facebook.com') || isHost(host, 'fb.com')) return 'Facebook organico';

  // 9. Google organico: arrivo da una pagina di ricerca Google (google.*), o utm google non a pagamento.
  if (GOOGLE_HOST.test(host) || GOOGLE_SOURCES.has(source)) return 'Google organico';

  // 10. Tutto il resto: digitato a mano, segnalibro, app che non passano il referrer, utm sconosciuti.
  return 'Diretto / sconosciuto';
}
