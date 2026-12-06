// Sign up, log in, forgot password, reset password.
import { useState } from 'react';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { Brand, ErrorNote, TextField, useSession } from '../ui.jsx';

function AuthFrame({ title, intro, children, foot }) {
  return (
    <div className="auth">
      <div>
        <div className="wrap site-head"><Brand /></div>
        <div className="tape" aria-hidden="true" />
      </div>
      <main className="auth-main">
        <div className="auth-card rise">
          <div><h1>{title}</h1>{intro && <p className="muted">{intro}</p>}</div>
          {children}
          {foot && <p className="small muted">{foot}</p>}
        </div>
      </main>
    </div>
  );
}

function useSubmit(action) {
  const [state, setState] = useState({ busy: false, error: null });
  const submit = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: null });
    try { await action(); setState({ busy: false, error: null }); } catch (error) { setState({ busy: false, error }); }
  };
  return [state, submit];
}

export function Signup() {
  const { signIn, demo } = useSession();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const [state, submit] = useSubmit(async () => {
    const out = await api('/auth/signup', { method: 'POST', body: form });
    signIn(out.token, out.user);
    navigate('/app');
  });
  return (
    <AuthFrame title="Create your account" intro="Free plan: 10 size checks a month. No card needed."
      foot={<>Already have an account? <a className="inline" href="#/login">Log in</a></>}>
      {demo?.demo && <div className="note info" role="note">Demo: data resets every 24 hours. Do not enter real personal data. Any made-up email works; nothing is sent to it.</div>}
      <form className="card stack" onSubmit={submit}>
        <TextField label="Name" hint="Optional. Shown in the app only." autoComplete="name" maxLength={60} value={form.name} onChange={set('name')} />
        <TextField label="Email" type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={set('email')} />
        <TextField label="Password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
          hint="At least 8 characters." value={form.password} onChange={set('password')} />
        <ErrorNote error={state.error} />
        <button className="btn primary block" disabled={state.busy}>{state.busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </AuthFrame>
  );
}

export function Login() {
  const { signIn } = useSession();
  const [form, setForm] = useState({ email: '', password: '' });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const [state, submit] = useSubmit(async () => {
    const out = await api('/auth/login', { method: 'POST', body: form });
    signIn(out.token, out.user);
    navigate('/app');
  });
  return (
    <AuthFrame title="Log in" foot={<>New here? <a className="inline" href="#/signup">Create a free account</a></>}>
      <form className="card stack" onSubmit={submit}>
        <TextField label="Email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        <TextField label="Password" type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} />
        <ErrorNote error={state.error} />
        <button className="btn primary block" disabled={state.busy}>{state.busy ? 'Logging in…' : 'Log in'}</button>
        <a className="inline small" href="#/forgot">Forgot your password?</a>
      </form>
    </AuthFrame>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(null);
  const [state, submit] = useSubmit(async () => setSent(await api('/auth/forgot', { method: 'POST', body: { email } })));
  const link = sent?.reset_token ? `${window.location.href.split('#')[0]}#/reset/${sent.reset_token}` : null;
  return (
    <AuthFrame title="Reset your password" intro="Enter your account email and we will make a reset link."
      foot={<a className="inline" href="#/login">Back to log in</a>}>
      {!sent && (
        <form className="card stack" onSubmit={submit}>
          <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <ErrorNote error={state.error} />
          <button className="btn primary block" disabled={state.busy}>{state.busy ? 'Working…' : 'Make reset link'}</button>
        </form>
      )}
      {sent && !sent.demo && <div className="note ok" role="status">{sent.message} The link works for one hour.</div>}
      {sent && sent.demo && (
        <div className="card stitched stack" role="status">
          <p className="eyebrow">In demo mode the email is shown here instead of being sent</p>
          {link
            ? (
              <>
                <p><b>Subject:</b> Reset your Tapewise password</p>
                <p className="small">Open this link within one hour to choose a new password:</p>
                <a className="inline small mono break" href={`#/reset/${sent.reset_token}`}>{link}</a>
              </>
            )
            : <p>No account uses that email in this demo, so there is no email to show.</p>}
        </div>
      )}
    </AuthFrame>
  );
}

export function Reset({ params }) {
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [state, submit] = useSubmit(async () => {
    await api('/auth/reset', { method: 'POST', body: { token: params.token, password } });
    setDone(true);
  });
  return (
    <AuthFrame title="Choose a new password">
      {done
        ? <div className="stack"><div className="note ok" role="status">Your password is changed. Other devices were logged out.</div><a className="btn primary" href="#/login">Log in</a></div>
        : (
          <form className="card stack" onSubmit={submit}>
            <TextField label="New password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
              hint="At least 8 characters." value={password} onChange={(e) => setPassword(e.target.value)} />
            <ErrorNote error={state.error} />
            <button className="btn primary block" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save new password'}</button>
          </form>
        )}
    </AuthFrame>
  );
}
