import { loadSuppressions, suppressionSourceLabel, type SuppressionRow } from '@/lib/suppressions';

export const dynamic = 'force-dynamic';

/** Chi si è disiscritto dalle comunicazioni promozionali (vale per tutte le campagne future). Area staff, protetta dal proxy. */
export default async function SuppressionsPage() {
  let rows: SuppressionRow[] = [];
  let failed = false;
  try {
    rows = await loadSuppressions();
  } catch {
    failed = true;
  }

  return (
    <main className="admin"><div className="admin-inner">
      <div className="eyebrow">DAMAI · Area staff</div>
      <h1>Disiscritti</h1>
      <p className="admin-intro">
        Indirizzi che hanno chiesto di non ricevere più comunicazioni promozionali. Sono esclusi in automatico da tutte le
        campagne, anche future, e la lista non viene mai cancellata dalla pulizia dei dati. Le email di servizio
        (conferma, biglietto, promemoria) continuano ad arrivare.
      </p>
      <div className="toolbar">
        <a href="/admin">← Dashboard</a>
        {!failed && rows.length > 0 && <a href="/api/admin/disiscritti">Scarica CSV</a>}
      </div>
      {failed
        ? <div className="error" role="alert">Impossibile leggere la lista dal database. Riprova tra poco.</div>
        : (
          <>
            <p><b>{rows.length}</b> {rows.length === 1 ? 'indirizzo disiscritto' : 'indirizzi disiscritti'}</p>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Disiscritto il</th><th>Email</th><th>Origine</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.email}>
                    <td>{r.created}</td>
                    <td>{r.email}</td>
                    <td>{suppressionSourceLabel(r.source)}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={3}>Nessuno si è disiscritto.</td></tr>}
              </tbody>
            </table></div>
          </>
        )}
    </div></main>
  );
}
