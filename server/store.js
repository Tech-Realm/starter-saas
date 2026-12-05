// One JSON file holds the local mock state (Stripe, Supabase, OpenAI) and the app's own records (plans, usage).
// It is seeded from the made-up demo data in .logicpacks/demo/ and survives restarts until you reset it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './config.js';

const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const FILE = path.join(DATA_DIR, 'state.json');
const DEMO = path.join(ROOT, '.logicpacks', 'demo');

let state = null;

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return `scrypt$${salt}$${crypto.scryptSync(password, salt, 32).toString('hex')}`;
}

export function checkPassword(password, stored) {
  const [, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const got = crypto.scryptSync(password, salt, 32);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

function readDemo(name) {
  try { return JSON.parse(fs.readFileSync(path.join(DEMO, `${name}.json`), 'utf8')); } catch { return {}; }
}

function seed() {
  const stripe = readDemo('stripe');
  const supabase = readDemo('supabase');
  const openai = readDemo('openai');
  const users = (supabase.users || []).map(({ password, ...u }) => ({ ...u, password_hash: hashPassword(password || 'demo1234') }));
  return {
    version: 1,
    // Per-install signing material for mock JWTs and mock webhooks. Generated locally, never committed.
    secrets: { jwt: crypto.randomBytes(24).toString('hex'), webhook: 'whsec_mock_' + crypto.randomBytes(8).toString('hex') },
    counters: {},
    stripe: { customers: stripe.customers || [], subscriptions: stripe.subscriptions || [], checkout_sessions: stripe.checkout_sessions || [], events: [] },
    supabase: { users, generations: supabase.generations || [] },
    openai: { completions: openai.completions || [] },
    app: { plans: {}, usage: {} },
  };
}

export function load() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { state = seed(); save(); }
  return state;
}

export function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, FILE);
}

export function reset() {
  state = seed();
  save();
  return state;
}

// Deterministic ids: prefix + a per-prefix counter (cs_mock_0001, usr_mock_0002 ...).
export function nextId(prefix) {
  const s = load();
  s.counters[prefix] = (s.counters[prefix] || 0) + 1;
  return `${prefix}_${String(s.counters[prefix]).padStart(4, '0')}`;
}

export const STATE_FILE = FILE;
