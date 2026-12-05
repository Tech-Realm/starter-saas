---
name: make-it-look-great
description: Restyle or extend the Starter SaaS app (landing hero, pricing table, dashboard, AI box, mode badges, mock checkout) in the NovaMotion dark visual language: tokens, Fraunces + Geist type, calm motion, 390 px mobile, LCP under 1.5 s, with a checklist.
---
# Make it look great (starter-saas)

Use this when you restyle, extend or add a screen to this app. Follow the rules below exactly; they keep every screen in one
visual language (dark, calm, one warm accent, serif headlines) and keep the page fast on a phone.

## Where the look lives

- Tokens and fonts: `web/src/nova.css` (`:root` at line 25, `@font-face` at lines 3-23). Fonts: `web/public/fonts/`.
- Layout: `web/src/app.css` (pricing from line 27, dashboard from line 47, mobile rules at the end).
- Landing hero + dot field: `web/src/Hero.jsx:5` (`Hero`) and `web/src/dotfield.js:11` (`mountDotField`).
- Pricing table: `web/src/Pricing.jsx:2` (`TIERS`, the copy and numbers) and `web/src/Pricing.jsx:8` (`Pricing`).
- Dashboard (AI box, plan card, services card, history): `web/src/Dashboard.jsx:5` (`Dashboard`).
- Mode badges: `web/src/ModeBadges.jsx:5` (`ModeBadges`); colours `.badge.mock` / `.badge.live` in `nova.css`.
- Mock checkout page (server-rendered, inline CSS with the same tokens): `server/mock-checkout.js`.

Run it first and look at it: `./dev.sh` (no keys needed), then open http://localhost:5173 (landing), `#/signin` (demo@example.com / demo1234) and `#/app`. Check 1440 px wide and 390 px wide.

## Colour (use the tokens, never new hex values)

| token | value | use |
|---|---|---|
| `--bg` | `#121212` | page background |
| `--panel` | `#1b1b1b` | cards, panels, inputs on hover |
| `--line` | `#2c2c2c` | 1 px borders and dividers |
| `--ink` | `#ececea` | body text and headlines |
| `--muted` | `#a3a3a1` | secondary text, labels |
| `--accent` | `#efb548` | ONE warm accent: the primary button, the one number or word that matters, focus rings |

- One accent per view. If two things are amber, one of them is wrong.
- No gradients on text, no glows, no drop shadows heavier than a 1 px line. Depth comes from `--panel` on `--bg`.
- Status colours are allowed only inside small badges (mock = amber, live = green).

## Type

- Headlines: **Fraunces** (`var(--display)`), weight 400-600, letter-spacing -0.02em, line-height 1.05. Big: `clamp(2.6rem, 7vw, 5.2rem)` for h1.
- UI and body: **Geist** (`var(--sans)`), 15-17 px, line-height 1.55. Labels, numbers, code, eyebrows: **Geist Mono** (`var(--mono)`), 11-13 px, uppercase with 0.12em tracking for eyebrows.
- Fonts are self-hosted woff2 from the OFL `@fontsource-variable` packages in `web/public/fonts/`, with `font-display: swap`. Never add a Google Fonts link or a second font family.
- Line length 45-75 characters for paragraphs (`max-width: 60ch`).

## Composition: one asset carries the page, the UI is the hero

- Each view has ONE thing that carries it: on the landing it is the dot field behind one serif headline with the product preview card under it; on the dashboard it is the AI box itself (the UI is the hero). Everything else is quiet text on dark.
- No stock photos, no illustration packs, no icon soup. If you need an image, use a real capture of the app.
- Generous space: sections at least 96 px apart on desktop, 64 px on mobile. Align to one 1120 px column.

## Motion explains, it does not decorate

- Entrances: elements rise 14 px and fade in once, `0.8s cubic-bezier(0.22, 1, 0.36, 1)`, staggered 80 ms (`.rise .d1 .d2 ...`). Nothing loops except the hero field.
- Background field (if this view has one): canvas 2D dot matrix with slow wave lines, capped at 30 fps, devicePixelRatio capped at 1.5, paused when off-screen (IntersectionObserver) and in hidden tabs (visibilitychange), one still frame under `prefers-reduced-motion`. Quieter dots behind the headline so it always reads. No video backgrounds, no Lottie, no WebGL for decoration.
- Hover: border colour or 1 px lift only, 200 ms with the same easing.
- Every animation must respect `prefers-reduced-motion: reduce`.

## Mobile first (390 px)

- Design at 390 px first, then widen. No horizontal scroll at 390 px (`document.documentElement.scrollWidth <= 390`).
- Tap targets at least 44 px tall. Inputs at least 16 px font so iOS does not zoom.
- Stack columns below 720 px; keep the primary action visible without scrolling.

## Speed (LCP under 1.5 s on mobile)

- The LCP element is the headline text, not an image. Preload the Fraunces woff2 used by the h1.
- No render-blocking third-party scripts, no analytics in the template, no web fonts from CDNs.
- Images: WebP or AVIF, explicit width and height, `loading="lazy"` below the fold.
- Keep JS for the first view small (the whole app is about 75 KB gzipped; React is the only runtime library, keep it that way).

## This template

**Landing.** The hero is the dot field plus one serif headline with one amber word, a one-paragraph lede, two buttons
(primary "Start free", secondary "See pricing") and a real product preview card underneath (prompt + three numbered output
lines). Keep the preview real: it shows what the AI box actually returns. No logos wall, no testimonials you cannot back.

**Pricing table.** At most 3 tiers in one row (stacked below 720 px). Exactly one tier is highlighted: amber 1 px border, an
amber "Most popular" pill and the only amber button on the page section. Price in Fraunces (`.price .num`, 52 px), `/ month`
in Geist Mono, features as a short list in Geist with the number or quantity in Geist Mono (`<span class="mono">5</span>
workspaces`). Same number of feature rows on every tier so the cards align. Tier copy and prices live in `TIERS`; the server
limits live in `server/config.js` `PLANS` (change both together: `generations` there is what is enforced).

**Dashboard cards.** Two columns on desktop (AI box 1.6fr, side 1fr), one column on mobile. Cards are `--panel` on `--bg` with
a 1 px `--line` border and 14 px radius, an eyebrow label in Geist Mono, one Fraunces heading. The plan card shows the plan
name in Fraunces, a thin amber usage meter and `used / limit` in Geist Mono; "Upgrade to Pro" is the only primary button
outside the AI box.

**Mode badges.** Every external service shows its mode: `mock` and `LogicPacks mock` in amber, `live` in green. Badges stay
small (11 px mono, uppercase). Never hide them in a template: people need to see which calls are real.

**Upgrade flow.** Free limit reached -> error text says why and the plans appear inline (no modal) -> Choose Pro -> checkout
(mock page or Stripe) -> back to `/#/app` with `session_id`, the plan card updates. The plan changes only from the verified
webhook or `/api/billing/confirm`, never from the client.

**AI box states.** Empty: a dashed placeholder that says what will appear. Loading: three shimmer bars (static under reduced
motion) and the button reads "Writing…" and is disabled. Result: numbered lines (`01 02 03` in Geist Mono). Error: one line of
plain text in the error colour, plus the plans when the limit was hit.

## Checklist before you finish

- [ ] Only the six colour tokens are used; one amber accent per view.
- [ ] Headlines in Fraunces, UI in Geist, numbers and labels in Geist Mono; no new font files or font links.
- [ ] Entrance rises use `cubic-bezier(0.22, 1, 0.36, 1)` and run once; nothing else loops.
- [ ] `prefers-reduced-motion: reduce` shows a still page.
- [ ] 390 px wide: no horizontal scroll, tap targets >= 44 px, primary action above the fold.
- [ ] Lighthouse mobile: LCP < 1.5 s, CLS < 0.05.
- [ ] Pricing: <= 3 tiers, exactly one highlighted, prices in Fraunces, numbers in Geist Mono, equal feature rows.
- [ ] Prices in `TIERS` match `PLANS` in `server/config.js` (amounts in cents there).
- [ ] Every service shows a mode badge; the AI box has empty, loading, result and error states.
- [ ] Upgrade still works end to end on mocks (`npm test`).
- [ ] No key values anywhere (code, docs, screenshots). Keys are names in `.env.example` only.

## Verify

```bash
npm test        # full flow on mocks
npm run build   # production build
./dev.sh        # then check 1440 px and 390 px by eye
```
