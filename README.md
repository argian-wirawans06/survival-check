# Survival Check

**Is this Solana token built to last — or about to die?**

🔗 **Live demo: https://survival-check.pages.dev**

🎬 **Demo video (80 seconds):** <!-- TODO: paste the YouTube link here before submitting -->
_(link to be added — video recorded, upload in progress)_

Survival Check is a mobile-first consumer web app that gives any Solana
token a friendly **Survival Score (0–100)** and explains it in plain words —
no jargon, no charts degree required. Type a token name, get a big animated
score gauge, a verdict anyone can understand ("Built to last 💪",
"Holding on 🤔", "Fragile ⚠️", "Critical 🚨"), and a "Why?" section that
explains the five signals in everyday language. Every check can be shared
straight to X in one tap (the verdict post is pre-written), with a
saveable picture card to attach — the consumer growth loop: people share
their token's verdict, friends check theirs.

Built for the **Superteam Long Tail CoinGecko API Hackathon — Track C:
Consumer Apps**. All market data comes from the **CoinGecko API**.

**Light + Dark mode:** a 🌙/☀️ toggle (top-right) switches the whole UI
between the warm light theme and a deep-navy dark theme. The choice is
remembered (`localStorage`); a first visit follows the OS/browser
preference. The saved share-card PNG keeps one fixed light branded
style in both themes.

> Scores are data signals, not financial advice.

## Screenshots

| Home (mascot hero + sea framing) | Result card — gauge, candle chart, Social Pulse |
|---|---|
| ![Home](docs/screenshots/home-hero.jpg) | ![Result card](docs/screenshots/result-card-chart.jpg) |

| Watchlist with score-delta monitoring | Mobile home |
|---|---|
| ![Watchlist](docs/screenshots/watchlist.jpg) | ![Mobile](docs/screenshots/mobile-home.jpg) |

## My Watchlist

A **⭐ My Watchlist** section sits between the result card and the top
survivors. Tap the ☆ on any result card — or the small star on any row
of the top-10 strip and the market lists — and the token joins your
watchlist. Each row shows the token's **current** Survival Score and
verdict chip, its current price and 24h change, and the monitoring
delta that is the point of the feature: **how far the score has moved
since you added it** ("↑ +4 since added" in green, "↓ −3 since added"
in red, "— unchanged"). Tapping a row opens the token's full check,
chart included. The star is one shared state, so the card, the lists
and the watchlist itself never disagree.

Favorites live only in the browser's `localStorage` (`sc-watchlist`:
CoinGecko id, symbol, name, score + verdict band at add time, and the
timestamp) — no account, nothing leaves the device. A favorited token
that later drops out of the refreshed data is **not** dropped from
the list: its row stays with the last known score and a "not in
current data" note. The list is capped at **50** tokens; a 51st star
explains the cap with a toast instead of failing silently. With no
favorites, the section shows a friendly one-liner inviting a first
star.

## Explore the market

Below the top survivors, four tabbed lists over the **tracked set**
(the ~220 Solana tokens in the snapshot — the labels say so; these are
not whole-market lists): **Top 100** by market cap, **🆕 New**,
**🚀 Gainers** and **📉 Losers** (biggest 24h price moves, top 15
each). Every row shows the token's price, its Survival Score, and —
on the mover tabs — its 24h change with an explicit "24h" label.
Rows are **two-line**: the token name (given the full flexible width)
and symbol on the first line, the secondary info on the second. The
whole page shares **one 920px width** on wide screens — hero, result
card, watchlist, survivors and Explore all line up edge to edge — and
at ~437px per row in the two-column grid, names stay readable instead
of ellipsizing to a character or two. Tapping any row runs that
token's check. The lists are **paginated —
20 tokens per page** with pill **Back / Next** buttons and a "Page 1
of 5" indicator (ranks stay global across pages); the 15-row mover
tabs fit on a single page, so the pager hides itself there. The list
stays on your page when you scroll back to it after opening a check.

The **🆕 New** tab lists the youngest tokens in the tracked set —
tokens with **≤30 days on the market**, youngest first (if fewer than
10 ever qualify, it falls back to the 20 youngest). Each row carries
a 🆕 NEW badge and an age label ("3d on market") on its second line,
the age in **amber/yellow** directly under the name. One honesty note,
also printed in the tab's own sub-label: CoinGecko's markets data has
no launch date, so "age" here is **days since the token's all-time
low** (`atl_date`) — the exact same track-record basis the Survival
Score itself uses. In the current snapshot, **66 of 221** tracked
tokens qualify.

## Price chart

Every result card carries a **📈 Price chart** between the verdict and
the "Why?" section, so people can judge the price action themselves:
hand-rolled **canvas candlesticks** (green up / red down, with wicks,
subtle gridlines, range high/low labels and a tagged last price) drawn
from CoinGecko's keyless **OHLC endpoint**, fetched on demand in the
browser when a check renders — no libraries, no third-party embeds,
nothing added to the snapshot. **24H / 7D / 30D** pill toggles switch
ranges (the API returns 30-minute candles for 1d, 4-hour for 7d/30d);
successful responses are cached per token + range for the session, so
re-toggling never refetches. If the API is busy or rate-limited, the
chart box quietly says "Chart unavailable right now" and the rest of
the card is untouched. The chart is data display only — the "scores
are not financial advice" disclaimer stands as-is.

## Contract address + share-card preview

Every result card shows the token's **contract address (CA)** —
truncated, with a one-tap **Copy CA** button — plus a **Buy on
Jupiter** button that deep-links to jup.ag with SOL → that token
prefilled. The mint comes only from verified data (CoinGecko
`platforms.solana`, base58-validated by the fetcher; DexScreener's
pair address for live-searched tokens). A token with no mint on record
(native SOL itself, for example) simply shows no CA row — an address
is never guessed. The app **never connects a wallet and never handles
a trade**; Jupiter is an outbound link only. The share card is also
rendered as an **inline preview** under the share buttons — what you
see is exactly what the save button downloads — and tapping the
preview saves the image too. **Share on X carries the image too:**
on mobile browsers the card PNG goes through the Web Share API
(`navigator.share` with files) straight into the X app; on desktop,
where X intent URLs can't attach media, the click opens the
composer, auto-downloads the PNG, and shows a hint to attach it
with the composer's 🖼 icon. The Web Share branch is gated on the
device being mobile (coarse pointer or mobile UA) — desktop Chrome
reports `canShare({files})` as true but its OS share sheet has no X
target, so desktops always take the straight-to-X composer path.

## How it differs from our other Long Tail entries

| | Track A — Long-Tail Radar | Track B — Radar Agent | **Track C — Survival Check** |
|---|---|---|---|
| Audience | Analysts / traders | Telegram power users | **Ordinary consumers** |
| Surface | Dark desktop dashboard, data tables | Telegram bot with buttons + alerts | **Bright mobile-first web app** |
| Question | "What does the whole market look like?" | "Alert me when things change" | **"Is THIS token going to die?"** |
| Language | Technical (turnover, ATH distance) | Technical, condensed | **Plain words only, every term glossed** |
| Growth loop | — | Subscriptions | **One-tap verdict posts to X + shareable cards** |

The three projects share one scoring *engine* (the same transparent
methodology) but are three different products for three different people.

## The score

Same five signals, same weights, same bands as the methodology used across
our Long Tail entries — documented in `scoring.js`:

1. 💧 **Trading activity** (0–25) — 24h volume vs market cap
2. 🏦 **Size / maturity** (0–20) — log market cap
3. 📅 **Track record** (0–20) — time on the market
4. 📈 **Momentum stability** (0–20) — steady 7d moves rewarded, crashes and
   blow-off tops penalised
5. 🛡️ **Resilience** (0–15) — distance from all-time high + daily range

Bands: 70+ Built to last · 50–69 Holding on · 30–49 Fragile · <30 Critical.

## Social Pulse

Every result card also carries a **Social Pulse** panel — a companion
signal that is deliberately *not* part of the Survival Score (the score
methodology above is shared across our Long Tail entries and stays
untouched). It answers a different question: **is anyone still home?**

Signals come from the project's official links on CoinGecko (fetched
server-side into the snapshot; no paid X API is used, and we cannot see
actual posts — the verdicts talk about *presence*, never "posting
activity"):

- 🐦 Official X account + follower count, linked
- ✈️ Telegram, when listed
- 🌐 Website — probed server-side at fetch time: Live 🟢 / Dead 🔴
  (a 401/403 bot wall counts as live — a server answered)
- 📈 Follower trend, once history spans ≥24h (the fetcher keeps
  `data/social-history.json`, last 30 points per token; until then the
  panel honestly says "Trend tracking just started")

Verdict rules (conservative, exactly as implemented in `app.js`):

- 🔴 **Ghost town** — no official X handle linked, OR the website is
  dead AND CoinGecko reports a tiny X audience (<500 followers)
- 🟢 **Alive** — X handle linked AND website live AND ≥1,000 followers
  AND follower trend not down more than 10%
- 🟡 **Quiet** — has an X handle but misses an Alive condition (small
  or sliding audience, dead/missing website)
- No social data at all → a neutral "No social data found for this
  token", no verdict

One honest limitation: CoinGecko currently returns `community_data:
null` on both its Pro and public coin endpoints (verified 2026-12-07,
even for bitcoin) — follower counts are deprecated upstream. The
follower-based rules above therefore only bite when a count *is*
reported; until then verdicts rest on handle + website presence. The
fetcher still records counts and trends automatically whenever the API
provides them, and the X share text includes the Social Pulse verdict
("Socials: 🟢 Alive") whenever one exists. Tokens found via live search
that aren't in the snapshot get a best-effort fallback lookup from
DexScreener's free API (official socials on the token's top Solana
pair); anything less than a clean match degrades to the no-data state.

## How CoinGecko API is used

All market and social data in Survival Check comes from the
[CoinGecko API](https://www.coingecko.com/en/api), in a
**snapshot-first** architecture:

- **Server-side snapshot** (`scripts/fetch-snapshot.mjs`, Node): builds
  `data/snapshot.json` (~220 tracked Solana tokens) from
  `GET /coins/markets` across the `pump-fun`, `solana-ecosystem` and
  `solana-meme-coins` categories (price, market cap, 24h volume,
  7d change, ATH/ATL + dates — the raw inputs of the five score
  signals), then enriches each token via `GET /coins/{id}` for its
  official X/Telegram/website links, Solana mint address
  (`platforms.solana`) and community data (Social Pulse). With a
  CoinGecko Pro key (`COINGECKO_API_KEY`, see `.env.example`) it calls
  `pro-api.coingecko.com` with the `x-cg-pro-api-key` header; without
  one it uses the keyless public API with slower spacing. The key is
  read at fetch time only — never committed, never sent to the browser.
- **Browser, keyless**: the app loads the bundled snapshot instantly
  (works even when the public API is rate-limited), then refreshes
  prices live from the keyless public API (`GET /coins/markets`).
  Tokens outside the snapshot are looked up live via `GET /search` +
  `GET /coins/markets` and scored on the spot. The price chart fetches
  `GET /coins/{id}/ohlc` on demand (24H/7D/30D), cached per token+range.
- **Attribution**: every surface that shows CoinGecko data credits it —
  the page footer ("Data provided by CoinGecko", linked), the live
  status line, and the shareable verdict-card PNG ("Data: CoinGecko").

## How Solana is used

Survival Check is built specifically for the **Solana long tail**: the
thousands of launchpad/meme tokens (Pump.fun and friends) where most
tokens quietly die within weeks and ordinary holders have no plain
language way to judge what they bought.

- **Token universe**: Solana-ecosystem, Pump.fun and Solana meme-coin
  categories from CoinGecko, deduplicated to ~220 tracked tokens,
  each carrying its verified **Solana mint address**
  (`platforms.solana`, base58-validated — never guessed).
- **Survival Score (0–100)**: five transparent signals tuned for
  long-tail tokens — trading activity (24h volume vs market cap, 25),
  size/maturity (log market cap, 20), track record (time since
  all-time low, 20), momentum stability (7d move, crashes and
  blow-off tops penalised, 20), resilience (distance from ATH +
  daily range, 15). Bands: 70+ Built to last · 50–69 Holding on ·
  30–49 Fragile · <30 Critical. The same methodology powers our
  Track A dashboard and Track B Telegram agent.
- **Solana-native actions**: one-tap Copy CA for the mint, and a
  **Buy on Jupiter** deep link (SOL → token prefilled on jup.ag).
  The app never connects a wallet and never handles a trade — it is
  a read-only consumer lens on Solana tokens.

## Setup

Zero dependencies — a static site plus a small Node snapshot fetcher.
You need **Node.js 18+**; there is nothing to `npm install`.

```bash
git clone https://github.com/argian-wirawans06/survival-check.git
cd survival-check

# 1. Run it (serves the bundled snapshot, refreshes live in-browser)
node scripts/serve.mjs            # http://localhost:4174

# 2. (Optional) Refresh the bundled snapshot with fresh CoinGecko data.
#    Works keyless; a Pro key makes it faster. See .env.example —
#    copy it to .env or export the variable. Never commit a real key.
cp .env.example .env              # then fill in COINGECKO_API_KEY
node scripts/fetch-snapshot.mjs   # rewrites data/snapshot.json

# 3. (Optional) Run the verification suite (Playwright + headless Chrome)
python3 scripts/verify.py
```

**Deploy:** the live site is a static deploy on **Cloudflare Pages**
(https://survival-check.pages.dev) — pushes to `main` auto-deploy.
Any static host works: serve the repo root as-is; `config.js` holds
the public `appUrl` used in share links.

## Files

- `index.html` / `styles.css` / `app.js` — the app (search, gauge,
  canvas price chart, Why?, Social Pulse, localStorage watchlist,
  top-10 survivors, paginated market lists, CA row, share card
  generator + inline preview)
- `scoring.js` — scoring engine + consumer explanation layer (Node + browser)
- `config.js` — public config (`appUrl` = the live Cloudflare Pages URL)
- `scripts/fetch-snapshot.mjs` (markets + Social Pulse + mint
  enrichment), `scripts/fetch-mints.mjs` (mint-only backfill that
  leaves market data untouched), `scripts/serve.mjs`,
  `scripts/verify.py`
- `data/snapshot.json` — bundled market + social snapshot (public data only)
- `data/social-history.json` — X follower-count history (last 30 points
  per token), appended by the fetcher
- `.env.example` — documented environment variables (placeholder only)
- `docs/screenshots/` — README screenshots
- `shots/`, `shots-live/` — verification screenshots

## What was built from 1 Dec onwards

Survival Check is a new project built entirely inside the hackathon
window (first commit 7 Dec 2026; nothing pre-existed except the
shared Survival Score methodology, also created for this hackathon):

- **7 Dec** — v1: Survival Score engine + consumer explanation layer,
  search, animated gauge + verdicts, share-to-X flow, top-survivors
  strip; deployed to Cloudflare Pages (survival-check.pages.dev);
  **Social Pulse** panel (X/Telegram/website presence verdicts)
- **8 Dec** — light/dark themes; Explore market lists (Top 100 /
  Gainers / Losers); contract-address row with Copy + Buy on Jupiter;
  share card image carried into X (Web Share on mobile, intent +
  auto-download on desktop); final share-text format (cashtag +
  project @handle, fits 280 chars)
- **9 Dec** — canvas **candlestick chart** (24H/7D/30D, keyless OHLC);
  **pagination** (20/page); **⭐ Watchlist** with score-delta
  monitoring; **🆕 New Listings** tab; unified 920px page width;
  full token names never ellipsized
- **10–11 Dec** — daily snapshot refreshes; gecko **mascot hero
  banner** (Solana-coin edition) + favicon; desktop **sea framing**
  (blurred ocean backdrop, bordered panel); 80-second demo video

## Attribution

Market and social data provided by
[CoinGecko](https://www.coingecko.com). Survival Check is an
independent hackathon project and is not affiliated with CoinGecko.

## Verification

`scripts/verify.py` (Playwright + headless Chrome) exercises the real app
against real data: home render, ZEREBRO search, gauge animation, all five
explanations, the Social Pulse panel (real handle + verdict chip, the
no-data state), the Share on X intent link (encoded token, verdict,
score, app URL, and Socials line), the share-card PNG download, top-10
tap, the market lists (Top 100 / 🆕 New / Gainers / Losers) with pagination
(20 rows/page, Back/Next, indicator, disabled states, rank continuity;
the New tab additionally asserts youngest-first order across all
pages, the 🆕 badge, and the ≤30d total), the watchlist (star from
card and rows, localStorage persistence across reload, delta math
against seeded fixtures, stale-token rows, the 50-entry cap, the
empty state), the price chart (OHLC route-mocked with fixture
candles — the sandbox has no egress to api.coingecko.com — asserting
drawn-candle counts per range, the range toggle's `days` parameter,
cache hits, painted green/red pixels, and the aborted-request
failure path), the CA row (truncated mint, Copy, Jupiter link,
hidden when no mint), the share-card inline preview, and the 390px
mobile layout in both themes. Latest run: **132/132 checks passed**
— see BUILD_LOG.md.
