// npm test: start the API on a spare port with every key empty, then walk the whole mock flow.
// sign up -> AI generate -> free limit -> checkout -> mock pay -> signed webhook -> Pro -> restart keeps state -> reset.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-saas-test-'));
const env = { ...process.env, PORT: String(port), DATA_DIR: dataDir };
for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_API_BASE', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL']) env[k] = '';

let proc;
async function start() {
  proc = spawn(process.execPath, [path.join(root, 'server/index.js')], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}
const stop = () => new Promise((r) => { proc.once('exit', r); proc.kill(); });

let token = '';
async function call(p, opts = {}) {
  const r = await fetch(base + p, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', Origin: base, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    redirect: 'manual',
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, headers: r.headers };
}

const step = (name) => console.log(`ok  ${name}`);
try {
  await start();
  const st = await call('/api/status');
  assert.deepEqual(st.json.services, { stripe: 'mock', supabase: 'mock', openai: 'mock' });
  step('status: all three services on mocks');

  const su = await call('/api/auth/signup', { body: { email: 'test@example.com', password: 'correct-horse' } });
  assert.equal(su.status, 200, su.text);
  token = su.json.access_token;
  assert.equal((await call('/api/auth/signin', { body: { email: 'test@example.com', password: 'wrong-pass' } })).status, 401);
  const si = await call('/api/auth/signin', { body: { email: 'test@example.com', password: 'correct-horse' } });
  assert.equal(si.status, 200);
  token = si.json.access_token;
  step('sign up, wrong password refused, sign in');

  const g1 = await call('/api/generate', { body: { prompt: 'A budgeting app for students' } });
  assert.equal(g1.status, 200, g1.text);
  assert.equal(g1.json.output.split('\n').length, 3);
  const again = await call('/api/generate', { body: { prompt: 'A budgeting app for students' } });
  assert.equal(again.json.output, g1.json.output, 'mock replies are deterministic');
  await call('/api/generate', { body: { prompt: 'third' } });
  const limited = await call('/api/generate', { body: { prompt: 'fourth' } });
  assert.equal(limited.status, 402);
  step('AI generate (deterministic), Free limit of 3 enforced');

  const co = await call('/api/billing/checkout', { body: { plan: 'pro' } });
  assert.equal(co.status, 200, co.text);
  assert.match(co.json.url, /\/mock-checkout\/cs_mock_\d+$/);
  const page = await call(new URL(co.json.url).pathname);
  assert.match(page.text, /Mock checkout/);
  const bad = await fetch(`${base}/api/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': 't=1,v1=00' }, body: '{}' });
  assert.equal(bad.status, 400);
  const pay = await call(`/mock-checkout/${co.json.id}/pay`, { method: 'POST' });
  assert.equal(pay.status, 303);
  assert.match(pay.headers.get('location'), /checkout=success&session_id=cs_mock_/);
  const me = await call('/api/me');
  assert.equal(me.json.plan.plan, 'pro');
  assert.equal(me.json.usage.limit, null);
  assert.equal((await call('/api/billing/confirm', { body: { session_id: co.json.id } })).json.plan, 'pro');
  assert.equal((await call('/api/generate', { body: { prompt: 'fourth' } })).status, 200);
  step('checkout -> mock pay -> signed webhook -> plan Pro (bad signature refused)');

  await stop();
  await start();
  const me2 = await call('/api/me');
  assert.equal(me2.json.plan.plan, 'pro');
  assert.equal((await call('/api/generations')).json.length, 4);
  step('restart keeps state');

  assert.equal((await call('/api/mock/reset', { method: 'POST' })).status, 200);
  assert.equal((await call('/api/me')).status, 401);
  token = '';
  const demo = await call('/api/auth/signin', { body: { email: 'demo@example.com', password: 'demo1234' } });
  assert.equal(demo.status, 200);
  step('reset restores the demo seed (demo@example.com)');
  console.log('PASS');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  if (proc && proc.exitCode === null) await stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
