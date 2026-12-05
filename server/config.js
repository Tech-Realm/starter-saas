// Which provider runs where. An empty key means the built-in local mock.
// A key that contains "lpmock" is a LogicPacks mock key: the app takes its live code path,
// pointed at the base URL LogicPacks set (its local stateful mock), so nothing leaves the machine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') process.loadEnvFile(envFile);

const env = (name) => (process.env[name] || '').trim();

function mode(key) {
  if (!key) return 'mock';
  return key.includes('lpmock') ? 'lpmock' : 'live';
}

export function config() {
  const stripeKey = env('STRIPE_SECRET_KEY');
  const supabaseUrl = env('SUPABASE_URL');
  const supabaseAnon = env('SUPABASE_ANON_KEY');
  const openaiKey = env('OPENAI_API_KEY');
  return {
    stripe: {
      mode: mode(stripeKey),
      key: stripeKey,
      base: (env('STRIPE_API_BASE') || 'https://api.stripe.com').replace(/\/$/, ''),
      webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
    },
    supabase: {
      mode: supabaseUrl && supabaseAnon ? mode(supabaseAnon) : 'mock',
      url: supabaseUrl.replace(/\/$/, ''),
      anonKey: supabaseAnon,
      serviceKey: env('SUPABASE_SERVICE_ROLE_KEY'),
    },
    openai: {
      mode: mode(openaiKey),
      key: openaiKey,
      base: (env('OPENAI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/$/, ''),
      model: env('OPENAI_MODEL') || 'gpt-4o-mini',
    },
  };
}

export const PLANS = {
  free: { name: 'Free', price: 0, generations: 3 },
  pro: { name: 'Pro', price: 1900, generations: null },
  team: { name: 'Team', price: 4900, generations: null },
};
