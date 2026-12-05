import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Hero from './Hero.jsx';
import Pricing from './Pricing.jsx';
import ModeBadges from './ModeBadges.jsx';
import Auth from './Auth.jsx';
import Dashboard from './Dashboard.jsx';

const route = () => (location.hash.replace(/^#\/?/, '') || '').split('?')[0];

export default function App() {
  const [page, setPage] = useState(route());
  const [status, setStatus] = useState(null);
  const authed = !!getToken();

  useEffect(() => {
    const on = () => setPage(route());
    addEventListener('hashchange', on);
    api('/api/status').then(setStatus).catch(() => {});
    return () => removeEventListener('hashchange', on);
  }, []);

  const go = (p) => { location.hash = `/${p}`; };
  const signOut = () => { setToken(null); go(''); };
  const view = page === 'app' ? (authed ? 'app' : 'signup') : page === 'signin' || page === 'signup' ? (authed ? 'app' : page) : 'home';

  return (
    <>
      <nav className="nav wrap">
        <a className="brand" href="#/"><span className="dot" aria-hidden="true" />Tagline Studio</a>
        <ModeBadges services={status?.services} compact />
        <div className="nav-actions">
          {authed ? <a className="btn" href="#/app">Dashboard</a> : <a className="btn" href="#/signin">Sign in</a>}
        </div>
      </nav>
      {view === 'home' && (
        <>
          <Hero onStart={() => go(authed ? 'app' : 'signup')} />
          <section id="pricing" className="wrap section">
            <p className="eyebrow">Pricing</p>
            <h2>Start free. Upgrade when it pays for itself.</h2>
            <Pricing current={null} onChoose={() => go(authed ? 'app' : 'signup')} />
          </section>
          <section className="wrap section keys">
            <p className="eyebrow">Keys</p>
            <h2>Runs with zero keys.</h2>
            <p className="muted">Stripe, Supabase and OpenAI each have a local mock that is used whenever the key is empty. Add a real key and that service goes live; the others stay mocked.</p>
            <ModeBadges services={status?.services} />
          </section>
          <footer className="wrap foot muted small">MIT · Starter SaaS template · <a href="https://logicpacks.io/Tech-Realm/starter-saas">Open as a pack</a></footer>
        </>
      )}
      {(view === 'signup' || view === 'signin') && <Auth key={view} mode={view} supabaseMode={status?.services.supabase} onDone={() => go('app')} />}
      {view === 'app' && <Dashboard status={status} onSignOut={signOut} />}
    </>
  );
}
