import { api } from '../api.js';
import { Empty, ErrorNote, Loading, PageHead, useLoad, useSession } from '../ui.jsx';
import { fmtDateTime } from '../units.js';

export function CheckRow({ check, garments, children }) {
  const garment = garments.find((g) => g.id === check.garment)?.label || check.garment;
  return (
    <li>
      <a className="item" href={`#/app/checks/${check.id}`}>
        <span className="size-chip" aria-hidden="true">{check.size}</span>
        <span className="grow">
          <span className="item-title">Size {check.size}: {check.brand.name} {garment.toLowerCase()}</span><br />
          <span className="small muted">{check.profile.name} · {check.fit} fit · {check.confidence} confidence · {fmtDateTime(check.created_at)}</span>
        </span>
      </a>
      {children}
    </li>
  );
}

export default function Dashboard() {
  const { user, config } = useSession();
  const { data, error, loading, reload } = useLoad(() => api('/dashboard'));
  const usage = data?.user.usage || user.usage;
  return (
    <div className="page">
      <PageHead eyebrow="Dashboard" title={user.name ? `Hello, ${user.name.split(' ')[0]}` : 'Hello'}
        action={<a className="btn primary" href="#/app/new">New size check</a>} />
      <ErrorNote error={error} onRetry={reload} />
      {loading && <Loading />}
      {data && (
        <>
          <div className="cols-3">
            <div className="card stat">
              <span className="eyebrow">Checks this month</span>
              <span className="num">{usage.checks}{usage.checks_limit != null && <small>/ {usage.checks_limit}</small>}</span>
              <span className="small muted">{usage.checks_limit == null ? 'Unlimited on Pro' : `${Math.max(0, usage.checks_limit - usage.checks)} left on the Free plan`}</span>
            </div>
            <div className="card stat">
              <span className="eyebrow">Saved profiles</span>
              <span className="num">{usage.profiles}<small>/ {usage.profiles_limit}</small></span>
              <a className="inline small" href="#/app/profiles">Manage profiles</a>
            </div>
            <div className="card stat">
              <span className="eyebrow">Plan</span>
              <span className="num">{user.limits.name}</span>
              <a className="inline small" href="#/app/billing">{user.plan === 'free' ? 'See what Pro adds' : 'Plan and invoices'}</a>
            </div>
          </div>
          <section className="card flush" aria-labelledby="recent">
            <div className="card-head pad">
              <h2 id="recent">Recent size checks</h2>
              {data.checks_saved > 0 && <a className="inline small" href="#/app/history">All {data.checks_saved}</a>}
            </div>
            {data.recent.length === 0
              ? (
                <Empty title="No size checks yet" action={<a className="btn primary" href={usage.profiles ? '#/app/new' : '#/app/profiles/new'}>{usage.profiles ? 'Run your first check' : 'Add your measurements'}</a>}>
                  {usage.profiles ? 'Pick a garment and a brand to get your first recommendation.' : 'Start with a measurement profile. It takes under a minute, and Tapewise can estimate what you do not know.'}
                </Empty>
              )
              : <ul className="list">{data.recent.map((check) => <CheckRow key={check.id} check={check} garments={config.garments} />)}</ul>}
          </section>
        </>
      )}
    </div>
  );
}
