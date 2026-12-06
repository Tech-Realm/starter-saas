// Account settings, change password, delete account.
import { useState } from 'react';
import { api, setToken } from '../api.js';
import { navigate } from '../router.js';
import { ErrorNote, FIT_OPTIONS, PageHead, Segmented, TextField, useSession } from '../ui.jsx';

function useAction() {
  const [state, setState] = useState({ busy: false, error: null, done: false });
  const run = async (fn) => {
    setState({ busy: true, error: null, done: false });
    try { await fn(); setState({ busy: false, error: null, done: true }); } catch (error) { setState({ busy: false, error, done: false }); }
  };
  return [state, run];
}

export default function Settings() {
  const { user, setUser } = useSession();
  const [form, setForm] = useState({ name: user.name, units: user.units, fit_pref: user.fit_pref });
  const [saved, save] = useAction();
  const [pw, setPw] = useState({ current: '', new: '' });
  const [pwState, changePw] = useAction();
  const [del, setDel] = useState('');
  const [delState, remove] = useAction();
  return (
    <div className="page narrow">
      <PageHead eyebrow="Settings" title="Your account"><span className="mono">{user.email}</span></PageHead>

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(async () => setUser((await api('/me', { method: 'PATCH', body: form })).user)); }}>
        <h2>Preferences</h2>
        <TextField label="Name" maxLength={60} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Segmented legend="Units" name="units" value={form.units} onChange={(v) => setForm({ ...form, units: v })} options={[['cm', 'Centimetres, kg'], ['in', 'Inches, lb']]} />
        <Segmented legend="Default fit preference" name="fitpref" value={form.fit_pref} onChange={(v) => setForm({ ...form, fit_pref: v })} options={FIT_OPTIONS} />
        <ErrorNote error={saved.error} />
        {saved.done && <div className="note ok" role="status">Saved.</div>}
        <div><button className="btn primary" disabled={saved.busy}>{saved.busy ? 'Saving…' : 'Save preferences'}</button></div>
      </form>

      <form className="card stack" onSubmit={(e) => {
        e.preventDefault();
        changePw(async () => { const out = await api('/me/password', { method: 'POST', body: pw }); setToken(out.token); setPw({ current: '', new: '' }); });
      }}>
        <h2>Change password</h2>
        <TextField label="Current password" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
        <TextField label="New password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} hint="At least 8 characters." value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} />
        <ErrorNote error={pwState.error} />
        {pwState.done && <div className="note ok" role="status">Password changed. Other devices were logged out.</div>}
        <div><button className="btn" disabled={pwState.busy}>{pwState.busy ? 'Changing…' : 'Change password'}</button></div>
      </form>

      <form className="card stack danger-zone" onSubmit={(e) => {
        e.preventDefault();
        remove(async () => { await api('/me/delete', { method: 'POST', body: { password: del } }); setToken(''); setUser(null); navigate('/'); });
      }}>
        <h2>Delete my account</h2>
        <p className="small">This removes your account, profiles, size checks, charts and invoices for good. It cannot be undone.</p>
        <TextField label="Confirm with your password" type="password" autoComplete="current-password" required value={del} onChange={(e) => setDel(e.target.value)} />
        <ErrorNote error={delState.error} />
        <div><button className="btn danger" disabled={delState.busy}>{delState.busy ? 'Deleting…' : 'Delete my account and data'}</button></div>
      </form>
    </div>
  );
}
