# AGENTS.md

Tapewise, a virtual sizing SaaS starter. `frontend/` is Vite + React with plain CSS (hash routes, one stylesheet).
`backend/` is Python 3.12, FastAPI and SQLite through the standard library; it calls no outside service.
The sizing engine is `backend/sizing.py` (pure functions, unit tested); charts are `backend/data/charts.json`.
Plans and limits are enforced on the server from `PLANS` in `backend/billing.py`; a plan only changes in
`billing.confirm_checkout` and `billing.cancel`. Keep it that way.
State lives in SQLite only (sessions, rate limits, demo reset time): no in-memory state, no background jobs.
Schema changes: append a new entry to `MIGRATIONS` in `backend/db.py`, never edit an old one.
All measurements are stored in centimetres and kilograms; `frontend/src/units.js` converts for display.

## Deploy, change, open a PR

### Deploy (one command)
`uvx logicpacks@latest deploy` from the repo root (logicpacks 1.0.22 or newer). It builds `frontend/` and publishes it to
Cloudflare Pages in the person's own account, runs `backend/` on LogicPacks Deploy, points the frontend at the backend and
prints both live links. First time only: `uvx logicpacks@latest deploy login cloudflare` and
`uvx logicpacks@latest deploy login logicpacks --email <their email> --accept-terms`.
After the first deploy, lock the backend to the frontend's address: `uvx logicpacks@latest deploy env set ALLOWED_ORIGINS=<frontend link>`
(add `DEMO_MODE=1 TRUST_PROXY=1` there if strangers will use it). Or run it anywhere with Docker: `docker build -t app . && docker run -p 8080:8080 app`.

### Make a change and open a pull request
1. `git checkout -b <short-name>` (never commit to `main` directly).
2. Read the Super Skill before any UI change, make the smallest change that does the job, then run `npm test` until it exits 0.
3. `git add -A && git commit -m "<what changed and why>"`, then `git push -u origin <short-name>`.
4. `gh pr create --fill` (the person's own GitHub login). Put the live link from the deploy step in the PR text.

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
