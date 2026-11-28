-- Prova a secco della pulizia automatica (stessa logica di app/api/cron/retention/route.ts).
-- Solo SELECT count: non modifica nulla. Si può lanciare a mano (es. SQL Editor di Neon).
--
-- Termini approvati dal titolare il 28/11/2026:
--   registrations (+ registration_events, communications, campaign_sends collegati):
--       12 mesi dopo la data dell'evento della fascia (open_day_slots.event_date)
--   contact_requests: 24 mesi da created_at
--   consent_log:      24 mesi da created_at
--   email_suppressions: MAI cancellata (lista di chi si è disiscritto)
--
-- Se contact_requests, campaign_sends o consent_log non esistono ancora (migrazione non
-- applicata), togliere la riga corrispondente: la route le salta da sola.

WITH expired AS (
  SELECT r.id, r.edition
  FROM registrations r
  JOIN open_day_slots s ON s.id = r.slot_id
  WHERE (s.event_date + interval '12 months') < (now() AT TIME ZONE 'Europe/Rome')::date
)
SELECT 'campaign_sends' AS tabella, count(*)::int AS da_cancellare
  FROM campaign_sends
  WHERE registration_id IN (SELECT id FROM expired)
     OR (registration_id IS NULL AND created_at < now() - interval '12 months')
UNION ALL
SELECT 'registration_events', count(*)::int
  FROM registration_events WHERE registration_id IN (SELECT id FROM expired)
UNION ALL
SELECT 'communications', count(*)::int
  FROM communications WHERE registration_id IN (SELECT id FROM expired)
UNION ALL
SELECT 'registrations', count(*)::int FROM expired
UNION ALL
SELECT 'contact_requests', count(*)::int
  FROM contact_requests WHERE created_at < now() - interval '24 months'
UNION ALL
SELECT 'consent_log', count(*)::int
  FROM consent_log WHERE created_at < now() - interval '24 months';

-- Dettaglio delle iscrizioni da cancellare per edizione.
SELECT r.edition, count(*)::int AS registrazioni_da_cancellare
FROM registrations r
JOIN open_day_slots s ON s.id = r.slot_id
WHERE (s.event_date + interval '12 months') < (now() AT TIME ZONE 'Europe/Rome')::date
GROUP BY r.edition
ORDER BY r.edition;
