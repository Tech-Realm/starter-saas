// One saved size check, with the full result.
import { useState } from 'react';
import { api } from '../api.js';
import ResultView from '../components/ResultView.jsx';
import { navigate } from '../router.js';
import { ErrorNote, Loading, PageHead, useLoad, useSession } from '../ui.jsx';
import { fmtDateTime, fmtLen } from '../units.js';

export default function CheckPage({ params }) {
  const { units, config, user } = useSession();
  const { data, error, loading, reload } = useLoad(() => api(`/checks/${params.id}`), [params.id]);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState(null);
  if (loading) return <div className="page"><Loading label="Opening your result" /></div>;
  if (error) {
    return (
      <div className="page narrow"><ErrorNote error={error} onRetry={error.status === 404 ? undefined : reload} />
        <a className="btn" href="#/app/history">Back to history</a></div>
    );
  }
  const { check } = data;
  const garment = config.garments.find((g) => g.id === check.garment);
  const snap = check.profile.snapshot;
  const remove = async () => {
    try { await api(`/checks/${check.id}`, { method: 'DELETE' }); navigate('/app/history'); } catch (err) { setFailure(err); }
  };
  return (
    <div className="page">
      <PageHead eyebrow={`${check.profile.name} · ${fmtDateTime(check.created_at)}`} title={`${check.brand.name} ${garment.label.toLowerCase()}`}
        action={<a className="btn quiet" href="#/app/history">All checks</a>}>
        {check.result.summary}
      </PageHead>
      <ResultView result={check.result} units={units} garmentLabel={garment.label} />
      <div className="cols-2">
        <section className="card stack">
          <h2>Next</h2>
          <div className="row">
            <a className="btn primary" href={`#/app/new?from=${check.id}`}>Re-run with another brand</a>
            <a className="btn" href={`#/app/compare?profile=${check.profile.id || ''}&garment=${check.garment}&a=${check.brand.id}`}>
              Compare brands {user.plan !== 'pro' && <span className="tag pro">Pro</span>}
            </a>
          </div>
          <ErrorNote error={failure} />
          {confirming
            ? <div className="row"><span className="small">Delete this check for good?</span><button type="button" className="btn small danger" onClick={remove}>Yes, delete</button><button type="button" className="btn small quiet" onClick={() => setConfirming(false)}>Keep</button></div>
            : <div><button type="button" className="linkish small" onClick={() => setConfirming(true)}>Delete this check</button></div>}
        </section>
        <section className="card stack">
          <h2>Measurements used</h2>
          <dl className="facts">
            <div><dt>Height</dt><dd className="mono">{fmtLen(snap.height, units)}</dd></div>
            {check.result.sizes[0].areas.filter((a) => a.area !== 'length').map((a) => (
              <div key={a.area}><dt>{a.label} {a.estimated && <span className="tag est">estimate</span>}</dt><dd className="mono">{fmtLen(a.body_cm, units)}</dd></div>
            ))}
          </dl>
          <p className="small muted">A snapshot from the day of the check. Estimates come from height, weight and build; a tape measure gives a surer answer.</p>
        </section>
      </div>
    </div>
  );
}
