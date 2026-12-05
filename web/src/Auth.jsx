import { useState } from 'react';
import { api, setToken } from './api.js';

export default function Auth({ onDone, mode: initial = 'signup', supabaseMode }) {
  const [mode, setMode] = useState(initial);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const d = await api(`/api/auth/${mode}`, { method: 'POST', body: { email, password } });
      setToken(d.access_token);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth wrap">
      <form className="card auth-card rise" onSubmit={submit}>
        <p className="eyebrow">{mode === 'signup' ? 'Create your account' : 'Welcome back'}</p>
        <h2>{mode === 'signup' ? 'Start free.' : 'Sign in.'}</h2>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
          {mode === 'signup' ? 'Have an account? Sign in' : 'New here? Create an account'}
        </button>
        {supabaseMode !== 'live' && <p className="hint mono">Auth runs on a local mock. Demo: demo@example.com / demo1234</p>}
      </form>
    </main>
  );
}
