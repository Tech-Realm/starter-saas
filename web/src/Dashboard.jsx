import { useEffect, useState } from 'react';
import { api } from './api.js';
import Pricing from './Pricing.jsx';

export default function Dashboard({ status, onSignOut }) {
  const [me, setMe] = useState(null);
  const [hist, setHist] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState(null);
  const [state, setState] = useState('idle'); // idle | loading | error
  const [error, setError] = useState('');
  const [busyPlan, setBusyPlan] = useState(false);
  const [showPlans, setShowPlans] = useState(false);

  async function refresh() {
    const [m, h] = await Promise.all([api('/api/me'), api('/api/generations')]);
    setMe(m);
    setHist(h);
  }

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const sid = q.get('session_id');
    const done = sid ? api('/api/billing/confirm', { method: 'POST', body: { session_id: sid } }).catch(() => {}) : Promise.resolve();
    if (sid) window.history.replaceState(null, '', '/#/app');
    done.then(refresh).catch((e) => (e.status === 401 ? onSignOut() : setError(e.message)));
  }, []);

  async function generate(e) {
    e.preventDefault();
    setState('loading');
    setError('');
    try {
      const g = await api('/api/generate', { method: 'POST', body: { prompt } });
      setResult(g);
      setState('idle');
      refresh();
    } catch (err) {
      setError(err.message);
      setState('error');
      if (err.data?.upgrade) setShowPlans(true);
    }
  }

  async function choose(plan) {
    if (plan === 'free') return;
    setBusyPlan(true);
    try {
      const { url } = await api('/api/billing/checkout', { method: 'POST', body: { plan } });
      location.href = url;
    } catch (err) {
      setError(err.message);
      setBusyPlan(false);
    }
  }

  if (!me) return <main className="wrap dash"><p className="muted mono">Loading…</p></main>;
  const { plan, usage } = me;
  const pct = usage.limit ? Math.min(100, (usage.used / usage.limit) * 100) : 100;
  const lines = (result?.output || '').split('\n').filter(Boolean);

  return (
    <main className="wrap dash">
      <header className="dash-head rise">
        <div>
          <p className="eyebrow">{me.user.email}</p>
          <h2>Your launch desk</h2>
        </div>
        <button className="btn" onClick={onSignOut}>Sign out</button>
      </header>

      <div className="dash-grid">
        <section className="card ai rise d1" aria-labelledby="ai-title">
          <p className="eyebrow">AI · {status?.services.openai === 'live' ? 'OpenAI' : 'mock model'}</p>
          <h3 id="ai-title">Write three launch taglines</h3>
          <form onSubmit={generate} className="ai-form">
            <textarea rows={3} maxLength={500} placeholder="Describe your product in one sentence, e.g. a budgeting app for students" value={prompt} onChange={(e) => setPrompt(e.target.value)} required />
            <button className="btn primary" disabled={state === 'loading' || !prompt.trim()}>{state === 'loading' ? 'Writing…' : 'Write taglines'}</button>
          </form>
          <div className="ai-out" aria-live="polite">
            {state === 'loading' && <div className="skeleton"><span /><span /><span /></div>}
            {state !== 'loading' && lines.length > 0 && <ol className="lines">{lines.map((l) => <li key={l}>{l}</li>)}</ol>}
            {state === 'idle' && lines.length === 0 && <p className="empty muted">Your taglines appear here. Each run is saved to your history.</p>}
            {error && <p className="error" role="alert">{error}</p>}
          </div>
        </section>

        <aside className="side">
          <section className="card plan rise d2" data-testid="plan-card">
            <p className="eyebrow">Plan</p>
            <p className="plan-name">{plan.plan === 'free' ? 'Free' : plan.plan === 'pro' ? 'Pro' : 'Team'} <span className={`badge ${plan.plan === 'free' ? '' : 'live'}`}>{plan.status}</span></p>
            <div className="meter" role="img" aria-label={`${usage.used} of ${usage.limit ?? 'unlimited'} generations used`}><span style={{ width: `${pct}%` }} /></div>
            <p className="mono small muted">{usage.used} / {usage.limit ?? '∞'} generations</p>
            {plan.plan === 'free' && <button className="btn primary full" onClick={() => setShowPlans(true)}>Upgrade to Pro</button>}
          </section>
          <section className="card services rise d3">
            <p className="eyebrow">Services</p>
            <ul>
              {status && Object.entries(status.services).map(([k, m]) => (
                <li key={k}><span>{{ stripe: 'Stripe billing', supabase: 'Supabase auth + data', openai: 'OpenAI' }[k]}</span><span className={`badge ${m === 'live' ? 'live' : 'mock'}`}>{m === 'lpmock' ? 'LogicPacks mock' : m}</span></li>
              ))}
            </ul>
            <p className="small muted">Mocks run locally with no keys. Add a real key with <code>logicpacks key add NAME</code> and restart.</p>
          </section>
        </aside>
      </div>

      {showPlans && (
        <section className="upgrade rise" aria-label="Plans">
          <h3>Pick a plan</h3>
          <Pricing current={plan.plan} onChoose={choose} busy={busyPlan} />
        </section>
      )}

      <section className="history rise d4" aria-labelledby="hist">
        <h3 id="hist">History</h3>
        {hist.length === 0 ? <p className="muted">Nothing yet. Write your first taglines above.</p> : (
          <ul>
            {hist.map((g) => (
              <li key={g.id} className="card">
                <p className="eyebrow">{new Date(g.created_at).toLocaleDateString()} · {g.prompt}</p>
                <p className="hist-out">{g.output.split('\n')[0]}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
