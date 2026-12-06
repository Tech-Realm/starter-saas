import { useState } from 'react';
import { api } from '../api.js';
import { Empty, ErrorNote, Loading, PageHead, useLoad, useSession } from '../ui.jsx';
import { CheckRow } from './Dashboard.jsx';

export default function History() {
  const { config } = useSession();
  const { data, error, loading, reload, setData } = useLoad(() => api('/checks?limit=100'));
  const [pending, setPending] = useState(null);
  const [failure, setFailure] = useState(null);
  const remove = async (id) => {
    try {
      await api(`/checks/${id}`, { method: 'DELETE' });
      setData({ checks: data.checks.filter((c) => c.id !== id), total: data.total - 1 });
      setPending(null);
    } catch (err) { setFailure(err); }
  };
  return (
    <div className="page">
      <PageHead eyebrow="History" title="Your size checks" action={<a className="btn primary" href="#/app/new">New size check</a>}>
        {data && data.total > 0 ? `${data.total} saved. Open one to see the fit picture again, or re-run it with another brand.` : null}
      </PageHead>
      <ErrorNote error={error || failure} onRetry={error ? reload : undefined} />
      {loading && <Loading />}
      {data && (
        <div className="card flush">
          {data.checks.length === 0
            ? <Empty title="Nothing here yet" action={<a className="btn primary" href="#/app/new">Run a size check</a>}>Every check you run is saved here so you can come back to it.</Empty>
            : (
              <ul className="list">
                {data.checks.map((check) => (
                  <CheckRow key={check.id} check={check} garments={config.garments}>
                    {pending === check.id
                      ? <span className="row"><button type="button" className="btn small danger" onClick={() => remove(check.id)}>Delete</button><button type="button" className="btn small quiet" onClick={() => setPending(null)}>Keep</button></span>
                      : <span className="row"><a className="btn small quiet" href={`#/app/new?from=${check.id}`}>Re-run</a><button type="button" className="btn small quiet" aria-label={`Delete check ${check.brand.name} size ${check.size}`} onClick={() => setPending(check.id)}>Delete</button></span>}
                  </CheckRow>
                ))}
              </ul>
            )}
        </div>
      )}
    </div>
  );
}
