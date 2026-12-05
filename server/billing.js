// Billing: Stripe Checkout (subscription mode) over REST, or a local mock checkout when STRIPE_SECRET_KEY is empty.
// The plan only changes from a verified webhook (checkout.session.completed) or a confirmed session lookup.
import crypto from 'node:crypto';
import { config, PLANS } from './config.js';
import { load, save, nextId } from './store.js';

// application/x-www-form-urlencoded with Stripe's bracket notation: {a: {b: 1}} -> a[b]=1
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v && typeof v === 'object') form(v, key, out);
    else if (v !== undefined && v !== null) out.append(key, String(v));
  }
  return out;
}

async function stripe(path, { method = 'GET', body } = {}) {
  const c = config().stripe;
  const r = await fetch(`${c.base}/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error?.message || `Stripe ${r.status}`), { status: 502 });
  return d;
}

export function planOf(userId) {
  const p = load().app.plans[userId];
  return p && PLANS[p.plan] ? p : { plan: 'free', status: 'active' };
}

function setPlan(userId, plan, ref) {
  const s = load();
  s.app.plans[userId] = { plan, status: 'active', since: new Date().toISOString(), ref };
  save();
}

export async function createCheckout(user, plan, origin) {
  if (!['pro', 'team'].includes(plan)) throw Object.assign(new Error('Unknown plan.'), { status: 400 });
  const p = PLANS[plan];
  const success_url = `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}#/app`;
  const cancel_url = `${origin}/#/app`;
  if (config().stripe.mode === 'mock') {
    const s = load();
    const id = nextId('cs_mock');
    s.stripe.checkout_sessions.push({
      id, object: 'checkout.session', mode: 'subscription', status: 'open', payment_status: 'unpaid',
      amount_total: p.price, currency: 'usd', customer_email: user.email, client_reference_id: user.id,
      metadata: { plan }, success_url: success_url.replace('{CHECKOUT_SESSION_ID}', id), cancel_url,
      created: Math.floor(Date.now() / 1000),
    });
    save();
    return { id, url: `${origin}/mock-checkout/${id}` };
  }
  const d = await stripe('/checkout/sessions', {
    method: 'POST',
    body: {
      mode: 'subscription', success_url, cancel_url, client_reference_id: user.id, customer_email: user.email,
      metadata: { plan },
      line_items: { 0: { quantity: 1, price_data: { currency: 'usd', unit_amount: p.price, recurring: { interval: 'month' }, product_data: { name: `Starter SaaS ${p.name}` } } } },
    },
  });
  return { id: d.id, url: d.url };
}

// After the redirect back: look the session up and apply it (works without a webhook secret too).
export async function confirmCheckout(user, sessionId) {
  const sess = config().stripe.mode === 'mock'
    ? load().stripe.checkout_sessions.find((x) => x.id === sessionId)
    : await stripe(`/checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!sess || sess.client_reference_id !== user.id) throw Object.assign(new Error('Checkout not found.'), { status: 404 });
  if (sess.status === 'complete' && ['paid', 'no_payment_required'].includes(sess.payment_status)) setPlan(user.id, sess.metadata?.plan || 'pro', sess.id);
  return planOf(user.id);
}

// Stripe-Signature: "t=<unix>,v1=<hex hmac-sha256 of `${t}.${rawBody}`>"
export function signPayload(raw, secret, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
}

export function verifySignature(raw, header, secret, toleranceSec = 300) {
  const parts = Object.fromEntries(String(header || '').split(',').map((kv) => kv.split('=')));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const want = Buffer.from(signPayload(raw, secret, t).split('v1=')[1]);
  const got = Buffer.from(parts.v1);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

function webhookSecret() {
  const c = config().stripe;
  return c.webhookSecret || (c.mode === 'mock' ? load().secrets.webhook : '');
}

export function handleWebhook(raw, sigHeader) {
  const secret = webhookSecret();
  if (!secret) return { status: 400, body: { error: 'Set STRIPE_WEBHOOK_SECRET to receive live webhooks.' } };
  if (!verifySignature(raw, sigHeader, secret)) return { status: 400, body: { error: 'Bad signature.' } };
  const event = JSON.parse(raw);
  if (event.type === 'checkout.session.completed') {
    const o = event.data.object;
    if (o.client_reference_id) setPlan(o.client_reference_id, o.metadata?.plan || 'pro', o.id);
  }
  if (event.type === 'customer.subscription.deleted') {
    const uid = event.data.object.metadata?.user_id;
    if (uid) setPlan(uid, 'free', event.data.object.id);
  }
  return { status: 200, body: { received: true } };
}

// Mock only: "pay" a mock session, then deliver a signed webhook to our own endpoint, the way Stripe would.
export async function payMockSession(id, selfUrl) {
  const s = load();
  const sess = s.stripe.checkout_sessions.find((x) => x.id === id);
  if (!sess) throw Object.assign(new Error('Unknown mock session.'), { status: 404 });
  if (sess.status !== 'complete') {
    const custId = nextId('cus_mock');
    const subId = nextId('sub_mock');
    s.stripe.customers.push({ id: custId, object: 'customer', email: sess.customer_email });
    s.stripe.subscriptions.push({ id: subId, object: 'subscription', customer: custId, status: 'active', plan: sess.metadata.plan, metadata: { user_id: sess.client_reference_id } });
    Object.assign(sess, { status: 'complete', payment_status: 'paid', customer: custId, subscription: subId });
    const event = { id: nextId('evt_mock'), object: 'event', type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: sess } };
    s.stripe.events.push({ id: event.id, type: event.type });
    save();
    const raw = JSON.stringify(event);
    const r = await fetch(`${selfUrl}/api/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signPayload(raw, webhookSecret()) }, body: raw });
    if (!r.ok) throw Object.assign(new Error(`Webhook delivery failed (${r.status}).`), { status: 502 });
  }
  return sess;
}

export function mockSession(id) {
  return load().stripe.checkout_sessions.find((x) => x.id === id) || null;
}
