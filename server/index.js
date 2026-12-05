// Starter SaaS API. Every provider runs live with a key or on the built-in local mock without one.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ROOT, config, PLANS } from './config.js';
import { load, save, reset } from './store.js';
import { signUp, signIn, requireUser, listGenerations, insertGeneration } from './auth.js';
import { writeTaglines } from './ai.js';
import { planOf, createCheckout, confirmCheckout, handleWebhook, payMockSession, mockSession } from './billing.js';
import { mockCheckoutPage } from './mock-checkout.js';

const DEV = process.argv.includes('--dev');
const PORT = Number(DEV ? process.env.API_PORT || 8787 : process.env.PORT || 8787);
const SELF = `http://127.0.0.1:${PORT}`;

const app = express();
app.disable('x-powered-by');

// Stripe needs the raw body to check the signature, so this route comes before express.json().
app.post('/api/stripe/webhook', express.raw({ type: '*/*' }), (req, res) => {
  const out = handleWebhook(req.body.toString('utf8'), req.get('stripe-signature'));
  res.status(out.status).json(out.body);
});

app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false }));

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => res.status(e.status || 500).json({ error: e.message || 'Something went wrong.' }));
const origin = (req) => req.get('origin') || `${req.protocol}://${req.get('host')}`;
const anyMock = () => Object.values(config()).some((c) => c.mode !== 'live');

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/status', (_req, res) => {
  const c = config();
  res.json({
    services: { stripe: c.stripe.mode, supabase: c.supabase.mode, openai: c.openai.mode },
    plans: Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, { name: p.name, price: p.price, generations: p.generations }])),
  });
});

app.post('/api/auth/signup', wrap(async (req, res) => res.json(await signUp(req.body.email, req.body.password))));
app.post('/api/auth/signin', wrap(async (req, res) => res.json(await signIn(req.body.email, req.body.password))));

app.get('/api/me', requireUser, wrap(async (req, res) => {
  const plan = planOf(req.user.id);
  const used = load().app.usage[req.user.id] || 0;
  res.json({ user: { id: req.user.id, email: req.user.email }, plan, usage: { used, limit: PLANS[plan.plan].generations } });
}));

app.get('/api/generations', requireUser, wrap(async (req, res) => res.json(await listGenerations(req.user))));

app.post('/api/generate', requireUser, wrap(async (req, res) => {
  const prompt = String(req.body.prompt || '').trim().slice(0, 500);
  if (!prompt) return res.status(400).json({ error: 'Describe your product in a sentence.' });
  const plan = planOf(req.user.id);
  const limit = PLANS[plan.plan].generations;
  const s = load();
  const used = s.app.usage[req.user.id] || 0;
  if (limit !== null && used >= limit) return res.status(402).json({ error: `The Free plan includes ${limit} generations. Upgrade for unlimited.`, upgrade: true });
  const out = await writeTaglines(prompt);
  s.app.usage[req.user.id] = used + 1;
  save();
  res.json(await insertGeneration(req.user, prompt, out.text));
}));

app.post('/api/billing/checkout', requireUser, wrap(async (req, res) => res.json(await createCheckout(req.user, req.body.plan || 'pro', origin(req)))));
app.post('/api/billing/confirm', requireUser, wrap(async (req, res) => res.json(await confirmCheckout(req.user, String(req.body.session_id || '')))));

// Mock-only routes.
app.get('/mock-checkout/:id', (req, res) => {
  const sess = config().stripe.mode === 'mock' && mockSession(req.params.id);
  if (!sess) return res.status(404).send('Not found');
  res.type('html').send(mockCheckoutPage(sess));
});
app.post('/mock-checkout/:id/pay', wrap(async (req, res) => {
  if (config().stripe.mode !== 'mock') return res.status(404).send('Not found');
  const sess = await payMockSession(req.params.id, SELF);
  res.redirect(303, sess.success_url);
}));
app.post('/api/mock/reset', (_req, res) => {
  if (!anyMock()) return res.status(404).json({ error: 'No service is on a mock.' });
  reset();
  res.json({ ok: true });
});

// Production: serve the built frontend from the same port.
const dist = path.join(ROOT, 'web', 'dist');
if (!DEV && fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

load();
app.listen(PORT, process.env.HOST || '127.0.0.1', () => {
  const c = config();
  console.log(`starter-saas API on ${SELF}  stripe=${c.stripe.mode} supabase=${c.supabase.mode} openai=${c.openai.mode}`);
});
