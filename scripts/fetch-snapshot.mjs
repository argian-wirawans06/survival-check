#!/usr/bin/env node
/**
 * Fetch a fresh CoinGecko snapshot for Survival Check's bundled fallback data.
 *
 * API key design (server-side key only — mirrors the Track A architecture):
 * - The CoinGecko Pro (Analyst plan) key is read at fetch time ONLY, from
 *   (in order): the COINGECKO_API_KEY environment variable, or the Track A
 *   project's local .env file (path overridable via TRACK_A_ENV). The key
 *   is NEVER copied into this workspace, never written into the snapshot,
 *   and never sent to the browser.
 * - With a key: base https://pro-api.coingecko.com/api/v3, header
 *   `x-cg-pro-api-key`, ~1s spacing. Without: keyless public API, ~7s.
 * - The snapshot holds only public market data + fetch metadata.
 *
 * Social Pulse enrichment (added 2026-12-07):
 * - After the markets snapshot, each token is enriched from the public
 *   CoinGecko coin-detail endpoint (links + community_data): official X
 *   handle + follower count, Telegram handle, homepage URL. The homepage
 *   is probed server-side (6s timeout) for a live/dead flag. No paid X
 *   API is used — these are presence signals only, never post activity.
 * - Coverage: with a Pro key, every token in the snapshot index
 *   (Pro allows ~500 req/min); keyless runs enrich only the top 60 by
 *   market cap. A run of consecutive failures stops enrichment early —
 *   any token that fails simply keeps null social fields.
 * - Follower history lives in data/social-history.json
 *   ({ coinId: [{ts, followers}, ...] }, last 30 points per token). Each
 *   fetch appends a point; the fetcher also derives a trend summary
 *   (vs the earliest point at least 24h older than the latest) and
 *   embeds it in the snapshot as social.trend so the browser stays
 *   snapshot-only.
 * - NOTE (verified 2026-12-07): CoinGecko currently returns
 *   community_data: null on BOTH the Pro and public /coins/{id}
 *   endpoints (even for bitcoin) — the follower-count field is
 *   deprecated upstream. The plumbing below stays in place and records
 *   counts/trends automatically if the API ever provides them again;
 *   until then xFollowers is null and the UI verdicts rest on handle +
 *   website presence (see socialVerdictKey in app.js).
 */
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function readKey() {
  if (process.env.COINGECKO_API_KEY) return process.env.COINGECKO_API_KEY.trim();
  const envPath = process.env.TRACK_A_ENV || join(homedir(), 'workspace', 'long-tail-analytics', '.env');
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^COINGECKO_API_KEY=(.*)$/);
      if (m) return m[1].trim();
    }
  }
  return '';
}

const KEY = readKey();
const PRO = Boolean(KEY);
const BASE = PRO ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const HEADERS = PRO ? { 'x-cg-pro-api-key': KEY } : {};
const SPACING_MS = PRO ? 1000 : 7000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(path, tries = 2) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(BASE + path, { headers: HEADERS });
    if (res.ok) return { ok: true, status: res.status, data: await res.json() };
    if (res.status === 429 && i + 1 < tries) { await sleep(PRO ? 5000 : 20000); continue; }
    return { ok: false, status: res.status, data: null };
  }
}

const MARKETS = 'vs_currency=usd&order=market_cap_desc&page=1&price_change_percentage=24h,7d';
const jobs = [
  ['pumpFun', `/coins/markets?${MARKETS}&category=pump-fun&per_page=100`],
  ['solanaEcosystem', `/coins/markets?${MARKETS}&category=solana-ecosystem&per_page=100`],
  ['solanaMeme', `/coins/markets?${MARKETS}&category=solana-meme-coins&per_page=50`],
];

const snapshot = { fetched_at: new Date().toISOString(), source: BASE, plan: PRO ? 'pro' : 'public', endpoints: {}, data: {} };
for (const [name, path] of jobs) {
  const r = await get(path);
  snapshot.endpoints[name] = { path, ok: r.ok, status: r.status, count: Array.isArray(r.data) ? r.data.length : 0 };
  snapshot.data[name] = r.data;
  console.log(name, r.status, snapshot.endpoints[name].count);
  await sleep(SPACING_MS);
}

/* ---------------- Social Pulse enrichment ---------------- */

async function websiteAlive(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(url, {
      signal: ctl.signal, redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; SurvivalCheck/1.0)' },
    });
    // A 401/403 is a bot wall (e.g. Cloudflare in front of pump.fun) —
    // a server answered, so the site is up. Other 4xx/5xx (parked-domain
    // 402s, 404s, dead hosts) and network failures count as dead.
    return r.status < 400 || r.status === 401 || r.status === 403;
  } catch { return false; } finally { clearTimeout(t); }
}

// Probe websites with a small concurrency pool (sequential 6s timeouts
// on dead pump.fun sites made a full run take ~12 minutes). Sites that
// fail get ONE retry pass — sandbox egress is flaky enough that a single
// failure produced false "dead" results (e.g. pump.fun answering 403 on
// retry after a network error); "dead" means failed twice.
async function probeWebsites(socials) {
  const queue = socials.filter(s => s.website);
  let i = 0;
  async function worker() {
    while (i < queue.length) {
      const s = queue[i++];
      s.websiteAlive = await websiteAlive(s.website);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  const dead = queue.filter(s => s.websiteAlive === false);
  for (const s of dead) {
    await sleep(500);
    if (await websiteAlive(s.website)) s.websiteAlive = true;
  }
}

// Unique tokens across all categories, biggest market cap first.
const byId = new Map();
for (const listName of Object.keys(snapshot.data)) {
  for (const c of snapshot.data[listName] || []) {
    if (c && c.id && !byId.has(c.id)) byId.set(c.id, c);
  }
}
const ordered = [...byId.values()].sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0));
const targets = PRO ? ordered : ordered.slice(0, 60);
console.log(`social enrichment: ${targets.length} of ${ordered.length} tokens (${PRO ? 'Pro' : 'keyless top-60'})`);

const socialById = new Map();
const mintById = new Map();
// Solana mint = base58, 32–44 chars. Anything else is not an address
// we are willing to show — the UI hides the CA row when mint is null.
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function solanaMint(detail) {
  const p = (detail.platforms && detail.platforms.solana) || '';
  if (MINT_RE.test(String(p).trim())) return String(p).trim();
  const ca = String(detail.contract_address || '').trim();
  if (detail.asset_platform_id === 'solana' && MINT_RE.test(ca)) return ca;
  return null;
}
let failStreak = 0;
for (const coin of targets) {
  const social = { xHandle: null, xFollowers: null, telegramHandle: null, website: null, websiteAlive: null, trend: null };
  const r = await get(`/coins/${encodeURIComponent(coin.id)}?tickers=false&market_data=false&community_data=true&developer_data=false&sparkline=false`, 1);
  if (r.ok && r.data) {
    failStreak = 0;
    mintById.set(coin.id, solanaMint(r.data));
    const links = r.data.links || {};
    social.xHandle = String(links.twitter_screen_name || '').trim() || null;
    social.telegramHandle = String(links.telegram_channel_identifier || '').trim() || null;
    const hp = Array.isArray(links.homepage) ? links.homepage.find(u => u && String(u).trim()) : null;
    social.website = hp ? String(hp).trim() : null;
    const fol = r.data.community_data ? r.data.community_data.twitter_followers : null;
    social.xFollowers = typeof fol === 'number' ? fol : null;
  } else {
    failStreak++;
    if (failStreak >= 5) { console.log('social enrichment: stopping early after 5 consecutive failures'); socialById.set(coin.id, social); break; }
  }
  socialById.set(coin.id, social);
  await sleep(PRO ? 250 : SPACING_MS);
}
await probeWebsites([...socialById.values()]);

/* ---------------- Follower history + trend ---------------- */

const histPath = join(root, 'data/social-history.json');
let history = {};
if (existsSync(histPath)) {
  try { history = JSON.parse(readFileSync(histPath, 'utf8')); } catch { history = {}; }
}
const nowIso = new Date().toISOString();
for (const [id, s] of socialById) {
  if (typeof s.xFollowers === 'number') {
    const arr = Array.isArray(history[id]) ? history[id] : [];
    arr.push({ ts: nowIso, followers: s.xFollowers });
    history[id] = arr.slice(-30);
  }
}
for (const [id, s] of socialById) {
  const arr = history[id];
  if (arr && arr.length >= 2 && typeof s.xFollowers === 'number') {
    const latest = arr[arr.length - 1];
    const cutoff = new Date(latest.ts).getTime() - 24 * 3600 * 1000;
    const old = arr.find(p => new Date(p.ts).getTime() <= cutoff && p.followers > 0);
    if (old) {
      s.trend = {
        pct: +(((latest.followers - old.followers) / old.followers) * 100).toFixed(1),
        hours: Math.round((new Date(latest.ts) - new Date(old.ts)) / 3600000),
      };
    }
  }
}
writeFileSync(histPath, JSON.stringify(history, null, 2));

// Attach social blocks + Solana mint addresses to every coin record.
let withX = 0, withAny = 0, withMint = 0;
for (const [, s] of socialById) { if (s.xHandle) withX++; if (s.xHandle || s.telegramHandle || s.website) withAny++; }
for (const [, m] of mintById) { if (m) withMint++; }
for (const listName of Object.keys(snapshot.data)) {
  for (const c of snapshot.data[listName] || []) {
    if (c && socialById.has(c.id)) c.social = socialById.get(c.id);
    if (c && mintById.has(c.id)) c.mint = mintById.get(c.id);
  }
}
console.log(`mint enrichment done: ${withMint} tokens with a Solana mint address`);
snapshot.social = { enriched: socialById.size, withX, withAny, totalTokens: ordered.length, at: nowIso };
console.log(`social enrichment done: ${socialById.size} enriched, ${withX} with X handle, ${withAny} with any social data`);

writeFileSync(join(root, 'data/snapshot.json'), JSON.stringify(snapshot, null, 2));
console.log('wrote data/snapshot.json + data/social-history.json at', snapshot.fetched_at, PRO ? '(Pro key read from Track A .env, pro-api base)' : '(keyless public API)');
