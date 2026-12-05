// The AI feature: write three launch taglines for a product. OpenAI chat completions over fetch,
// or a deterministic local mock when OPENAI_API_KEY is empty. OPENAI_BASE_URL is honoured (proxies, LogicPacks mock).
import crypto from 'node:crypto';
import { config } from './config.js';
import { load, save } from './store.js';

const SYSTEM = 'You write short launch taglines. Reply with exactly three lines, each under 12 words, no numbering, no quotes.';

function mockTaglines(prompt) {
  // "A budgeting app for students" -> noun "budgeting app", audience "students".
  const clean = String(prompt).replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  const [head, audience] = clean.split(/\s+(?:for|that|to|which)\s+/i);
  const noun = (head || '').replace(/^(a|an|the|my|our)\s+/i, '').split(' ').slice(0, 4).join(' ') || 'your product';
  const Noun = noun[0].toUpperCase() + noun.slice(1);
  const h = crypto.createHash('sha256').update(String(prompt)).digest();
  const middles = ['the calm way to', 'one place to', 'a quieter way to', 'the shortest path to', 'everything you need to'];
  const ends = ['get real work done.', 'launch this week.', 'keep customers happy.', 'stop juggling tabs.', 'grow without the noise.'];
  const first = audience
    ? `${Noun} for ${audience.split(' ').slice(0, 4).join(' ')}: ${middles[h[1] % 5]} ${ends[h[2] % 5]}`
    : `${['Meet', 'Say hello to', 'Ship faster with', 'Finally,'][h[0] % 4]} ${noun}: ${middles[h[1] % 5]} ${ends[h[2] % 5]}`;
  return [
    first,
    `${Noun}, minus the busywork.`,
    `Less setup. More ${['momentum', 'focus', 'shipping', 'calm', 'customers'][h[3] % 5]}.`,
  ].join('\n');
}

export async function writeTaglines(prompt) {
  const c = config().openai;
  if (c.mode === 'mock') {
    const s = load();
    const text = mockTaglines(prompt);
    s.openai.completions.push({ id: `chatcmpl_mock_${s.openai.completions.length + 1}`, model: 'mock', prompt, text, created: Math.floor(Date.now() / 1000) });
    save();
    return { text, model: 'mock' };
  }
  const r = await fetch(`${c.base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: c.model, temperature: 0.8, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }] }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error?.message || `OpenAI ${r.status}`), { status: 502 });
  return { text: (d.choices?.[0]?.message?.content || '').trim(), model: d.model || c.model };
}
