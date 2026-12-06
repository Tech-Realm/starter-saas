---
name: make-it-look-great
description: Restyle or extend Tapewise (the virtual sizing SaaS starter) in its own visual language, pattern paper, ink and one cobalt accent, with Instrument Serif + Hanken Grotesk + DM Mono, the tape-tick motif, the fit picture and the size ladder; covers tokens, type, composition, motion, 390 px mobile, speed and a checklist.
---
# Make it look great (starter-saas, Tapewise)

Use this when you restyle, extend or add a screen. The look is a tailor's workroom: warm pattern paper, dark ink, dashed
"stitch" lines, ruler ticks, and one cobalt accent. It is calm and precise, never glossy. Follow the rules below exactly.

## Where the look lives

- Tokens, fonts and every component style: `frontend/src/styles.css` (one file; `:root` tokens at the top, small-screen rules near the end).
- Fonts: `frontend/src/fonts/` (three woff2 files, preloaded in `frontend/index.html`).
- The fit picture: `frontend/src/components/Silhouette.jsx` (`GARMENT_ART` holds each garment's outline and band positions).
- The size ladder: `frontend/src/components/Ladder.jsx`. The whole result: `frontend/src/components/ResultView.jsx`.
- Shared pieces (fields, states, brand mark): `frontend/src/ui.jsx`. App shell and navigation: `frontend/src/App.jsx`.
- Pages: `frontend/src/pages/` (Home, Auth, Dashboard, NewCheck, CheckPage, History, Profiles, Compare, Charts, Billing, Settings, Admin, TryOn).

Run it and look first: `./dev.sh`, open http://localhost:5310, create an account, add a profile, run a size check.
Check 1440 px wide and 390 px wide.

## Colour (use the tokens, never new hex values)

| token | value | use |
|---|---|---|
| `--paper` | `#f4efe4` | page background |
| `--card` | `#fffdf8` | cards, inputs, the garment in the fit picture |
| `--sunk` | `#ebe4d5` | wells, read-only inputs, empty meter track, offset shadows |
| `--ink` | `#1b2430` | text, outlines, the chosen size, selected states |
| `--ink-2` | `#505b6a` | secondary text and labels |
| `--line` | `#d8cfbd` | 1 px borders and dividers |
| `--accent` | `#2b46c8` | THE accent (cobalt): primary button, links, the "You" marker, step numbers |
| `--tight` / `--good` / `--loose` | `#b5432a` / `#2c7551` / `#8c6408` | fit meaning ONLY: bands, dots, fit tags |

- One primary (cobalt) button per view. Everything else is an ink outline or a quiet card button.
- Fit colours never decorate. Red, green and ochre appear only where they mean tight, good, loose; each has a `-soft` tint for tags. Destructive buttons use `--danger`.
- Meaning never rests on colour alone: tight bands are hatched, loose bands are dotted, and every band has a word next to it.
- No gradients, no glows, no blur, no drop shadows. Depth is a 1 px line, a dashed stitch line (`.card.stitched`, the dividers inside the result) or a hard 4-6 px offset block in `--sunk` (selected choice, featured plan).
- Text contrast stays AA: body text is `--ink` or `--ink-2` on paper or card; white text only on `--accent`, `--ink` and `--danger`.

## Type

- Headlines and the big size letter: **Instrument Serif** (`var(--display)`), weight 400 only, line-height about 1, slight negative tracking. The size on a result is huge (`.size-tag .big`, up to 7.5rem): it is the answer, let it be the biggest thing on the page.
- UI and body: **Hanken Grotesk** (`var(--sans)`), 16 px, line-height 1.55; 600-650 for labels and buttons.
- Numbers, measurements, eyebrows, tags: **DM Mono** (`var(--mono)`, class `.mono`). Eyebrows are 0.72rem uppercase with 0.12em tracking (`.eyebrow`).
- Every measurement and price is set in mono so columns of numbers line up. Units follow the number ("96 cm", "37.8 in").
- Fonts are self-hosted woff2 (OFL) with `font-display: swap`. Never add a font CDN link or a fourth font file.
- Paragraphs stay under about 60 characters wide.

## Composition: the result is the hero

- The product's best screen is the size result. Three columns inside one card, split by dashed stitch lines: the verdict (size, confidence, runner-up, reasons), the fit picture, the fit notes. The size ladder sits in its own card underneath. Below 1020 px the notes drop under; below 820 px everything stacks.
- The home page shows the real result components on sample data (`frontend/src/sample.js`), not an illustration. Keep it real: if you change the result, the home preview changes with it.
- The tape motif (`.tape`, `.ladder-ticks`, the ruler beside the figure, the brand mark) is the only ornament. Use it as a divider or a scale, at low opacity. Do not add icons packs, photos or illustrations.
- Cards: `--card` on `--paper`, 1 px `--line`, 6 px radius, 22 px padding. Corners stay crisp; nothing is pill-shaped except tags and meters.
- One column of content, max 1080 px in the app (720 px for forms), 1120 px on the home page. Sections on the home page are 72 px apart (48 px on phones).
- Every page has four states and they are designed: loading (`Loading`), empty (`Empty`, with one clear next action), error (`ErrorNote`, with "Try again" when it can help) and the real content.
- Destructive actions confirm inline (the button turns into "Delete / Keep"), never in a browser dialog.

## The fit picture and the ladder

- Silhouette: a flat tailor's-dummy figure in a paper tone, the garment drawn over it in `--card` with a 1.4 px ink outline, one band per body area clipped to the garment, a leader line to a two-line label (area in sans, fit word in mono). To add a garment, add an entry to `GARMENT_ART`: an outline path on the same 200 x 428 figure, seam details, and `[y0, y1, x0, x1]` for each band.
- Band strength: level 0 (good) solid green; level 1 (snug, roomy) lighter; level 2 (tight, loose) strong. Do not invent more levels.
- Ladder: sizes are laid out to scale along the garment's main measurement. The chosen size is filled ink, the runner-up is a cobalt tint, the "You" marker is cobalt. Sizes are buttons: tapping one shows how that size would fit.

## Motion explains, it does not decorate

- One entrance: `.rise` (10 px up and fade, 520 ms, `var(--ease)`), used once per view on the main card. Nothing loops except the loading spinner and skeleton pulse.
- Hover and selection: border or background colour, 160 ms, same easing. Buttons press 1 px.
- `prefers-reduced-motion: reduce` turns all of it off (the rule at the end of `styles.css`); keep that rule last.

## Mobile first (390 px)

- No horizontal scroll at 390 px (`document.documentElement.scrollWidth <= 390`). Wide tables scroll inside `.table-scroll`.
- Tap targets are at least 44 px tall (buttons, nav rows, segmented options, ladder sizes).
- Inputs are 16 px so iOS does not zoom. Measurement inputs use `inputMode="decimal"` and show the unit inside the field.
- Below 820 px the sidebar becomes a top bar plus a five-item bottom tab bar with the cobalt "new check" button in the middle; secondary pages live under "More".
- The fit picture keeps its drawn size (284 px wide) on phones so its labels stay readable; it stacks under the verdict instead of shrinking.

## Speed and safety

- The page ships React and nothing else: about 90 KB of JS and 6 KB of CSS gzipped, plus 70 KB of fonts. Keep new dependencies out; draw with SVG and CSS.
- The largest element on first paint is text. The two fonts used above the fold are preloaded.
- A strict Content-Security-Policy is generated at build time (`frontend/vite.config.js`): no inline scripts, no inline style attributes in markup, no third-party hosts. Put styles in `styles.css` and use classes. React `style` props are fine only for values that are computed (a width in percent, a position).
- All URLs are relative and routes are hash routes, so the build works from a sub-path.

## Checklist before you finish

- [ ] Only the tokens are used; one cobalt primary button per view; fit colours only where they mean fit.
- [ ] Headlines in Instrument Serif 400, UI in Hanken Grotesk, every number and unit in DM Mono; no new font files or font links.
- [ ] No gradients, glows, blur or soft shadows; depth is a line, a stitch line or a hard offset block.
- [ ] Tight is hatched, loose is dotted, and each band has its word: the picture reads in greyscale.
- [ ] Loading, empty, error and content states exist for any new page.
- [ ] 390 px wide: no horizontal scroll, tap targets at least 44 px, the primary action is reachable with one thumb.
- [ ] Keyboard: every control is reachable, focus is visible (2 px cobalt outline), inputs have labels.
- [ ] `prefers-reduced-motion: reduce` shows a still page.
- [ ] Units switch between cm and inches everywhere a measurement is shown (use the helpers in `frontend/src/units.js`).
- [ ] No inline scripts or style attributes in markup; the build still writes the CSP into `dist/index.html` and `dist/_headers`.
- [ ] `npm test` passes.

## Verify

```bash
npm test        # backend tests + production build with CSP
./dev.sh        # then check 1440 px and 390 px by eye
```
