# 🛟 Survival Check

**Is this Solana token built to last — or about to die?**

🔗 **Live demo: https://argian-wirawans06.github.io/survival-check/**

Survival Check is a mobile-first consumer web app that gives any Solana
token a friendly **Survival Score (0–100)** and explains it in plain words —
no jargon, no charts degree required. Type a token name, get a big animated
score gauge, a verdict anyone can understand ("Built to last 💪",
"Holding on 🤔", "Fragile ⚠️", "Critical 🚨"), and a "Why?" section that
explains the five signals in everyday language. Every check can be turned
into a shareable picture card + ready-to-paste summary — the consumer
growth loop: people share their token's verdict, friends check theirs.

Built for the **Superteam Long Tail CoinGecko API Hackathon — Track C:
Consumer Apps**. All market data comes from the **CoinGecko API**.

> Scores are data signals, not financial advice.

## How it differs from our other Long Tail entries

| | Track A — Long-Tail Radar | Track B — Radar Agent | **Track C — Survival Check** |
|---|---|---|---|
| Audience | Analysts / traders | Telegram power users | **Ordinary consumers** |
| Surface | Dark desktop dashboard, data tables | Telegram bot with buttons + alerts | **Bright mobile-first web app** |
| Question | "What does the whole market look like?" | "Alert me when things change" | **"Is THIS token going to die?"** |
| Language | Technical (turnover, ATH distance) | Technical, condensed | **Plain words only, every term glossed** |
| Growth loop | — | Subscriptions | **Shareable verdict cards for X/Telegram** |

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

## How it runs

Zero dependencies — a static site plus a small Node snapshot fetcher,
mirroring the proven Track A architecture:

- `scripts/fetch-snapshot.mjs` refreshes `data/snapshot.json` from the
  CoinGecko Pro API. The API key is **server-side only**: it is read at
  fetch time from the environment or the Track A project's local `.env`,
  is never copied into this repo, and is never sent to the browser.
- The browser app is **snapshot-first** (instant load, works even when the
  public API is rate-limited), then refreshes live from the **keyless**
  public CoinGecko API. Search covers ~220 Solana tokens from the snapshot
  instantly; anything else is looked up live via keyless `/search` +
  `/coins/markets`.

```bash
node scripts/fetch-snapshot.mjs   # refresh bundled data (optional)
node scripts/serve.mjs            # http://localhost:4174
```

## Files

- `index.html` / `styles.css` / `app.js` — the app (search, gauge, Why?,
  top-10 survivors, share card generator)
- `scoring.js` — scoring engine + consumer explanation layer (Node + browser)
- `config.js` — public config; `appUrl` is a placeholder to set at deploy
- `scripts/fetch-snapshot.mjs`, `scripts/serve.mjs`, `scripts/verify.py`
- `data/snapshot.json` — bundled market snapshot (public data only)
- `shots/` — verification screenshots (desktop + 390px mobile + share card)

## Verification

`scripts/verify.py` (Playwright + headless Chrome) exercises the real app
against real data: home render, ZEREBRO search, gauge animation, all five
explanations, share-card PNG download + summary text, top-10 tap, and the
390px mobile layout. Latest run: **12/12 checks passed** — see BUILD_LOG.md.
