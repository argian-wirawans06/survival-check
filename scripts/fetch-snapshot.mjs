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
writeFileSync(join(root, 'data/snapshot.json'), JSON.stringify(snapshot, null, 2));
console.log('wrote data/snapshot.json at', snapshot.fetched_at, PRO ? '(Pro key read from Track A .env, pro-api base)' : '(keyless public API)');
