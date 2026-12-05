# Starter SaaS

[![Edit this app](https://logicpacks.io/badge/edit.svg)](https://logicpacks.io/Tech-Realm/starter-saas/edit)

A small SaaS app (Vite + React, Express) with Stripe checkout, Supabase auth and an OpenAI feature. It runs with zero keys: each provider has a built-in local mock that switches to live when you add its key.

![Starter SaaS screenshot](docs/screenshot.png)

Open as a pack: https://logicpacks.io/Tech-Realm/starter-saas

## Run it (one command, no keys)

```bash
./dev.sh
```

Open http://localhost:5173. Sign up (or use the demo account `demo@example.com` / `demo1234`), write taglines,
hit the Free limit of 3, upgrade to Pro on the mock checkout page and watch the plan change.

- `npm test` walks the whole flow on mocks (sign up, AI, checkout, signed webhook, restart, reset).
- `npm run reset` (or `POST /api/mock/reset`) restores the demo seed.
- Production, one port: `npm install && npm run build && PORT=8787 node server/index.js`.
- Ports: `PORT` (web, default 5173) and `API_PORT` (default 8787).

## Keys

Every key is optional. An empty key means that service runs on its built-in local mock (stateful, in `data/state.json`,
seeded from `.logicpacks/demo/`); the header shows a badge per service: `mock`, `LogicPacks mock` or `live`.

| Key | Powers | Default | Go live |
|---|---|---|---|
| `STRIPE_SECRET_KEY` | Checkout + subscriptions (`server/billing.js`) | mock checkout page, signed mock webhook | `logicpacks key add STRIPE_SECRET_KEY` |
| `STRIPE_WEBHOOK_SECRET` | Verifies `Stripe-Signature` on `/api/stripe/webhook` | internal mock secret | `logicpacks key add STRIPE_WEBHOOK_SECRET` |
| `SUPABASE_URL` + `SUPABASE_ANON_KEY` | Email/password auth and the `generations` table | mock auth (hashed passwords, signed tokens) + local table | `logicpacks key add SUPABASE_URL`, `logicpacks key add SUPABASE_ANON_KEY`, then run `supabase/schema.sql` once |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional, server-side admin work | not used by the mock | `logicpacks key add SUPABASE_SERVICE_ROLE_KEY` |
| `OPENAI_API_KEY` | The tagline writer (`server/ai.js`) | deterministic mock replies | `logicpacks key add OPENAI_API_KEY` |
| `OPENAI_BASE_URL` | Any OpenAI-compatible endpoint | `https://api.openai.com/v1` | set it in `.env` |

Services switch one at a time: add only the OpenAI key and billing and auth stay on mocks. Run with LogicPacks
(`./lp-run.sh`) and keys marked `lpmock` route every call to the LogicPacks local mock instead.

To go live, add your own key to your local LogicPacks vault (the value never goes into the repo or a chat):

```bash
logicpacks key add STRIPE_SECRET_KEY
```

or put it in a local `.env` (copy `.env.example`; `.env` is gitignored). Never paste key values into code, issues or an agent chat.

## Start from this template

```bash
uvx logicpacks@latest remix github.com/Tech-Realm/starter-saas
```

`remix` is in logicpacks 1.0.22 and later. With an older logicpacks, do it by hand:

```bash
gh repo fork Tech-Realm/starter-saas --clone=false
gh repo clone <you>/starter-saas && cd starter-saas
uvx logicpacks@latest add github.com/Tech-Realm/starter-saas --clone   # pack + local mocks in your clone
# add the credit line below to README.md, commit, push
```

Credit line for your copy:

```markdown
[![Edit this app](https://logicpacks.io/badge/edit.svg)](https://logicpacks.io/<you>/starter-saas/edit)

Remixed from [Tech-Realm/starter-saas](https://github.com/Tech-Realm/starter-saas) ([original on LogicPacks](https://logicpacks.io/Tech-Realm/starter-saas)). Make your own flavour: https://logicpacks.io/<you>/starter-saas/edit
```

## What is inside

```
dev.sh                 one command: install, API + web
server/index.js        Express routes, serves web/dist in production
server/billing.js      Stripe checkout, webhook signature check, plans (live or mock)
server/auth.js         Supabase auth + generations table (live or mock)
server/ai.js           OpenAI tagline writer (live or mock)
server/store.js        local mock state (data/state.json), seeded from .logicpacks/demo/
server/test.mjs        npm test: the full flow on mocks
web/src/               React app: Hero (dot field), Pricing, Dashboard, ModeBadges
web/src/nova.css       design tokens and fonts
supabase/schema.sql    table + row level security for live Supabase
.logicpacks/           repo pack: pack.yaml, rules.yaml, demo data, Super Skill
```

## Make it look great

The repo carries a Super Skill for agents: `.logicpacks/skills/make-it-look-great/SKILL.md`. Ask your agent to restyle or extend
the app and point it there. It holds the design rules (colours, type, motion, mobile, speed) and a checklist.

## License

MIT. Fonts (Fraunces, Geist, Geist Mono) are under the SIL Open Font License 1.1, see `web/public/fonts/LICENSE.txt`.
