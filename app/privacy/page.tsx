import { permanentRedirect } from 'next/navigation';
import { PRIVACY_URL } from '@/lib/event';

// Dinamica: il redirect parte come risposta HTTP 308 a ogni richiesta.
export const dynamic = 'force-dynamic';

/**
 * L'informativa valida è una sola, quella del Christmas Village sul sito:
 * questa pagina del backend rimanda lì in modo permanente (308).
 */
export default function PrivacyPage() {
  permanentRedirect(PRIVACY_URL);
}
