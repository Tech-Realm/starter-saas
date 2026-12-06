# AGENTS.md

Tapewise, a virtual sizing SaaS starter. `frontend/` is Vite + React with plain CSS (hash routes, one stylesheet).
`backend/` is Python 3.12, FastAPI and SQLite through the standard library; it calls no outside service.
The sizing engine is `backend/sizing.py` (pure functions, unit tested); charts are `backend/data/charts.json`.
Plans and limits are enforced on the server from `PLANS` in `backend/billing.py`; a plan only changes in
`billing.confirm_checkout` and `billing.cancel`. Keep it that way.
State lives in SQLite only (sessions, rate limits, demo reset time): no in-memory state, no background jobs.
Schema changes: append a new entry to `MIGRATIONS` in `backend/db.py`, never edit an old one.
All measurements are stored in centimetres and kilograms; `frontend/src/units.js` converts for display.

<!-- logicpacks:start -->
## LogicPacks: how to run and change this repo
Run with no keys and no account: `./dev.sh` (app on http://localhost:5310, API on 8310). Create any account; the first one is the admin.
Or: `uvx logicpacks@latest add github.com/Tech-Realm/starter-saas --clone`, then `./lp-run.sh ./dev.sh`.
- Pack: `.logicpacks/pack.yaml`. Rules: `.logicpacks/rules.yaml`.
- Keys (names only): none. The app has no API keys; settings are listed in `.env.example`.
- Keys rule: never paste or print secret values, never commit `.env`.
- Super Skill `make-it-look-great`: `.logicpacks/skills/make-it-look-great/SKILL.md` (read it before any UI change).
- Before you finish: `npm test` (backend tests + frontend build). `backend/billing.py`, `backend/security.py` and `backend/db.py` need maintainer review.
<!-- logicpacks:end -->
