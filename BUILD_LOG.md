# BUILD LOG — Survival Check (Long Tail Track C: Consumer Apps)

## 2026-12-09 — One page width (920px) + survivor-star corner fix

Ren screenshotted the live homepage: the 🆕 New rows were perfect,
but the page didn't line up — the top sections sat in the 620px
column while Explore broke out to 1060px ("atas dan bawah gak pas").
His call: widen the top, narrow the bottom, one width throughout.

- **Single shared width: 920px** for `.hero`, `main` and `footer`
  (was 620px), and the Explore-only breakout rule is **deleted** —
  Explore is a normal section again. 920px is the middle ground:
  content box 884px, so two-column survivor cards and market rows
  get ~437px each (names still fit — the New tab's ≤20-char names
  stay un-ellipsized), while the result card, gauge (still a fixed
  centred 230px) and text lines don't stretch to the old 1060px.
  Mobile (<640px) is untouched. The watchlist empty-state box now
  spans the full grid width too, instead of one column.
- **Survivor-card star overlap — root cause found.** The star was
  the last in-flow flex item; the name block had no `min-width: 0`,
  so a long name's min-content width overflowed the card and shoved
  the star ~13px past the card's right edge — onto the *next* card's
  rank (exactly the cards beside the longest names in Ren's shot).
  Fix, belt and braces: the name block (`.tmain`) now has
  `flex: 1; min-width: 0` so nothing can overflow, **and** the star
  leaves the flow — pinned absolute to the card's **top-right
  corner**, with a 24px right margin on the pill reserving its strip
  so the pill's box never runs underneath it. Click handling and
  watchlist sync unchanged.
- **Verification:** `scripts/verify.py` grew 5 checks — hero/main/
  footer share one outer box; search box, result, watchlist,
  survivors, Explore and "how" share one left edge + width (≤1.5px
  tolerance, measured at 1280px); survivor stars never intersect
  the rank, stay inside their card, clear the pill, and sit in the
  top-right corner. The old "breaks out of the 620px column" check
  became "spans the full shared column". **132/132 default, 140/140
  dark, 140/140 light — zero JS errors.** New full-page screenshot:
  `shots/home-fullpage-desktop.png` (visually inspected — every
  section edge-aligned, stars in corners, "Not in Employment,
  Education, or Training" down to three comfortable lines).

## 2026-12-09 — Market-row layout fix: readable names, amber age under the name

Ren screenshotted the 🆕 New tab on desktop: token names were cut to
1–2 characters ("V…", "P…"). Two causes stacked: the age label sat in
the row's right block as the big figure, and — the deeper one — the
market list renders two-column inside the app's shared 620px column,
so each row was only ~288px wide and the name's flex column got ~89px.

- **Row restructure (shared market-row markup, all four tabs).** The
  main block is now explicitly two lines: line 1 = token **name**
  (flexible width, ellipsis only for genuinely long names) + symbol
  pinned beside it; line 2 = the tab's secondary info — the price on
  Top 100 / Gainers / Losers (their symbol moved up to line 1), and
  on the New tab the **🆕 NEW badge + age label in amber/yellow**
  ("3d on market", Ren's exact ask) directly under the name. The New
  tab's right block shrinks to just the score; scores stay
  right-aligned and the star stays at the right edge (stop-propagation
  + watchlist sync untouched).
- **Desktop breakout.** Inside `@media (min-width: 640px)` the
  markets section now widens toward 1060px (centered on the column),
  so two-column rows are ~526px and names get ~327px — page 1 of the
  New tab now renders **20/20 names in full**, including the 29-char
  "Central African Republic Meme". Mobile (single column) unchanged.
  New theme variable `--amber` (#d97706 light / #fbbf24 dark) drives
  the age label; the badge keeps its violet.
- **Verification:** `scripts/verify.py` grew 8 checks — New-row line
  geometry (symbol on the name's line, age strictly below it, badge
  beside the age), the age label's computed color equals the theme's
  amber, no ellipsizing for names ≤20 chars on desktop (≤12 on
  mobile), ≥15/20 page-1 names fully visible (actual: 20/20), and the
  desktop list width breaking out >700px; `row_age` now reads the
  relocated `.age-label`. **127/127 default, 135/135 dark, 135/135
  light — zero JS errors.** New screenshot:
  `shots/new-tab-desktop.png` (visually inspected — full names, amber
  ages, dark theme matching Ren's screenshot).

## 2026-12-09 — ⭐ Watchlist + 🆕 New Listings tab (Ren's picks)

Two more of Ren's requests in one cycle:

- **⭐ My Watchlist — favorite tokens you can monitor.** Ren picked
  this from the idea list ("Watchlist token favorit yang bisa
  dipantau"). A ☆/⭐ toggle sits on the result card (round button in
  the token head) and as a small star on every top-10 card and market
  row — starring a row favorites it *without* opening its check (the
  star's own handler stops propagation). One shared store keeps every
  surface in sync. Favorites persist in `localStorage`
  (`sc-watchlist`: CoinGecko id, symbol, name, score + verdict band
  at add time, timestamp — plus the logo URL so stale rows still
  render); no account, nothing leaves the device. The **⭐ My
  Watchlist** section sits between the result card and the Top
  survivors: each row shows the token's *current* score + verdict
  chip (recomputed from the live index like everywhere else), current
  price + 24h change, and the monitoring delta — **↑ +N since added**
  (green) / **↓ −N since added** (red) / **— unchanged**. Rows tap
  through to the full check, chart included. Edge cases: a favorited
  token that drops out of refreshed data keeps its row with the last
  known score and a "not in current data" note (and can still be
  unstarred); the list caps at **50** with a toast explaining why a
  51st star was refused; an empty list shows a friendly "No favorites
  yet — tap ☆ on any token…" one-liner (the section stays visible so
  the feature is discoverable).
- **🆕 New Listings tab** in Explore, next to Top 100 (Ren: "di
  barisan top 100"). Content: tokens with **≤30 days on the market**,
  youngest first — **66 of the 221** tracked tokens in the current
  snapshot qualify, so the tab paginates to 4 pages on the shared
  pager. Each row carries a 🆕 NEW badge and an age label ("3d on
  market"; under a day reads "today"), plus the usual score and a
  working star. If fewer than 10 tokens ever qualify, the tab falls
  back to the 20 youngest so it never sits near-empty. **Honesty
  note:** CoinGecko's markets data carries no launch date, so "age"
  is days since the token's all-time-low date (`atl_date`) — the
  exact same field and computation the Survival Score's track-record
  component already uses (`_score.ageDays` in scoring.js) — and the
  tab's sub-label says so in plain words. No fetcher change was
  needed: the snapshot already stores `atl_date` for every token.
- **Verification:** `scripts/verify.py` grew 39 checks. Watchlist:
  empty state, star from the result card (entry persisted with the
  add-time score/verdict/timestamp), row showing current score +
  "— unchanged", star sync across card/top-10/market rows, starring
  a market row without opening its check, persistence across reload,
  unstar from a row, delta math against seeded fixtures (stored 0 →
  "↑ +78 since added" green; stored 100 → "↓ −23 since added" red),
  row tap opening the check with its chart, the stale-token row
  (last known score + note, no bogus check on tap, still
  unstarrable), the 50-cap refusal + toast, and a 390px mobile pass.
  New tab: 4 tabs present, first page of 20 with pager, honest
  sub-label, 🆕 badge, youngest-first order verified across **all
  66 rows / 4 pages**, last-page Next disabled, star + row tap from
  the New tab, mobile render without overflow. **119/119 default,
  127/127 dark, 127/127 light — zero JS errors.** New screenshots:
  `shots/watchlist-desktop.png`, `shots/watchlist-mobile.png`
  (visually inspected).

## 2026-12-09 — Price chart (canvas candles) + market-list pagination (Ren's asks)

Two of Ren's requests in one cycle:

- **📈 Price chart on every result card.** Ren: when someone picks a
  token (e.g. MOODENG) they should also see its chart, so they can
  judge the price action themselves before deciding anything. Placed
  between the verdict blurb and the "Why?" section — score first, then
  the price action behind it, then the explanation. Hand-rolled
  **canvas candlesticks** (zero dependencies kept: no libraries, no
  third-party iframe embeds): green/red candles with wicks, subtle
  gridlines, range high/low labels, and a dashed guide + filled tag
  for the last price. Prices reuse `fmtPrice`, so sub-cent memecoins
  keep their decimals. Colors are read from the theme CSS variables at
  draw time (and the chart redraws on theme flip + window resize);
  DPR-aware, responsive down to 390px.
- **Data:** CoinGecko's keyless OHLC endpoint, fetched on demand in
  the browser when a result renders —
  `/coins/{id}/ohlc?vs_currency=usd&days=N` — with **24H / 7D / 30D**
  pill toggles (the API serves 30-minute candles for 1d, 4-hour for
  7d and 30d). Successful responses are cached per token+range in
  memory, so re-toggling never refetches. Any failure (429 included)
  degrades to a quiet "📉 Chart unavailable right now" inside the
  chart box; the rest of the card never breaks. Because the chart
  loads from `showResult`, it appears for search results, top-10 taps,
  market-row taps, and live-searched tokens alike. The footer's
  not-financial-advice disclaimer is unchanged.
- **Pagination for the long ranked list.** The homepage's long list
  (Explore the market → Top 100, 100 rows) now renders **20 tokens per
  page** with pill **← Back / Next →** buttons and a **"Page 1 of 5"**
  indicator; Back is disabled on page 1, Next on the last page, and
  ranks stay global (page 2 starts at 21). Page changes scroll back to
  the list top; switching tabs resets to page 1; the page is kept in
  state, so the list is still where you left it after opening a check.
  The 15-row Gainers/Losers tabs fit one page and the pager hides
  itself there. (The "Today's strongest survivors" strip above it is a
  curated top-10 by design and is unchanged.)
- **Verification:** `scripts/verify.py` — the sandbox's headless
  Chrome cannot egress to api.coingecko.com, so OHLC requests are
  intercepted at the network layer and answered with deterministic
  fixture candles mirroring the real granularity (**48** candles for
  24H, **42** for 7D, **180** for 30D); the failure path is exercised
  by aborting the request. New checks assert: chart section + canvas
  present, exact drawn-candle counts per range (via a `data-candles`
  hook) plus painted green/red pixel counts, the toggle requesting
  `days=7`, a cache hit when returning to 24H (no second request),
  the unavailable message with the card intact on failure, chart
  rendering for top-10 taps and on mobile; and for pagination: 20
  rows initially, indicator text, disabled states, page 2 carrying
  different tokens with ranks continuing at 21, Back returning, last
  page = "Page 5 of 5" with Next disabled, pager hidden on Gainers,
  and no 390px overflow with chart or pager rendered. **80/80 default,
  88/88 dark, 88/88 light — zero JS errors.** New screenshot:
  `shots/result-chart-desktop.png` (visually inspected: candles,
  labels, last-price tag, and the pager all render as designed).

## 2026-12-08 — FIX (regression): Share on desktop goes straight to X again

- **Problem:** Ren's own test on Windows desktop Chrome — tapping Share
  opened the Windows OS share sheet (My Phone, OneNote, WhatsApp,
  Telegram… — no X), because desktop Chrome reports
  `navigator.canShare({ files }) === true`. Before the image-carrying
  change, Share went straight to the X compose tab, which is what Ren
  wants on desktop. The Web Share path only helps on mobile, where the
  X app is a share target.
- **Fix:** the Web Share branch is now device-gated by a new
  `isMobileShareTarget()` — mobile = `matchMedia('(pointer: coarse)')`
  matches OR a mobile user-agent string. `canShare({files})` remains a
  secondary condition for the mobile branch only. Desktop ALWAYS takes
  the fallback: X intent tab + auto-downloaded card PNG + the
  "🖼️ Card image saved — tap the 🖼 icon to attach it" hint. Save
  button, inline preview, share text, both themes untouched.
- **Verification:** `scripts/verify.py` shareflow checks now simulate
  the device: mobile page (iPhone UA + coarse-pointer stub) with
  canShare true → Web Share receives the PNG, intent never opens;
  desktop page (coarse-pointer stubbed false) with canShare TRUE and a
  recording `navigator.share` stub → fallback fires (intent opened,
  PNG downloaded, hint shown) and `navigator.share` is never called.
  **58/58 default, 66/66 dark, 66/66 light**, zero JS errors.

## 2026-12-08 — FIX: Share to X now carries the card image (Ren's report)

- **Problem:** Ren tested Share on X — the composer opened with the
  text but NO image. Platform fact: X web intent URLs cannot attach
  media, so the old intent-only flow could never include the card.
- **Primary path (mobile — the main audience):** the Share click now
  builds the card PNG as a `File` and calls
  `navigator.share({ files, text })` when `navigator.canShare({ files })`
  is true (probed once with a throwaway 1-byte file), so the OS share
  sheet hands image + verdict text to the X app together.
- **Fallback (most desktop browsers):** the click opens the X intent
  in a new tab AND auto-downloads the PNG AND unhides an inline hint
  under the share buttons — "🖼️ Card image saved — in the X tab that
  just opened, tap the 🖼 icon to attach it." Nobody is left without
  the image. The intent `window.open` runs synchronously out of the
  click (before any await) so popup blockers don't eat it; a
  share-sheet AbortError is treated as "user cancelled", not a
  fallback trigger. The anchor keeps its intent href for no-JS use.
- **Untouched:** share text, `drawShareCard`, the Save-image button,
  and the inline preview (save/preview/share now share the
  `cardBlob` / `downloadBlob` / `cardFilename` helpers).
- **Verification:** `scripts/verify.py` gained 7 `shareflow:` checks,
  run on stubbed pages (headless desktop Chrome has no real share
  sheet): Web Share branch receives exactly one PNG `File`
  (`survival-check-zerebro-78.png`, image/png) + the verdict text and
  does NOT open the intent; fallback branch opens the intent,
  auto-downloads the same PNG, shows the hint, and never calls
  `navigator.share`. **58/58 default, 66/66 dark, 66/66 light**,
  zero JS errors, 390px mobile overflow checks all pass.

## 2026-12-08 — FEATURES: Market lists (Top 100 / Gainers / Losers) + CA row + share-card preview (Ren's instructions)

- **Market lists:** a tabbed "📊 Explore the market" section under the
  top survivors — **Top 100** (by market cap), **🚀 Gainers** and
  **📉 Losers** (biggest 24h moves, top 15 each). All three derive
  from the tracked index (221 unique Solana tokens across the
  snapshot's three CoinGecko categories) — NOT the whole market, and
  the per-tab sub-labels say exactly that ("…among the 221 Solana
  tokens we track" / "…among tracked Solana tokens"). Rows show rank,
  logo, name, symbol · price, and the Survival Score; mover rows show
  the 24h % in theme-aware green/red (`--up`/`--down` variables) with
  an explicit "24h" label. Tapping any row opens that token's check,
  same as a top-survivor card. Lists re-render on every ingest, so the
  live pump.fun refresh updates them too.
- **Overflow bug found + fixed:** the first verify run failed the
  390px checks — one long-named Top 100 row stretched the whole CSS
  grid column to 628px. Fixed structurally: `minmax(0, 1fr)` grid
  columns, `min-width: 0` rows, `overflow: hidden` name column with
  ellipsis. All overflow checks pass again in both themes.
- **Contract address (CA):** every result card with a verified mint
  shows a CA row — truncated address (first 6 … last 4), a **📋 Copy
  CA** button (clipboard API + execCommand fallback, "✅ Copied"
  confirmation + toast), and a **Buy on Jupiter ↗** outbound link
  (`https://jup.ag/swap/SOL-<mint>`, SOL → token prefilled, opens
  externally). **No wallet connect, no in-app buying** — deliberate:
  a safety-check tool doesn't ask for your wallet. Mint sourcing is
  verified-only: `fetch-snapshot.mjs` now captures CoinGecko
  `platforms.solana` (base58-validated, 32–44 chars) during
  enrichment, and a new `scripts/fetch-mints.mjs` backfilled the
  current snapshot WITHOUT touching market data — **220/221 tokens
  have a mint, 0 request failures**; the one null is native SOL
  itself, which has no mint, and its CA row correctly stays hidden.
  Live-searched tokens outside the snapshot get their mint from the
  DexScreener pair's baseToken address via the existing fallback.
  ZEREBRO `8x5Vqb…o2Wn`, MOODENG `ED5nyy…HzPJBY` verified in-app.
- **Share-card preview:** the result view now renders the share card
  inline under the share buttons (same `drawShareCard` canvas the
  save button downloads — what you see is what you share), framed
  with theme variables while the card art keeps its fixed branded
  light style. It regenerates on every new check; tapping the
  preview saves the image (same action as the Save button). Also
  hardened `loadImage` with a 4s timeout so a hung logo request can
  never stall the card or the preview.
- **Copy on market rows: deliberately NOT added.** The rows are
  single tap targets that open the check; a nested copy button
  inside a <button> row is invalid HTML and a mis-tap magnet on
  mobile. Copy lives on the result view, one tap away via the row.
- **Verification:** `scripts/verify.py` extended (row counts, tab
  switching, honest sub-labels, row-tap → check, CA truncation /
  Jupiter href / Copied state / hidden-when-null, preview render +
  width fit, mobile overflow in every state) — **51/51 default,
  59/59 dark, 59/59 light**, zero JS errors. Screenshots:
  `shots/markets-desktop.png`, `shots/markets-mobile.png`,
  `shots/result-preview-desktop.png`, `shots/result-preview-mobile.png`.

## 2026-12-08 — FEATURE: Light + Dark mode (Ren's instruction)
## 2026-12-08 — FEATURE: Light + Dark mode (Ren's instruction)

- **What:** a 🌙/☀️ theme toggle (fixed top-right, 46px touch target)
  switches the whole UI between the original warm light theme and a new
  deliberately designed dark theme (deep navy `#0d1220` surfaces, lifted
  card `#1a2138`, softened text, lightened violet/link accents, cool
  violet/blue background glows, inverted white "Share on X" pill). All
  component colors in styles.css now come from CSS variables — the dark
  palette is a `:root[data-theme="dark"]` override block, not an invert
  filter. The initial theme is set pre-paint by an inline script in
  index.html: saved choice (`localStorage` key `sc-theme`) wins, first
  visit follows `prefers-color-scheme`; OS changes are followed live
  until the user picks a theme explicitly. No color transitions on
  surfaces — a flip is instant (a fade left text washed out against
  still-fading backgrounds, caught in screenshots).
- **Share-card PNG:** unchanged — it keeps its one fixed branded light
  pastel style in both themes (it's a shareable brand asset, and its
  canvas colors were already hard-coded light).
- **Verification:** `scripts/verify.py` gained a `VERIFY_THEME=light|dark`
  mode (presets `sc-theme`, asserts the applied theme, palette body
  background, toggle visibility/flip/persistence-across-reload, mobile
  parity, and saves `shots/theme-{light,dark}-*.png`). Results:
  **37/37 in dark, 37/37 in light** (29 original checks + 8 theme
  checks each), **29/29** in the default unmodified invocation, plus a
  separate OS-default probe (dark/light/no-preference → correct theme,
  nothing saved) 3/3. Zero JS errors; no mobile overflow in either
  theme; dark screenshots eyeballed for contrast (gauge, verdict card,
  Why?, Social Pulse, top-10, buttons all readable).

## 2026-12-08 — TWEAK: Share line 1 is cashtag-only + Socials line tags the project (Ren's instruction)

- **What:** two share-text-only changes (app.js):
  (1) Line 1 drops the token name and parentheses — it is now ONLY the
  $ cashtag ("✅ I checked $MOODENG on Survival Check:") so the name
  no longer doubles with the cashtag (Ren: "langsung cashtag biar
  gak dobel"). (2) When the token has an official X handle from the
  Social Pulse enrichment, `socialShareLine()` appends it to the
  Socials line ("Socials: 🟡 Quiet · @MooDengSOL") so the project gets
  tagged in the post. No handle → the post is unchanged. Everything
  else (score line, blurb, check-your-token line) stays.
- **Length check (real snapshot data, new format):** MOODENG posts at
  **268 characters** — inside the 280 non-premium limit. The previous
  worst case, the 52-char-name "Invesco Short Duration US Government
  Securities Fund" ($USTB, ~306 chars under the old format), now posts
  at **268 characters** too. Worst case across ALL tokens in the
  current snapshot under the new format is **276 characters**
  ($ALLINDOGE) — every token now fits 280.
- **Verification:** `scripts/verify.py` gained assertions (line 1 is
  the encoded cashtag-only opener with no name/parens, Socials line
  carries the encoded @handle; mobile MOODENG flow asserts $MOODENG +
  @MooDengSOL) — **29/29 checks passed**, zero JS errors.

## 2026-12-07 — TWEAK: Share text opens with ✅ + symbol gets a $ cashtag (Ren's instruction)

- **What:** two share-text-only changes in `shareText()` (app.js):
  the leading emoji is now ✅ (was 🛟) — posts open "✅ I checked …" —
  and the token symbol carries a **$ cashtag** ("✅ I checked Moo Deng
  ($MOODENG) on Survival Check:") so X surfaces the token's chart.
  Share text only: the 🛟 branding on the site itself (favicon, header
  brand mark) is unchanged, and the PNG card's footer line — a separate
  hard-coded canvas string ("🛟 Survival Check · Data: CoinGecko · …"),
  not part of `shareText()` — is also left as-is.
- **Verification:** `scripts/verify.py` gained assertions (share href
  must start with the encoded ✅, contain no encoded 🛟, and carry the
  encoded $ cashtag) — **26/26 checks passed**, zero JS errors.

## 2026-12-07 — FIX: Share text trimmed to fit non-premium X (Ren's instruction)

- **What:** the footer line "(Data: CoinGecko · Scores are signals, not
  financial advice)" is removed from the **share text only**
  (`shareText()` in app.js) — non-premium X accounts cap posts at 280
  characters and the footer pushed typical posts over. The on-page
  footer disclaimer in index.html and the line drawn on the PNG card
  are unchanged.
- **Length check (real snapshot data):** ZEREBRO with its Socials line
  now posts at **264 characters** (JS length; ≈255 by X's weighted
  count with the URL counted as 23) — inside 280. Honest edge case: an
  extreme long-name token in the current snapshot ("Invesco Short
  Duration US Government Securities Fund", 51-char name) still reaches
  ~306 characters with a Socials line; no further trimming done
  without Ren's call.
- **Verification:** `scripts/verify.py` gained a negative assertion
  (share href must not contain the footer line) — **24/24 checks
  passed**, zero JS errors.

## 2026-12-07 — CHANGE: Share goes straight to X (Ren's instruction)

- **What:** "share my check diarahkan ke X aja" — the primary share
  action is now a **Share on X** link to
  `https://x.com/intent/post?text=…` with the verdict post pre-written
  (token, Survival Score, verdict, Socials line, app URL — the same
  share text as before, unchanged). The Web Share API path and the
  copy-paste summary textarea are removed.
- The PNG verdict card is unchanged but is now a clearly secondary
  **Save card image** button (X intents can't attach images), with the
  hint "Tip: attach the saved card image to your post for more reach."
- The X href is set at render time and refreshed if the DexScreener
  social fallback lands late, so the Socials line stays accurate.
  PROMO_KIT.md's attach-a-screenshot note and README updated to the
  new flow.
- **Verification:** `scripts/verify.py` updated — **23/23 checks
  passed**: the X intent href carries the encoded token / verdict /
  score / app URL / Socials line, the old summary box is gone, the
  save button still downloads the PNG (survival-check-zerebro-78.png),
  mobile 390px shows the X link with no overflow, zero JS errors.

## 2026-12-07 — FEATURE: Social Pulse panel (approved by Ren tonight)

- **What:** a "Social Pulse" companion panel inside every result card —
  is anyone still home at this project? Signals: official X handle (+
  follower count when reported), Telegram, website Live 🟢/Dead 🔴
  (server-side probe at fetch time; a 401/403 bot wall counts as live),
  and a follower trend once history spans ≥24h. Verdict chip
  🟢 Alive / 🟡 Quiet / 🔴 Ghost town with a plain-language one-liner;
  tokens with no social data get a neutral "No social data found" note.
  The share summary gains a "Socials: …" line. **The 0–100 Survival
  Score methodology is untouched** (shared with Tracks A/B).
- **Fetcher:** `scripts/fetch-snapshot.mjs` now enriches every snapshot
  token via CoinGecko `/coins/{id}` (links + community_data), probes
  websites with an 8-wide pool + one retry pass for failures ("dead" =
  failed twice — sandbox egress flakiness produced false deads on a
  single pass, e.g. pump.fun), and maintains
  `data/social-history.json` (last 30 follower points per token) with
  the trend summary embedded into the snapshot.
- **Coverage (fresh snapshot 2026-12-07T15:56Z):** 221/221 tokens
  enriched · 201 with an X handle · 218 with any social data · websites
  197 live / 16 dead / 8 none listed. Verdict spread across the index:
  182 Alive, 19 Quiet, 17 Ghost town, 3 no-data. Samples: ZEREBRO
  @0xzerebro + Telegram @zerebro0x, site parked (402) → 🟡 Quiet;
  MOODENG @MooDengSOL, no website → 🟡 Quiet; ARC @arcdotfun, site live
  → 🟢 Alive.
- ⚠️ **Upstream limitation (verified live):** CoinGecko returns
  `community_data: null` on BOTH Pro and public `/coins/{id}` — even
  for bitcoin. Follower counts are deprecated upstream, so
  `xFollowers` is null everywhere right now: follower thresholds and
  trends stay dormant (history file seeded empty), verdicts rest on
  handle + website presence, and the trend row honestly reads "Trend
  tracking just started". The plumbing records counts automatically if
  the API ever restores the field. No paid X API was used.
- **Fallback:** live-searched tokens that aren't in the snapshot get a
  best-effort DexScreener lookup (official socials on the top Solana
  pair for the symbol); anything less than a clean match degrades to
  the no-data state.
- **Verification:** `scripts/verify.py` extended — **20/20 checks
  passed**: ZEREBRO panel with real handle + chip, share text Socials
  line, no-data state on The Black Bull, MOODENG panel on 390px mobile,
  no overflow, zero JS errors. Screenshots:
  `shots-live/social-pulse-desktop.png`, `shots-live/social-pulse-mobile.png`.
  (Also fixed the stale share-URL check left over from the placeholder
  era — it now expects the live pages.dev URL.)

## 2026-12-07 — MOVED: live domain is now Cloudflare Pages

- **Live:** https://survival-check.pages.dev (Cloudflare Pages, connected
  to the GitHub repo, auto-deploys on push to `main`). Chosen so the
  public URL carries no personal name (the old GitHub Pages URL did).
- `config.js` `appUrl` updated to `https://survival-check.pages.dev`
  (no trailing path); README + PROMO_KIT references updated to match.
  The old github.io URL remains in the historical entries below only.
- Share flow re-verified locally against the new config: ZEREBRO →
  "💪 Built to last", gauge **78**, and the share text now carries
  `https://survival-check.pages.dev`. The share-card PNG itself draws no
  URL (footer is brand text only), so its rendering is unchanged; the
  card was still regenerated through the live share flow and saved to
  `shots-live/share-card-zerebro.png` (232,976 bytes).
- Live verification after the auto-deploy: `https://survival-check.pages.dev/config.js`
  serves the new `appUrl`, and the live index serves the Survival Check
  page (title + survivors section).

## 2026-12-07 — DEPLOYED: public repo + GitHub Pages + promotion kit

- **Repo:** https://github.com/argian-wirawans06/survival-check (public,
  `main` branch; created + pushed via `gh repo create`).
- **Live:** https://argian-wirawans06.github.io/survival-check/
  (GitHub Pages, source = `main` / root, HTTPS enforced).
- **Snapshot refreshed** before deploy: 2026-12-07T15:06:24Z via Pro API
  (100/100/50 tokens, all 200). Fresh top survivors (Pump.fun set):
  Zerebro 78, Moo Deng 77, Jelly-My-Jelly 76, ARC 74, NEET 74.
- `config.js` `appUrl` set to the live URL — share text + share cards
  now carry it.
- **Pre-push security sweep re-run:** the actual Pro key value has
  **zero hits** in the workspace; no `.env` files; key still only in
  Track A's `.env`, read at fetch time.

### Live verification
- Pages build status `built`; live URL + `data/snapshot.json` return
  HTTP 200; `config.js` served with the live `appUrl`. MD5 checksums of
  all six deployed files (index/app/styles/scoring/config/snapshot)
  **match the repo byte-for-byte**.
- Independent fetch of the live page confirms the correct title,
  survivors section, and explainer content.
- Full headless suite (`scripts/verify.py`, 12 checks) run against a
  byte-identical local mirror of the deployed files: **12/12 PASSED** —
  top-10 renders from the fresh snapshot, ZEREBRO search → "💪 Built to
  last" with gauge at **78**, 5 signals, share PNG downloaded
  (`survival-check-zerebro-78.png`, 232,976 bytes) with the **live URL**
  in the summary text, top-10 tap swaps result, 390px mobile clean,
  zero JS errors. Screenshots in `shots-live/`.
- ⚠️ Sandbox limitation (not an app defect): headless Chrome inside
  this sandbox cannot egress to ANY external host (even example.com
  fails with `ERR_TUNNEL_CONNECTION_FAILED` — the same proxy behaviour
  noted in the v1 log), so the suite ran against the checksum-verified
  mirror instead of the github.io origin directly. In production the
  keyless live refresh also gets a real chance to run; here it fell
  back to the snapshot, as designed.

### Promotion kit
- `PROMO_KIT.md` — ready-to-post copy in English + Bahasa Indonesia:
  X launch post, Telegram/community message, and a follow-up post
  showcasing the real #1 survivor (Zerebro, 78/100), plus guidance to
  attach the app's own Share-card PNG. **Nothing has been posted** —
  Ren posts from his own accounts.

### Still open
- Real-user promotion (Ren), demo video, Superteam Track C submission
  (deadline 15 Dec 2026 23:59 UTC).


## 2026-12-05 — v1 built & verified (build-first phase; no repo, no deploy, no submission)

### What was built
Zero-dependency static site + Node snapshot fetcher in `~/workspace/survival-check/`,
mirroring Track A's proven architecture (server-side Pro-key snapshot refresh;
keyless public-API live refresh in the browser; snapshot-first rendering).

- `scoring.js` — the Track A Survival Score methodology copied in logic
  (identical 5 components, weights, and bands) + a consumer layer:
  verdict map (70+ "Built to last 💪", 50–69 "Holding on 🤔", 30–49
  "Fragile ⚠️", <30 "Critical 🚨") and `explain()` producing five
  plain-language signal rows (everyday titles, real numbers, no unglossed
  jargon, Strong/Okay/Weak levels).
- `scripts/fetch-snapshot.mjs` — reads the CoinGecko Pro key at fetch time
  ONLY from env or the Track A project's `.env` (never copied here), pulls
  pump-fun (100), solana-ecosystem (100), solana-meme-coins (50).
- `index.html` / `styles.css` / `app.js` — bright mobile-first consumer UI:
  big search with instant local suggestions (~220-token index), animated
  SVG score gauge, Why? section, "Today's strongest survivors" top-10
  cards (tap → result), "Share my check" (canvas 1200×630 PNG download +
  copyable text summary with the `appUrl` placeholder from `config.js`,
  plus Web Share API when available), honest footer ("Scores are data
  signals, not financial advice", CoinGecko credited).
- `scripts/serve.mjs` (port 4174), `scripts/verify.py` (Playwright).

### Data run (real CoinGecko data)
- Snapshot fetched 2026-12-05T13:58:29Z via Pro API — all 3 endpoints 200
  (100/100/50 tokens). Top scores: ZEREBRO 79, ARC 74, MOODENG 69,
  NEET 68, BAN 67. Unique search index: 223 tokens.

### Verification — `scripts/verify.py`, 12/12 checks PASSED
Headless Chrome (Chrome for Testing from the Track A demo-video tooling),
site served locally on :4174. Screenshots in `shots/`:

- ✅ Desktop (1280×800): top-10 survivors rendered (10 cards); status line
  shows CoinGecko snapshot provenance
- ✅ Search "ZEREBRO" → suggestion → result card: verdict "💪 Built to
  last", gauge animated to 79, all 5 plain-language signals present
- ✅ Share: PNG card downloaded (`survival-check-zerebro-79.png`, 233,635
  bytes — real 1200×630 card, visually inspected), summary box visible
  with score + placeholder URL
- ✅ Top-10 tap swaps the result card (Zerebro → AI Rig Complex)
- ✅ Mobile (390×844): no horizontal overflow; lowercase search "moodeng"
  → "🤔 Holding on" result card, full-page screenshot inspected
- ✅ No JS page errors

### Issues found & fixed during verification
1. **Suggestion dropdown re-opened after Enter** (mobile screenshot): a
   pending keystroke debounce re-rendered suggestions after
   `searchAndShow` had hidden them. Fixed by clearing the debounce timer
   in `searchAndShow`.
2. **Token logos unreachable in the sandbox** (proxy blocks the CoinGecko
   image CDN; `ERR_TUNNEL_CONNECTION_FAILED` console noise): added a
   capture-phase error listener that swaps any failed token `<img>` for a
   colored letter-badge SVG — verified visually (badges render in the
   mobile screenshots). In production the real logos load; the badge is
   the graceful fallback. The share-card canvas uses the same strategy
   (real logo via CORS, letter badge on failure — the verified card used
   the badge).
3. Status wording corrected: "live refresh was rate-limited" →
   "live refresh unavailable right now" (accurate for any failure mode).

### Security
- Grep sweep for the actual Pro key value across the whole workspace:
  **zero hits**. No `CG-…` strings in code or docs. The key exists only
  in Track A's `.env`; this workspace's fetcher reads it from there at
  fetch time. Snapshot contains public market data + fetch metadata only.

### Known limitations / next phase
- `config.js` `appUrl` is a placeholder (`https://YOUR-SURVIVAL-CHECK-URL/`)
  — set it when deployed; share text/card use it.
- In-browser live refresh + arbitrary-token search depend on the keyless
  public API rate limits; the bundled snapshot keeps the app fully
  functional when limited.
- Not done (later phases, per plan): git repo, deployment, real-user
  promotion, demo video, Superteam submission (deadline 15 Dec 2026
  23:59 UTC).
