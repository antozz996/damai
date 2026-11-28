import { edHref, resolveEdition } from '@/lib/event';
import { formatShare, loadChannelReport } from '@/lib/channel-report';
import EditionBar from '../edition-bar';

export const dynamic = 'force-dynamic';

/** Fonti delle iscrizioni: aggregati per canale e per campagna, senza dati personali. */
export default async function FontiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const edition = resolveEdition((await searchParams)?.ed);
  const archive = !edition.current;
  const { channels, campaigns, total } = await loadChannelReport(edition);

  return (
    <main className="admin">
      <div className="admin-inner">
        <header className="admin-header compact">
          <div>
            <div className="eyebrow">DAMAI · Marketing{archive ? ' · Archivio' : ''}</div>
            <h1>Fonti delle iscrizioni</h1>
            <p className="admin-intro">Da dove arrivano le iscrizioni a {edition.name}: pubblicità, canali organici, in sede. Solo numeri aggregati, annullati esclusi.</p>
          </div>
          <div className="admin-header-actions">
            <a className="admin-public-link" href={edHref('/api/admin/fonti', edition)}>Scarica CSV ↓</a>
            <a className="admin-public-link" href={edHref('/admin', edition)}>← Dashboard</a>
          </div>
        </header>

        <EditionBar edition={edition} path="/admin/fonti" />

        <section className="stats admin-stats" aria-label="Totali">
          <div className="stat"><b>{total.registrations}</b><span>Iscrizioni attive</span></div>
          <div className="stat"><b>{total.people}</b><span>Persone</span></div>
          <div className="stat"><b>{total.enteredPeople}</b><span>Ingressi effettivi ({total.entered} iscrizioni)</span></div>
        </section>

        <section className="admin-recent" aria-labelledby="channels-title">
          <div className="admin-section-heading">
            <div>
              <div className="eyebrow">Per canale</div>
              <h2 id="channels-title">Iscrizioni per canale</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table admin-recent-table">
              <thead>
                <tr><th>Canale</th><th>Iscrizioni attive</th><th>Persone</th><th>Ingressi effettivi</th><th>Quota iscrizioni</th></tr>
              </thead>
              <tbody>
                {channels.map((row) => (
                  <tr key={row.channel}>
                    <td><strong>{row.channel}</strong></td>
                    <td>{row.registrations}</td>
                    <td>{row.people}</td>
                    <td>{row.enteredPeople} <small>({row.entered} iscr.)</small></td>
                    <td>{formatShare(row.share)}</td>
                  </tr>
                ))}
                {channels.length > 0 && (
                  <tr className="day-total">
                    <td>Totale</td>
                    <td>{total.registrations}</td>
                    <td>{total.people}</td>
                    <td>{total.enteredPeople} <small>({total.entered} iscr.)</small></td>
                    <td>{total.registrations ? '100%' : '–'}</td>
                  </tr>
                )}
                {!channels.length && <tr><td colSpan={5}>Nessuna iscrizione per questa edizione.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-recent" aria-labelledby="campaigns-title">
          <div className="admin-section-heading">
            <div>
              <div className="eyebrow">Solo canali a pagamento</div>
              <h2 id="campaigns-title">Per campagna e inserzione</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table admin-recent-table">
              <thead>
                <tr><th>Canale</th><th>Campagna (utm_campaign)</th><th>Inserzione (utm_content)</th><th>Iscrizioni attive</th><th>Persone</th><th>Ingressi effettivi</th></tr>
              </thead>
              <tbody>
                {campaigns.map((row) => (
                  <tr key={`${row.channel}|${row.campaign}|${row.content}`}>
                    <td>{row.channel}</td>
                    <td><strong>{row.campaign}</strong></td>
                    <td>{row.content}</td>
                    <td>{row.registrations}</td>
                    <td>{row.people}</td>
                    <td>{row.enteredPeople} <small>({row.entered} iscr.)</small></td>
                  </tr>
                ))}
                {!campaigns.length && <tr><td colSpan={6}>Nessuna iscrizione da canali a pagamento distinguibili.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div className="admin-footnote">
          Le iscrizioni da pubblicità sono distinguibili solo per i clic arrivati dopo l’aggiunta dei parametri UTM alle inserzioni (28/11/2026); prima risultano «Meta (non distinguibile)». Le persone contano l’iscritto più gli accompagnatori (bambini compresi); gli ingressi effettivi sono le persone delle iscrizioni con check-in. Il canale è ricavato dai parametri della visita sul sito (utm, fbclid, gclid) e dal dominio di provenienza: chi arriva da app che non lo trasmettono risulta «Diretto / sconosciuto».
        </div>
      </div>
    </main>
  );
}
