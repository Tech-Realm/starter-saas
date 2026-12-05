# AGENTS.md

Starter SaaS: Vite + React (`web/`) and Express (`server/`). Stripe, Supabase and OpenAI are called with plain fetch;
each falls back to a built-in local mock when its key is empty (`server/config.js` decides the mode).
State for the mocks and the app (plans, usage) is in `data/state.json` (gitignored); `npm run reset` restores the demo seed.
Plans only change from a verified webhook or a confirmed checkout lookup (`server/billing.js`); keep it that way.

<!-- logicpacks:start -->
## LogicPacks: how to run and change this repo
Run on mocks (no keys, no account): `./dev.sh`. Every key empty = built-in mocks; demo login demo@example.com / demo1234.
Or: `uvx logicpacks@latest add github.com/Tech-Realm/starter-saas --clone`, then `./lp-mock.sh &` and `./lp-run.sh ./dev.sh`.
- Pack: `.logicpacks/pack.yaml`. Rules: `.logicpacks/rules.yaml`.
- Keys (names only): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY (+ OPENAI_BASE_URL). All optional.
- Keys rule: never paste or print key values, never commit `.env`. Add a real key with `logicpacks key add NAME`.
- Super Skill `make-it-look-great`: `.logicpacks/skills/make-it-look-great/SKILL.md` (read it before any UI change).
- Before you finish: `npm test` (full mock flow) and `npm run build`. `server/billing.js` and `supabase/**` need maintainer review.
<!-- logicpacks:end -->
