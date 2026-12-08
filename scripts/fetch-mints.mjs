#!/usr/bin/env node
/**
 * Merge Solana mint addresses into the EXISTING data/snapshot.json
 * without touching its market data (scores stay exactly as they are).
 *
 * Why a separate script: fetch-snapshot.mjs now captures `mint` during
 * its enrichment pass, so future full refreshes keep the field. This
 * script backfills the current snapshot once — it only calls the
 * CoinGecko coin-detail endpoint for `platforms.solana`, validates the
 * address as base58 (32–44 chars), and writes `mint` (or null) onto
 * every coin record. Tokens with no valid Solana platform address get
 * null, and the UI hides the CA row for them — an address is never
 * guessed.
 *
 * Key handling mirrors fetch-snapshot.mjs: read at run time only, from
 * COINGECKO_API_KEY or the Track A project's .env; never written out.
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function solanaMint(detail) {
  const p = (detail.platforms && detail.platforms.solana) || '';
  if (MINT_RE.test(String(p).trim())) return String(p).trim();
  const ca = String(detail.contract_address || '').trim();
  if (detail.asset_platform_id === 'solana' && MINT_RE.test(ca)) return ca;
  return null;
}

const snapPath = join(root, 'data/snapshot.json');
const snapshot = JSON.parse(readFileSync(snapPath, 'utf8'));
const byId = new Map();
for (const listName of Object.keys(snapshot.data)) {
  for (const c of snapshot.data[listName] || []) {
    if (c && c.id && !byId.has(c.id)) byId.set(c.id, c);
  }
}
const ids = [...byId.keys()];
console.log(`mint backfill: ${ids.length} unique tokens (${PRO ? 'Pro' : 'keyless'})`);

const mintById = new Map();
let done = 0, withMint = 0, failed = 0;
for (const id of ids) {
  try {
    const res = await fetch(`${BASE}/coins/${encodeURIComponent(id)}?tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`, { headers: HEADERS });
    if (res.ok) {
      const mint = solanaMint(await res.json());
      mintById.set(id, mint);
      if (mint) withMint++;
    } else {
      failed++;
      mintById.set(id, byId.get(id).mint || null);
      if (res.status === 429) { console.log('rate limited — waiting 20s'); await sleep(20000); }
    }
  } catch { failed++; mintById.set(id, byId.get(id).mint || null); }
  done++;
  if (done % 50 === 0) console.log(`  ${done}/${ids.length}…`);
  await sleep(PRO ? 250 : 7000);
}

for (const listName of Object.keys(snapshot.data)) {
  for (const c of snapshot.data[listName] || []) {
    if (c && mintById.has(c.id)) c.mint = mintById.get(c.id);
  }
}
writeFileSync(snapPath, JSON.stringify(snapshot, null, 2));
console.log(`mint backfill done: ${withMint}/${ids.length} tokens with a Solana mint, ${failed} request failures (kept previous/null)`);
