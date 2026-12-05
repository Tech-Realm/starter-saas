// Three tiers, one highlighted. Prices in Fraunces, features in Geist, numbers in Geist Mono.
const TIERS = [
  { id: 'free', name: 'Free', price: 0, blurb: 'Try it on a real launch.', features: [['3', 'generations'], ['1', 'workspace'], ['7-day', 'history']] },
  { id: 'pro', name: 'Pro', price: 19, blurb: 'For people who ship every week.', popular: true, features: [['Unlimited', 'generations'], ['5', 'workspaces'], ['Full', 'history']] },
  { id: 'team', name: 'Team', price: 49, blurb: 'Shared voice for a whole team.', features: [['Unlimited', 'generations'], ['25', 'seats'], ['Priority', 'support']] },
];

export default function Pricing({ current, onChoose, busy }) {
  return (
    <div className="pricing" data-testid="pricing">
      {TIERS.map((t) => (
        <article key={t.id} className={`tier card${t.popular ? ' popular' : ''}`}>
          <header>
            <h3>{t.name}</h3>
            {t.popular && <span className="pill">Most popular</span>}
          </header>
          <p className="price"><span className="num">${t.price}</span><span className="per mono">/ month</span></p>
          <p className="muted">{t.blurb}</p>
          <ul>
            {t.features.map(([n, f]) => <li key={f}><span className="mono">{n}</span> {f}</li>)}
          </ul>
          {current === t.id ? (
            <button className="btn" disabled>Current plan</button>
          ) : (
            <button className={`btn${t.popular ? ' primary' : ''}`} disabled={busy} onClick={() => onChoose(t.id)}>
              {t.id === 'free' ? 'Start free' : `Choose ${t.name}`}
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
