// The app frame: session, demo banner, routes, the signed-in shell (sidebar / tab bar).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getToken, setSignedOutHandler, setToken } from './api.js';
import { href, match, navigate, useRoute } from './router.js';
import { Brand, ErrorNote, Loading, Session, useSession } from './ui.jsx';
import Home from './pages/Home.jsx';
import { Forgot, Login, Reset, Signup } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import NewCheck from './pages/NewCheck.jsx';
import CheckPage from './pages/CheckPage.jsx';
import History from './pages/History.jsx';
import { ProfileEditor, Profiles } from './pages/Profiles.jsx';
import Compare from './pages/Compare.jsx';
import Charts from './pages/Charts.jsx';
import { Billing, Checkout } from './pages/Billing.jsx';
import Settings from './pages/Settings.jsx';
import Admin from './pages/Admin.jsx';
import TryOn from './pages/TryOn.jsx';

const PUBLIC = [
  ['/', Home], ['/login', Login], ['/signup', Signup], ['/forgot', Forgot], ['/reset/:token', Reset],
];
const PRIVATE = [
  ['/app', Dashboard], ['/app/new', NewCheck], ['/app/checks/:id', CheckPage], ['/app/history', History],
  ['/app/profiles', Profiles], ['/app/profiles/:id', ProfileEditor], ['/app/compare', Compare],
  ['/app/charts', Charts], ['/app/billing', Billing], ['/app/checkout/:id', Checkout],
  ['/app/settings', Settings], ['/app/admin', Admin], ['/app/tryon', TryOn], ['/app/more', More],
];

function DemoBar() {
  const { demo } = useSession();
  if (!demo?.demo) return null;
  const when = new Date(demo.next_reset_at * 1000).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="demo-bar" role="note">
      <b>Demo:</b> data resets every 24 hours. Do not enter real personal data.{' '}
      <span className="mono">Next reset {when}.</span>
    </div>
  );
}

function navItems(user, config) {
  return [
    ['/app', 'Dashboard'], ['/app/new', 'New size check'], ['/app/history', 'History'], ['/app/profiles', 'Profiles'],
    ['/app/compare', 'Compare brands', 'pro'], ['/app/charts', 'Size charts'],
    ...(config.tryon ? [['/app/tryon', 'Try-on preview', 'beta']] : []),
    null,
    ['/app/billing', 'Plan and billing'], ['/app/settings', 'Settings'],
    ...(user.is_admin || config.demo ? [['/app/admin', config.demo ? 'Admin (demo)' : 'Admin']] : []),
  ];
}

function NavLinks({ path, skip = [] }) {
  const { user, config } = useSession();
  const current = (to) => (to === '/app' ? path === '/app' : path.startsWith(to) || (to === '/app/history' && path.startsWith('/app/checks')));
  return (
    <nav className="nav" aria-label="Main">
      {navItems(user, config).filter((item) => !item || !skip.includes(item[0])).map((item, index) => (item
        ? (
          <a key={item[0]} href={href(item[0])} aria-current={current(item[0]) ? 'page' : undefined}>
            {item[1]}
            {item[2] && user.plan !== 'pro' && item[2] === 'pro' && <span className="tag pro">Pro</span>}
            {item[2] === 'beta' && <span className="tag">beta</span>}
          </a>
        )
        : <div key={`sep${index}`} className="sep" />))}
    </nav>
  );
}

function UsageBox() {
  const { user } = useSession();
  const { checks, checks_limit: max } = user.usage;
  return (
    <div className="usage">
      <div className="spread"><b>{user.limits.name} plan</b>{user.plan === 'free' && <a className="inline small" href="#/app/billing">Upgrade</a>}</div>
      {max == null
        ? <span className="small muted">Unlimited size checks</span>
        : (
          <>
            <div className={`meter ${checks >= max ? 'full' : ''}`}><i style={{ width: `${Math.min(100, (checks / max) * 100)}%` }} /></div>
            <span className="small muted"><span className="mono">{checks} / {max}</span> checks this month</span>
          </>
        )}
    </div>
  );
}

function More({ path }) {
  const { user, signOut } = useSession();
  return (
    <div className="page narrow">
      <header className="page-head"><div><p className="eyebrow">{user.email}</p><h1>More</h1></div></header>
      <div className="card"><NavLinks path={path} skip={['/app', '/app/new', '/app/history', '/app/profiles']} /></div>
      <UsageBox />
      <button type="button" className="btn quiet" onClick={signOut}>Log out</button>
    </div>
  );
}

const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  list: 'M5 7h14M5 12h14M5 17h9',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};

function Shell({ path, children }) {
  const { user, signOut } = useSession();
  const tab = (to, label, icon, on) => (
    <a href={href(to)} aria-current={on ? 'page' : undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={icon === 'more' ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]} /></svg>
      {label}
    </a>
  );
  const core = ['/app', '/app/new', '/app/history', '/app/profiles'];
  return (
    <div className="shell">
      <aside className="side">
        <Brand to="/app" />
        <a className="btn primary" href="#/app/new">New size check</a>
        <NavLinks path={path} skip={['/app/new']} />
        <div className="side-foot">
          <UsageBox />
          <div className="spread">
            <span className="small muted grow" title={user.email}>{user.name || user.email}</span>
            <button type="button" className="linkish small" onClick={signOut}>Log out</button>
          </div>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <Brand to="/app" />
          <span className={`tag ${user.plan === 'pro' ? 'pro' : ''}`}>{user.limits.name}</span>
        </div>
        <main id="main">{children}</main>
      </div>
      <nav className="tabbar" aria-label="Sections">
        {tab('/app', 'Home', 'home', path === '/app')}
        {tab('/app/history', 'History', 'list', path.startsWith('/app/history') || path.startsWith('/app/checks'))}
        <a className="new" href="#/app/new" aria-label="New size check" aria-current={path === '/app/new' ? 'page' : undefined}>
          <span className="plus" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </span>
        </a>
        {tab('/app/profiles', 'Profiles', 'person', path.startsWith('/app/profiles'))}
        {tab('/app/more', 'More', 'more', !core.some((c) => (c === '/app' ? path === c : path.startsWith(c))) && !path.startsWith('/app/checks'))}
      </nav>
    </div>
  );
}

function find(routes, path) {
  for (const [pattern, Component] of routes) {
    const params = match(pattern, path);
    if (params) return { Component, params };
  }
  return null;
}

export default function App() {
  const route = useRoute();
  const [boot, setBoot] = useState({ loading: true, error: null, config: null, demo: null });
  const [user, setUser] = useState(null);

  const load = useCallback(async () => {
    setBoot((b) => ({ ...b, loading: true, error: null }));
    try {
      const [config, demo] = await Promise.all([api('/config'), api('/demo')]);
      let me = null;
      if (getToken()) {
        try { me = (await api('/me')).user; } catch (error) { if (error.status === 401 || error.status === 403) setToken(''); else throw error; }
      }
      setUser(me);
      setBoot({ loading: false, error: null, config, demo });
    } catch (error) {
      setBoot({ loading: false, error, config: null, demo: null });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const session = useMemo(() => ({
    user,
    setUser,
    config: boot.config,
    demo: boot.demo,
    units: user?.units || 'cm',
    signIn(token, nextUser) { setToken(token); setUser(nextUser); },
    async signOut() {
      try { await api('/auth/logout', { method: 'POST' }); } catch { /* the token is dropped anyway */ }
      setToken(''); setUser(null); navigate('/login');
    },
    async refreshUser() { const fresh = (await api('/me')).user; setUser(fresh); return fresh; },
  }), [user, boot.config, boot.demo]);

  useEffect(() => {
    setSignedOutHandler(() => { setToken(''); setUser(null); });
  }, []);

  const isPrivate = route.path === '/app' || route.path.startsWith('/app/');
  const needLogin = !boot.loading && !boot.error && isPrivate && !user;
  const goApp = !boot.loading && user && ['/login', '/signup'].includes(route.path);
  useEffect(() => {
    if (needLogin) navigate('/login', { replace: true });
    if (goApp) navigate('/app', { replace: true });
  }, [needLogin, goApp]);

  if (boot.loading) return <div className="auth"><span /><Loading label="Opening Tapewise" /></div>;
  if (boot.error) {
    return <div className="wrap"><div className="page narrow"><h1>Tapewise</h1><ErrorNote error={boot.error} onRetry={load} /></div></div>;
  }
  if (needLogin || goApp) return null;

  const hit = find(isPrivate ? PRIVATE : PUBLIC, route.path);
  const body = hit
    ? <hit.Component key={route.path} params={hit.params} query={route.query} path={route.path} />
    : <NotFound inApp={isPrivate} />;
  return (
    <Session.Provider value={session}>
      <DemoBar />
      {isPrivate ? <Shell path={route.path}>{body}</Shell> : body}
    </Session.Provider>
  );
}

function NotFound({ inApp }) {
  return (
    <div className="page narrow">
      <div className="empty">
        <p className="eyebrow">404</p>
        <h1>This page is off the chart</h1>
        <p>The link may be old, or the page was moved.</p>
        <a className="btn" href={inApp ? '#/app' : '#/'}>{inApp ? 'Back to the dashboard' : 'Back to the start'}</a>
      </div>
    </div>
  );
}
