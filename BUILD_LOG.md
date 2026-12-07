# BUILD LOG — Survival Check (Long Tail Track C: Consumer Apps)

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
