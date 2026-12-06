# Starter SaaS: Tapewise, a virtual sizing app

[![Edit this app](https://logicpacks.io/badge/edit.svg)](https://logicpacks.io/Tech-Realm/starter-saas/edit)

A complete, working SaaS product to start from: **Tapewise** tells a shopper which size to buy. React frontend, Python backend
(FastAPI + SQLite), real accounts, plans, a test checkout and an admin view. It calls **no third-party API**, so it costs
nothing to keep running. Tapewise, its brands and its size charts are fictional.

![Tapewise size result](docs/screenshot.png)

Live demo: https://sizing.demo.logicpacks.io/

Open as a pack: https://logicpacks.io/Tech-Realm/starter-saas

## What you get

- **Marketing home** with how it works, plans and sign-up.
- **Accounts**: sign up, log in, log out, password reset, change password, settings (name, cm/in, default fit), delete my account.
- **Measurement profiles** with "help me estimate": missing measurements are estimated from height, weight and build, and labelled as estimates.
- **Size checks**: pick a garment (T-shirt, shirt, jacket, jeans, dress), a brand chart and a fit (slim, regular, relaxed). You get the size, a runner-up, a confidence level, a fit note per body area, a figure with tight / good / loose bands and a size ladder.
- **History** (open, delete, re-run with another brand) and **compare** two brands side by side.
- **Plans**: Free (10 checks a month, 1 profile) and Pro (unlimited checks, 10 profiles, your own private charts, compare) with a test checkout, invoices and cancel.
- **Admin**: users, sign-ups and size checks per day, plan split, suspend and delete.
- **Demo mode** that is safe to leave public (24 hour reset, caps, no email, read-only admin).

## Run it (one command, no keys)

```bash
./dev.sh
```

Open http://localhost:5310 and create an account (any email works; nothing is sent). The first account is the admin.
Needs Python 3.12 and Node 20.19 or newer. The script makes a virtualenv in `backend/.venv`, installs both sides and starts
the API on port 8310 and the app on port 5310.

Public-demo mode:

```bash
DEMO_MODE=1 ./dev.sh
```

Password reset when you run it yourself: the reset link is printed in the terminal where the API runs (the template sends
no email). In demo mode the link is shown on the page instead.

## Test

```bash
npm test
```

Runs the backend tests (pytest, no network: the full journey from sign-up to delete-account, demo-mode rules and the
sizing engine on known cases) and a production build of the frontend with its Content-Security-Policy.

## How a size is chosen

All of it is in one file, [`backend/sizing.py`](backend/sizing.py): plain Python, no I/O, deterministic. Same input, same answer.

**1. The chart.** A chart lists, for every size, the body range it is cut for, per area, in centimetres:

```json
{"label": "M", "chest": [92, 98], "waist": [79, 85], "shoulder": [42.7, 44.3], "height": [168, 180]}
```

**2. Each area gets a number.** For one size and one area:

```
slack = middle of the range - your measurement      (cm; positive = room to spare)
z     = slack / tolerance - fit shift
```

| Area | Compared with | Tolerance |
|---|---|---|
| Chest, waist, hips | the girth range | 4 cm |
| Shoulders | the shoulder width range | 2.5 cm |
| Length | the height range | 8 cm |
| Leg length | the inseam range | 4 cm |

The fit shift is -0.5 for slim (you want less room), 0 for regular, +0.5 for relaxed. Length areas ignore it.

**3. z becomes a word and a colour.** Within 0.5: comfortable (good). Up to 1: snug or roomy. Beyond 1: tight or loose.
For length the words are short, slightly short, good, slightly long, long.

**4. z becomes a penalty.** `z * z` when the size is loose, `(1.5 * z)^2` when it is tight, because too small is worse than too big.

**5. The size score** is `100 - 25 * weighted mean penalty`, shown between 0 and 100. The weights say what matters for a garment:

| Garment | Weights |
|---|---|
| T-shirt | chest 0.45, shoulders 0.20, length 0.20, waist 0.15 |
| Shirt | chest 0.40, waist 0.20, shoulders 0.20, length 0.20 |
| Jacket | chest 0.40, shoulders 0.30, length 0.20, waist 0.10 |
| Jeans | waist 0.45, hips 0.35, leg length 0.20 |
| Dress | chest 0.35, waist 0.30, hips 0.25, length 0.10 |

The size with the lowest penalty wins; the next one is the runner-up. On a tie the larger size wins.

**6. Confidence** is `(0.35 * score/100 + 0.50 * min(lead/15, 1) + 0.15) * (0.55 + 0.45 * measured share)`, where lead is the gap
to the runner-up and measured share is the weight of the areas judged on real (not estimated) measurements. 0.75 and up is
high, 0.5 and up is medium, the rest is low. A poor best score or a body outside the chart caps it.

**7. The "about 8 cm ease" figure** is `slack + design ease`, where design ease is how much bigger than the body a garment of
that type is usually cut (a table in the same file). It is there to read nicely; it does not change the size.

**Help me estimate** uses simple rules of thumb (the ESTIMATE table): girth = height x (a + b x BMI), inseam and
shoulder width = height x a ratio, then a small nudge for build. They are rough guesses, always labelled "estimate", and
they lower the confidence. A tape measure beats them.

### Use your own charts

Edit [`backend/data/charts.json`](backend/data/charts.json): add a brand with an `id`, a `name` and one chart per garment. Every chart is checked on start
(`validate_chart`): 2 to 12 sizes, smallest first, a min and max for each area the garment uses. To add a garment type or
change what matters, edit the GARMENTS and AREAS tables in `sizing.py`; the unit tests in `backend/tests/test_sizing.py`
show the expected behaviour. Pro users can also add private charts in the app (Size charts, Add a chart).

## What is mocked, and where the seams are

| Part | In the template | To make it real |
|---|---|---|
| Payments | Built-in `mock` provider: an in-app test checkout that takes no card data and always succeeds | Add a provider class in [`backend/billing.py`](backend/billing.py) (three methods, documented at the top of the file) |
| Email | None is sent. Reset links go to the server log, or to the page in demo mode | Replace `send` in [`backend/mailer.py`](backend/mailer.py) |
| Try-on preview (beta) | Off by default. When turned on it draws a labelled placeholder picture; a real one needs a paid image model | Add a provider in [`backend/tryon.py`](backend/tryon.py) |
| Brands and charts | Five made-up brands with invented numbers | Edit `backend/data/charts.json` |

Sizing, accounts, plans, limits, history and admin are real and run on your own server.

## Demo mode

Start with the demo setting on (see `.env.example`) and the app is safe to leave public:

- a banner on every page and on sign-up: "Demo: data resets every 24 hours. Do not enter real personal data.", with the next reset time;
- all accounts and their data are wiped every 24 hours (checked on start and on requests, so it works on hosts that put the app to sleep);
- no email: the password-reset link is shown on the page;
- limits per visitor address: 5 new accounts a day, 10 log-in attempts per 10 minutes, 120 API calls a minute; at most 2,000 accounts; request bodies up to 64 KB;
- nothing one visitor types is shown to another; the admin page is read-only with masked emails.

Outside demo mode the log-in limit and all size and length caps still apply.

## Settings

Everything is optional and listed with comments in [`.env.example`](.env.example): demo mode, the data folder, the allowed
browser origins, proxy trust, the admin email, the public app address for reset links, the billing provider name, the
try-on preview switch, the API address for a split deploy, and the two local ports. There are no API keys.

## Deploy

- **One container**: `docker build -t tapewise . && docker run -p 8080:8080 -v tapewise-data:/data tapewise`. FastAPI serves the API and the built frontend on the port in PORT (default 8080). SQLite lives in `/data`.
- **Split**: build `frontend/` with the API address set at build time and host `frontend/dist` on any static host (it includes a `_headers` file with the security headers); run `backend/` with `python -m uvicorn main:app` and set the allowed origins to the frontend's address.
- Behind a proxy, turn on proxy trust so rate limits see the real visitor address.

The backend keeps no state in memory (sessions and rate limits are in SQLite), so it survives restarts and sleeping hosts.

## Start from this template

```bash
uvx logicpacks@latest remix github.com/Tech-Realm/starter-saas
```

`remix` is in logicpacks 1.0.22 and later. With an older logicpacks, do it by hand:

```bash
gh repo fork Tech-Realm/starter-saas --clone=false
gh repo clone <you>/starter-saas && cd starter-saas
uvx logicpacks@latest add github.com/Tech-Realm/starter-saas --clone
# add the credit line below to README.md, commit, push
```

Credit line for your copy:

```markdown
[![Edit this app](https://logicpacks.io/badge/edit.svg)](https://logicpacks.io/<you>/starter-saas/edit)

Remixed from [Tech-Realm/starter-saas](https://github.com/Tech-Realm/starter-saas) ([original on LogicPacks](https://logicpacks.io/Tech-Realm/starter-saas)). Make your own flavour: https://logicpacks.io/<you>/starter-saas/edit
```

## Make it yours

1. Rename the product: search for "Tapewise" in `frontend/` and `backend/main.py`.
2. Swap the core feature: `backend/sizing.py` is the only file that knows about sizes. Keep the accounts, plans, limits, billing seam, admin and demo mode; replace the engine, the `checks` routes in `backend/main.py` and the result components in `frontend/src/components/`.
3. Change plans and prices in PLANS in `backend/billing.py` (the limits there are the ones enforced).
4. Restyle with the Super Skill below.

## What is inside

```
dev.sh                      one command: venv, install, API + app
backend/main.py             FastAPI app: routes, middleware (CORS, headers, limits, demo reset)
backend/sizing.py           the sizing engine (pure, documented, unit tested)
backend/data/charts.json    sample brand charts (made up)
backend/billing.py          plans + billing provider interface, mock provider
backend/security.py         password hashing (scrypt), session tokens, rate limits, demo reset
backend/db.py               SQLite schema and migrations-on-start
backend/mailer.py           the email seam
backend/tryon.py            optional try-on preview (mock) and its seam
backend/tests/              pytest: full flow, demo mode, sizing
frontend/src/App.jsx        routes, session, app shell
frontend/src/pages/         one file per page
frontend/src/components/    Silhouette (fit picture), Ladder (size ladder), ResultView
frontend/src/styles.css     the whole design system
frontend/vite.config.js     build + the Content-Security-Policy plugin
Dockerfile                  one container for everything
.logicpacks/                repo pack: pack.yaml, rules.yaml, Super Skill
```

## Make it look great

The repo carries a Super Skill for agents: `.logicpacks/skills/make-it-look-great/SKILL.md`. Ask your agent to restyle or
extend the app and point it there. It holds the design rules (colour, type, composition, motion, mobile, speed) and a checklist.

## License

MIT. Fonts (Instrument Serif, Hanken Grotesk, DM Mono) are under the SIL Open Font License 1.1, see `frontend/src/fonts/LICENSE.txt`.
