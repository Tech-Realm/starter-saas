// Auth + data through Supabase (REST), or a local mock with the same shape when SUPABASE_URL / SUPABASE_ANON_KEY are empty.
import crypto from 'node:crypto';
import { config } from './config.js';
import { load, save, nextId, hashPassword, checkPassword } from './store.js';

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

function signJwt(payload) {
  const s = load();
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64(payload);
  const sig = crypto.createHmac('sha256', s.secrets.jwt).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

function verifyJwt(token) {
  const [head, body, sig] = String(token).split('.');
  if (!head || !body || !sig) return null;
  const want = crypto.createHmac('sha256', load().secrets.jwt).update(`${head}.${body}`).digest('base64url');
  if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp && p.exp < Date.now() / 1000 ? null : p;
}

async function supa(path, { method = 'GET', token, body, prefer } = {}) {
  const c = config().supabase;
  const r = await fetch(`${c.url}${path}`, {
    method,
    headers: {
      apikey: c.anonKey,
      Authorization: `Bearer ${token || c.anonKey}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.msg || data.error_description || data.message || `Supabase ${r.status}`), { status: r.status });
  return data;
}

const session = (user, token) => ({ access_token: token, user: { id: user.id, email: user.email } });

export async function signUp(email, password) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw Object.assign(new Error('Enter a valid email.'), { status: 400 });
  if (String(password || '').length < 8) throw Object.assign(new Error('Use at least 8 characters.'), { status: 400 });
  if (config().supabase.mode === 'mock') {
    const s = load();
    if (s.supabase.users.some((u) => u.email === email)) throw Object.assign(new Error('That email already has an account.'), { status: 409 });
    const user = { id: nextId('usr_mock'), email, password_hash: hashPassword(password), created_at: new Date().toISOString() };
    s.supabase.users.push(user);
    save();
    return session(user, signJwt({ sub: user.id, email, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }));
  }
  await supa('/auth/v1/signup', { method: 'POST', body: { email, password } });
  return signIn(email, password);
}

export async function signIn(email, password) {
  email = String(email || '').trim().toLowerCase();
  if (config().supabase.mode === 'mock') {
    const user = load().supabase.users.find((u) => u.email === email);
    if (!user || !checkPassword(String(password || ''), user.password_hash)) throw Object.assign(new Error('Wrong email or password.'), { status: 401 });
    return session(user, signJwt({ sub: user.id, email, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }));
  }
  const d = await supa('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  return session(d.user, d.access_token);
}

// Express middleware: req.user = {id, email, token} from "Authorization: Bearer <token>".
export async function requireUser(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Sign in first.' });
  try {
    if (config().supabase.mode === 'mock') {
      const p = verifyJwt(token);
      if (!p) return res.status(401).json({ error: 'Session expired. Sign in again.' });
      req.user = { id: p.sub, email: p.email, token };
    } else {
      const u = await supa('/auth/v1/user', { token });
      req.user = { id: u.id, email: u.email, token };
    }
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
}

// The "generations" table (see supabase/schema.sql for the live table + row level security).
export async function listGenerations(user) {
  if (config().supabase.mode === 'mock') {
    return load().supabase.generations.filter((g) => g.user_id === user.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 20);
  }
  return supa(`/rest/v1/generations?select=*&user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=20`, { token: user.token });
}

export async function insertGeneration(user, prompt, output) {
  const row = { user_id: user.id, prompt, output };
  if (config().supabase.mode === 'mock') {
    const s = load();
    const full = { id: nextId('gen_mock'), ...row, created_at: new Date().toISOString() };
    s.supabase.generations.push(full);
    save();
    return full;
  }
  const d = await supa('/rest/v1/generations', { method: 'POST', token: user.token, body: row, prefer: 'return=representation' });
  return Array.isArray(d) ? d[0] : d;
}
