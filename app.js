'use strict';
/**
 * Survival Check — consumer app logic.
 * Snapshot-first (bundled data/snapshot.json), then a keyless public-API
 * live refresh. The browser NEVER carries an API key. Search checks the
 * local index of ~250 Solana tokens instantly, and falls back to the
 * keyless CoinGecko /search + /coins/markets for anything else.
 */
const CFG = window.SURVIVAL_CONFIG || { apiBase: 'https://api.coingecko.com/api/v3', appUrl: '' };
const S = window.SurvivalCheckScoring;
const $ = s => document.querySelector(s);
const fmt$ = n => n == null ? '—' : n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + (+n).toFixed(2);
const fmtPrice = n => n == null ? '—' : n >= 1 ? '$' + (+n).toFixed(2) : n >= 0.01 ? '$' + (+n).toFixed(4) : '$' + (+n).toFixed(8);
const pct = n => n == null ? '—' : (n >= 0 ? '+' : '') + (+n).toFixed(1) + '%';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const state = { index: new Map(), pump: [], current: null, snapshotAt: null, tab: 'top100', mktPage: 1 };

/* If a token logo can't load (offline, CDN hiccup), swap in a friendly
 * letter badge instead of a broken-image icon. Error events for <img>
 * don't bubble, so listen in the capture phase. */
function letterAvatar(letter, color) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><circle cx='48' cy='48' r='48' fill='${color}'/><text x='48' y='64' font-size='42' font-family='Arial, sans-serif' font-weight='900' fill='#ffffff' text-anchor='middle'>${letter}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
document.addEventListener('error', e => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && t.dataset.letter && !t.dataset.fbk) {
    t.dataset.fbk = '1';
    t.src = letterAvatar(t.dataset.letter, t.dataset.color || '#7c5cff');
  }
}, true);

function scoreCoin(c) { return { ...c, _score: S.survivalScore(c) }; }

function ingest(data) {
  const all = [...(data.pumpFun || []), ...(data.solanaEcosystem || []), ...(data.solanaMeme || [])];
  for (const c of all) if (c && c.id && !state.index.has(c.id)) state.index.set(c.id, scoreCoin(c));
  state.pump = (data.pumpFun || []).map(scoreCoin).sort((a, b) => b._score.total - a._score.total);
  renderTop();
  renderMarkets();
  renderWatchlist();
}

function renderTop() {
  $('#top-list').innerHTML = state.pump.slice(0, 10).map((c, i) => {
    const v = S.VERDICTS[c._score.verdict];
    return `<button type="button" class="top-card" data-id="${esc(c.id)}">
      <span class="rank">${i + 1}</span>
      <img src="${esc(c.image)}" alt="" loading="lazy" data-letter="${esc((c.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
      <span class="tmain"><span class="tname">${esc(c.name)}</span><br><span class="tsym">${esc(c.symbol.toUpperCase())} · ${fmt$(c.market_cap)}</span></span>
      <span class="pill"><span class="score" style="color:${v.color}">${c._score.total}</span><span class="vlabel" style="color:${v.color}">${v.emoji} ${v.label}</span></span>
      ${starHTML(c.id)}
    </button>`;
  }).join('');
  document.querySelectorAll('.top-card').forEach(el =>
    el.addEventListener('click', () => showResult(state.index.get(el.dataset.id) || state.pump.find(p => p.id === el.dataset.id), { scroll: true })));
  wireStars($('#top-list'));
}

/* ---------------- Market lists (Top 100 / New / Gainers / Losers) ----------------
 * All four lists come from the tracked index only (the ~220 Solana
 * tokens bundled in the snapshot + live refresh) — NOT the whole
 * CoinGecko market — and the sub-labels say so honestly. Top 100 ranks
 * by market cap; Gainers/Losers rank by 24h price change and show the
 * top 15 movers. Every row carries the token's Survival Score and taps
 * through to its check, exactly like a top-survivor card. */
const MKT_PAGE_SIZE = 20;
function ageLabel(days) {
  if (days <= 0) return 'today';
  return `${days}d on market`;
}
function renderMarkets() {
  const list = $('#mkt-list'); if (!list) return;
  const all = [...state.index.values()];
  let rows, sub;
  if (state.tab === 'top100') {
    rows = all.filter(c => c.market_cap != null)
      .sort((a, b) => b.market_cap - a.market_cap).slice(0, 100);
    sub = `The 100 biggest by market cap among the ${all.length} Solana tokens we track. Tap one to check it.`;
  } else if (state.tab === 'new') {
    /* New Listings: the youngest tokens in the tracked set, where
     * "age" is the same track-record basis the Survival Score itself
     * uses — days since the token's all-time-low date (CoinGecko's
     * atl_date, precomputed into _score.ageDays by scoring.js). The
     * markets data carries no launch date, and the sub-label says so
     * plainly. Definition: ≤30 days on market; if fewer than 10
     * qualify, fall back to the 20 youngest so the tab never sits
     * near-empty. */
    const young = all.slice().sort((a, b) => a._score.ageDays - b._score.ageDays);
    const fresh = young.filter(c => c._score.ageDays <= 30);
    rows = fresh.length >= 10 ? fresh : young.slice(0, 20);
    sub = fresh.length >= 10
      ? `${fresh.length} tokens with 30 days or less on the market among the ${all.length} Solana tokens we track, youngest first. Age counts days since each token's all-time low — the same track record the score uses. Tap one to check it.`
      : `Only ${fresh.length} tracked tokens are 30 days old or less, so here are the 20 youngest we track, youngest first. Age counts days since each token's all-time low — the same track record the score uses. Tap one to check it.`;
  } else {
    const gainers = state.tab === 'gainers';
    rows = all.filter(c => typeof c.price_change_percentage_24h === 'number')
      .sort((a, b) => gainers
        ? b.price_change_percentage_24h - a.price_change_percentage_24h
        : a.price_change_percentage_24h - b.price_change_percentage_24h)
      .slice(0, 15);
    sub = gainers
      ? 'Biggest price rises in the last 24 hours among tracked Solana tokens. Tap one to check it.'
      : 'Biggest price drops in the last 24 hours among tracked Solana tokens. Tap one to check it.';
  }
  $('#markets-sub').textContent = sub;
  // Pagination: 20 rows per page (the Top 100 runs to 5 pages; the
  // 15-row mover tabs fit on one page and the pager hides itself).
  // Ranks stay global across pages. The page lives in state, so the
  // list is still on the same page when the user scrolls back to it
  // after opening a token's check.
  const totalPages = Math.max(1, Math.ceil(rows.length / MKT_PAGE_SIZE));
  if (state.mktPage > totalPages) state.mktPage = totalPages;
  if (state.mktPage < 1) state.mktPage = 1;
  const pageStart = (state.mktPage - 1) * MKT_PAGE_SIZE;
  const pageRows = rows.slice(pageStart, pageStart + MKT_PAGE_SIZE);
  list.innerHTML = pageRows.map((c, i) => {
    const v = S.VERDICTS[c._score.verdict];
    const chg = c.price_change_percentage_24h;
    // Two-line main block: line 1 is name + symbol (the name gets the
    // full flexible width — the old layout put the tab's big figure in
    // the right block and squeezed names to 1–2 characters on the New
    // tab); line 2 carries the tab's secondary info. On the New tab
    // that is the 🆕 badge + the age label in amber under the name, so
    // the right block there shrinks to just the score.
    const big = state.tab === 'top100'
      ? `<span class="mkt-big">${fmt$(c.market_cap)}</span>`
      : state.tab === 'new'
        ? ''
        : `<span class="mkt-big ${chg >= 0 ? 'up' : 'down'}">${pct(chg)}</span>`;
    const small = state.tab === 'top100' || state.tab === 'new'
      ? `Score <b style="color:${v.color}">${c._score.total}</b>`
      : `24h · Score <b style="color:${v.color}">${c._score.total}</b>`;
    const sub = state.tab === 'new'
      ? `<span class="new-badge">🆕 NEW</span><span class="age-label">${ageLabel(c._score.ageDays)}</span>`
      : fmtPrice(c.current_price);
    return `<button type="button" class="mkt-row" data-id="${esc(c.id)}">
      <span class="rank">${pageStart + i + 1}</span>
      <img src="${esc(c.image)}" alt="" loading="lazy" data-letter="${esc((c.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
      <span class="mkt-main"><span class="mkt-line1"><span class="tname">${esc(c.name)}</span><span class="tsym">${esc(c.symbol.toUpperCase())}</span></span><span class="mkt-sub">${sub}</span></span>
      <span class="mkt-right">${big}<span class="mkt-small">${small}</span></span>
      ${starHTML(c.id)}
    </button>`;
  }).join('');
  list.querySelectorAll('.mkt-row').forEach(el =>
    el.addEventListener('click', () => showResult(state.index.get(el.dataset.id), { scroll: true })));
  wireStars(list);
  const pager = $('#mkt-pager');
  if (pager) {
    pager.hidden = totalPages <= 1;
    $('#mkt-pageinfo').textContent = `Page ${state.mktPage} of ${totalPages}`;
    $('#mkt-prev').disabled = state.mktPage <= 1;
    $('#mkt-next').disabled = state.mktPage >= totalPages;
  }
}

/* ---------------- Watchlist ----------------
 * Favorite tokens the user wants to keep an eye on ("bisa dipantau").
 * Stored ONLY in this browser's localStorage (`sc-watchlist`) — a
 * static site has no accounts. Each entry snapshots the token's score
 * and verdict band at add time, so every row can show the monitoring
 * delta that is the whole point of the feature: how far the CURRENT
 * score (recomputed from the live index, like everywhere else in the
 * app) has moved since the token was added.
 *
 * A favorited token that later drops out of the refreshed data is NOT
 * dropped from the list: its row stays, showing the last known score
 * with a "not in current data" note. The list is capped at 50 entries;
 * trying to add a 51st explains itself with a toast instead of failing
 * silently. Star state is rendered from this one store, so the result
 * card, the top-10 strip, the market rows and the watchlist rows can
 * never disagree about whether a token is favorited. */
const WL_KEY = 'sc-watchlist';
const WL_CAP = 50;
let watchlist = loadWatchlist();

function loadWatchlist() {
  try {
    const arr = JSON.parse(localStorage.getItem(WL_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(e => e && e.id && typeof e.score === 'number')
      .slice(0, WL_CAP)
      .map(e => ({
        id: String(e.id), symbol: String(e.symbol || ''), name: String(e.name || e.symbol || e.id),
        image: String(e.image || ''), score: e.score,
        verdict: String(e.verdict || ''), addedAt: +e.addedAt || 0,
      }));
  } catch (e) { return []; }
}
function saveWatchlist() {
  try { localStorage.setItem(WL_KEY, JSON.stringify(watchlist)); } catch (e) { /* storage blocked */ }
}
function isFaved(id) { return watchlist.some(e => e.id === id); }

function starHTML(id) {
  const on = isFaved(id);
  return `<span class="fav-star${on ? ' on' : ''}" data-fav="${esc(id)}" role="button" aria-label="${on ? 'Remove from watchlist' : 'Add to watchlist'}">${on ? '⭐' : '☆'}</span>`;
}

/* Stars live inside tappable rows (which are <button>s), so their own
 * click handler must stop the click from bubbling into the row's
 * open-the-check handler. The listener sits on the star itself — the
 * deepest element — so it always fires before the row's handler. */
function wireStars(root) {
  if (!root) return;
  root.querySelectorAll('.fav-star').forEach(el => el.addEventListener('click', ev => {
    ev.stopPropagation();
    ev.preventDefault();
    const coin = state.index.get(el.dataset.fav);
    if (coin) toggleFav(coin);
    else removeFav(el.dataset.fav); // stale entry: un-starring must still work
  }));
}

/* Re-render every star on the page from the store — called after any
 * toggle so all surfaces stay in sync. */
function syncStars() {
  document.querySelectorAll('.fav-star').forEach(el => {
    const on = isFaved(el.dataset.fav);
    el.textContent = on ? '⭐' : '☆';
    el.classList.toggle('on', on);
    el.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist');
  });
  const fb = document.getElementById('fav-btn');
  if (fb && state.current) {
    const on = isFaved(state.current.id);
    fb.textContent = on ? '⭐' : '☆';
    fb.classList.toggle('on', on);
    fb.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist');
  }
}

function toggleFav(coin) {
  if (!coin || !coin.id) return;
  if (isFaved(coin.id)) { removeFav(coin.id); return; }
  if (watchlist.length >= WL_CAP) {
    toast(`⭐ Your watchlist is full (${WL_CAP} tokens) — remove one to add another.`);
    return;
  }
  const s = coin._score || S.survivalScore(coin);
  watchlist.unshift({
    id: coin.id, symbol: coin.symbol || '', name: coin.name || coin.symbol || coin.id,
    image: coin.image || '', score: s.total, verdict: s.verdict, addedAt: Date.now(),
  });
  saveWatchlist();
  syncStars();
  renderWatchlist();
  toast('⭐ Added to your watchlist');
}

function removeFav(id) {
  const i = watchlist.findIndex(e => e.id === id);
  if (i < 0) return;
  watchlist.splice(i, 1);
  saveWatchlist();
  syncStars();
  renderWatchlist();
  toast('☆ Removed from your watchlist');
}

function renderWatchlist() {
  const box = $('#watch-list');
  if (!box) return;
  if (!watchlist.length) {
    box.innerHTML = `<p class="watch-empty"><img src="./assets/mascot-head.png" alt="" aria-hidden="true"><span>No favorites yet — tap ☆ on any token to keep an eye on it here. 👀</span></p>`;
    return;
  }
  box.innerHTML = watchlist.map(e => {
    const c = state.index.get(e.id);
    if (c) {
      const v = S.VERDICTS[c._score.verdict];
      const d = c._score.total - e.score;
      const delta = d > 0
        ? `<span class="wl-delta up">↑ +${d} since added</span>`
        : d < 0
          ? `<span class="wl-delta down">↓ ${d} since added</span>`
          : `<span class="wl-delta flat">— unchanged</span>`;
      return `<button type="button" class="wl-row" data-id="${esc(c.id)}">
        <img src="${esc(c.image)}" alt="" loading="lazy" data-letter="${esc((c.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
        <span class="mkt-main"><span class="tname">${esc(c.name)}</span><span class="tsym">${esc(c.symbol.toUpperCase())} · ${fmtPrice(c.current_price)} · ${pct(c.price_change_percentage_24h)} 24h</span></span>
        <span class="wl-right"><span class="wl-score" style="color:${v.color}">${c._score.total}</span><span class="wl-vlabel" style="color:${v.color}">${v.emoji} ${v.label}</span>${delta}</span>
        ${starHTML(c.id)}
      </button>`;
    }
    // Not in the current data: keep the row with the last known score
    // rather than silently dropping a token the user chose to watch.
    const v = S.VERDICTS[e.verdict] || { label: e.verdict || 'Unknown', emoji: '•', color: '#888888' };
    const img = e.image || letterAvatar((e.symbol || '?').slice(0, 1).toUpperCase(), v.color);
    return `<button type="button" class="wl-row stale" data-id="${esc(e.id)}">
      <img src="${esc(img)}" alt="" loading="lazy" data-letter="${esc((e.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
      <span class="mkt-main"><span class="tname">${esc(e.name)}</span><span class="tsym">${esc((e.symbol || '').toUpperCase())} · not in current data</span></span>
      <span class="wl-right"><span class="wl-score" style="color:${v.color}">${e.score}</span><span class="wl-vlabel" style="color:${v.color}">${v.emoji} ${v.label}</span><span class="wl-delta flat">last known score</span></span>
      ${starHTML(e.id)}
    </button>`;
  }).join('');
  box.querySelectorAll('.wl-row').forEach(el => el.addEventListener('click', () => {
    const c = state.index.get(el.dataset.id);
    if (c) showResult(c, { scroll: true });
    else toast('😕 That token is not in the current data right now.');
  }));
  wireStars(box);
}

/* ---------------- Social Pulse ----------------
 * Companion panel — NOT part of the 0–100 Survival Score (that methodology
 * is shared across our Long Tail entries and stays untouched). Signals are
 * presence data bundled into the snapshot by the fetcher: the project's
 * official links + X follower count from CoinGecko. No paid X API is used
 * and we cannot see actual posts, so verdicts talk about presence —
 * never about "posting activity".
 *
 * Verdict rules (conservative; also documented in README.md):
 *   🔴 Ghost town — no official X handle linked, OR the website is dead
 *      AND CoinGecko reports a tiny X audience (<500 followers).
 *   🟢 Alive — X handle linked AND website live AND ≥1,000 followers
 *      AND follower trend not down more than 10%.
 *   🟡 Quiet — has an X handle but misses an Alive condition (small or
 *      sliding audience, dead/missing website).
 *   No social data at all → neutral "no data" note, no verdict.
 *
 * Data reality (verified 2026-12-07): CoinGecko's /coins/{id} currently
 * returns community_data: null on both Pro and public APIs — follower
 * counts are deprecated upstream, so xFollowers is normally null. The
 * follower-based conditions therefore only bite when a count IS
 * reported; otherwise the verdict rests on handle + website presence.
 * The fetcher still records counts into data/social-history.json
 * whenever the API provides them, so trends light up automatically if
 * the field ever comes back.
 */
const SOCIAL_VERDICTS = {
  alive: { emoji: '🟢', label: 'Alive', color: '#22c55e', blurb: 'The team is still around — their X account is linked with a real audience, and the website is live.' },
  quiet: { emoji: '🟡', label: 'Quiet', color: '#f59e0b', blurb: 'Some signs of life, but it\'s quiet — a small or shrinking audience, or a neglected website.' },
  ghost: { emoji: '🔴', label: 'Ghost town', color: '#ef4444', blurb: 'Hardly any signs of life — no official X presence, or a dead website with barely any followers.' },
};
const fmtCount = n => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(Math.round(n));
const hasSocialData = soc => !!(soc && (soc.xHandle || soc.telegramHandle || soc.website));

function socialVerdictKey(soc) {
  if (!hasSocialData(soc)) return null;
  const fKnown = typeof soc.xFollowers === 'number';
  const websiteDead = !!soc.website && soc.websiteAlive === false;
  const trendDown = !!(soc.trend && soc.trend.pct < -10);
  if (!soc.xHandle) return 'ghost';
  if (websiteDead && fKnown && soc.xFollowers < 500) return 'ghost';
  if (soc.websiteAlive === true && (!fKnown || soc.xFollowers >= 1000) && !trendDown) return 'alive';
  return 'quiet';
}

function socialTrendHTML(soc) {
  if (soc.trend) {
    const p = soc.trend.pct;
    const arrow = p > 0.5 ? '▲' : p < -0.5 ? '▼' : '→';
    const span = soc.trend.hours >= 36 ? `the last ${Math.round(soc.trend.hours / 24)} days` : 'the last day';
    return `<div class="social-row"><span class="icon">📈</span><span class="k">Trend</span><span>${arrow} ${p > 0 ? '+' : ''}${p}% followers over ${span}</span></div>`;
  }
  return `<div class="social-row"><span class="icon">📈</span><span class="k">Trend</span><span class="social-meta">Trend tracking just started — check back tomorrow</span></div>`;
}

function socialPulseHTML(coin) {
  const soc = coin.social;
  if (!hasSocialData(soc)) {
    return `<div class="social"><h3>Social Pulse</h3><p class="social-none">No social data found for this token.</p></div>`;
  }
  const key = socialVerdictKey(soc), sv = SOCIAL_VERDICTS[key];
  const rows = [];
  if (soc.xHandle) {
    const fol = typeof soc.xFollowers === 'number' ? `<span class="social-meta">${fmtCount(soc.xFollowers)} followers</span>` : '';
    rows.push(`<div class="social-row"><span class="icon">🐦</span><span class="k">X</span><a href="https://x.com/${esc(soc.xHandle)}" target="_blank" rel="noopener">@${esc(soc.xHandle)}</a>${fol}</div>`);
  }
  if (soc.telegramHandle) {
    // CoinGecko sometimes stores a private invite hash ("+AbC…") instead
    // of a channel name — t.me/<hash> is the invite link; don't fake an @.
    const tg = soc.telegramHandle.startsWith('+')
      ? `<a href="https://t.me/${esc(soc.telegramHandle)}" target="_blank" rel="noopener">group invite link</a>`
      : `<a href="https://t.me/${esc(soc.telegramHandle)}" target="_blank" rel="noopener">@${esc(soc.telegramHandle)}</a>`;
    rows.push(`<div class="social-row"><span class="icon">✈️</span><span class="k">Telegram</span>${tg}</div>`);
  }
  if (soc.website) {
    const w = soc.websiteAlive === true ? 'Live 🟢' : soc.websiteAlive === false ? 'Dead 🔴' : '—';
    rows.push(`<div class="social-row"><span class="icon">🌐</span><span class="k">Website</span><a href="${esc(soc.website)}" target="_blank" rel="noopener">${esc(soc.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a><span class="social-meta">${w}</span></div>`);
  } else {
    rows.push(`<div class="social-row"><span class="icon">🌐</span><span class="k">Website</span><span class="social-meta">none listed</span></div>`);
  }
  rows.push(socialTrendHTML(soc));
  return `<div class="social">
    <div class="social-head"><h3>Social Pulse</h3><span class="social-chip" style="background:${sv.color}">${sv.emoji} ${sv.label}</span></div>
    <p class="social-blurb">${sv.blurb}</p>
    ${rows.join('')}
  </div>`;
}

function socialShareLine(coin) {
  const key = socialVerdictKey(coin.social);
  if (!key) return null;
  const sv = SOCIAL_VERDICTS[key];
  const handle = coin.social && coin.social.xHandle ? ` · @${coin.social.xHandle}` : '';
  return `Socials: ${sv.emoji} ${sv.label}${handle}`;
}

/* Best-effort fallback for tokens found via live search that were never
 * enriched into the snapshot: DexScreener's free API exposes a pair's
 * official socials. Anything short of a clean symbol match on Solana
 * degrades to the plain "no social data" state. */
async function dexSocialFallback(coin) {
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/search?q=' + encodeURIComponent(coin.symbol || ''));
    if (!r.ok) return;
    const j = await r.json();
    const pair = (j.pairs || []).find(p => p.chainId === 'solana' && p.baseToken &&
      (p.baseToken.symbol || '').toLowerCase() === (coin.symbol || '').toLowerCase() && p.info);
    if (!pair) return;
    const soc = { xHandle: null, xFollowers: null, telegramHandle: null, website: null, websiteAlive: null, trend: null };
    for (const s of pair.info.socials || []) {
      const raw = String(s.handle || s.url || '').replace(/\/$/, '');
      const handle = raw.split('/').pop().replace(/^@/, '');
      if (!handle) continue;
      if (s.type === 'twitter' && !soc.xHandle) soc.xHandle = handle;
      if (s.type === 'telegram' && !soc.telegramHandle) soc.telegramHandle = handle;
    }
    const site = (pair.info.websites || [])[0];
    if (site && site.url) soc.website = site.url;
    // The pair's baseToken address IS the token's mint — a verified
    // source for the CA row on tokens the snapshot never enriched.
    if (!coin.mint && pair.baseToken && MINT_RE.test(String(pair.baseToken.address || ''))) {
      coin.mint = String(pair.baseToken.address);
    }
    if (!hasSocialData(soc) && !coin.mint) return;
    coin.social = soc;
    if (state.current === coin) {
      const caSlot = document.getElementById('ca-slot');
      if (caSlot && coin.mint) { caSlot.innerHTML = caHTML(coin); wireCaRow(); }
      const box = document.getElementById('social-pulse');
      if (box) box.innerHTML = socialPulseHTML(coin);
      // The X share href is baked at render time — refresh it so the
      // Socials line from this late-arriving data makes the post too.
      const link = document.getElementById('share-x');
      if (link) link.href = xIntentUrl(coin);
    }
  } catch (e) { /* best-effort only */ }
}

/* ---------------- Contract address (CA) ----------------
 * The mint comes only from verified data: the snapshot's CoinGecko
 * `platforms.solana` value (validated base58 by the fetcher) or, for
 * live-searched tokens, the DexScreener pair's baseToken address.
 * No mint on record → no CA row at all; an address is never guessed.
 * The Jupiter link is a plain outbound deep link (SOL → token prefilled
 * on jup.ag) — this app never connects a wallet or handles a trade. */
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function caHTML(coin) {
  if (!coin.mint) return '';
  const short = coin.mint.slice(0, 6) + '…' + coin.mint.slice(-4);
  return `<div class="ca-row">
    <span class="ca-label">CA</span>
    <code class="ca-addr" title="${esc(coin.mint)}">${esc(short)}</code>
    <button id="copy-ca" class="ca-copy" type="button" data-mint="${esc(coin.mint)}">📋 Copy CA</button>
    <a class="ca-buy" href="https://jup.ag/swap/SOL-${esc(coin.mint)}" target="_blank" rel="noopener">Buy on Jupiter ↗</a>
  </div>`;
}
function wireCaRow() {
  const btn = document.getElementById('copy-ca');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const mint = btn.dataset.mint;
    let ok = false;
    try { await navigator.clipboard.writeText(mint); ok = true; } catch (e) { /* fall back below */ }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = mint; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
    }
    if (ok) {
      const old = btn.textContent;
      btn.textContent = '✅ Copied';
      toast('✅ Contract address copied');
      setTimeout(() => { btn.textContent = old; }, 1600);
    } else {
      toast('😕 Copy failed — the full address is in the card tooltip.');
    }
  });
}

/* ---------------- Price chart ----------------
 * Hand-rolled canvas candlesticks (no libraries, no embeds) from
 * CoinGecko's keyless OHLC endpoint, fetched on demand in the browser
 * when a result renders: /coins/{id}/ohlc?vs_currency=usd&days=N.
 * Ranges: 24H / 7D / 30D (the API returns 30-minute candles for 1d,
 * 4-hour candles for 7d and 30d). Successful responses are cached per
 * token+range for the session, so re-toggling a range never refetches.
 * Any failure (429 included) degrades to a quiet "unavailable" note
 * inside the chart box — the rest of the result card is untouched.
 * Prices reuse fmtPrice, so tiny memecoin prices keep their decimals. */
const chartCache = new Map();
let chartSeq = 0;
let chartView = null; // { coin, days, data } currently drawn — for resize/theme redraws

function initChart(coin) {
  const pills = document.querySelectorAll('#price-chart .range-pill');
  pills.forEach(b => b.addEventListener('click', () => {
    pills.forEach(x => x.classList.toggle('active', x === b));
    loadChart(coin, +b.dataset.days);
  }));
  loadChart(coin, 1);
}

async function loadChart(coin, days) {
  const seq = ++chartSeq;
  const msg = document.getElementById('chart-msg');
  const cv = document.getElementById('chart-canvas');
  if (!msg || !cv) return;
  const key = coin.id + ':' + days;
  let data = chartCache.get(key);
  if (!data) {
    msg.hidden = false;
    msg.textContent = 'Loading chart…';
    try {
      const r = await fetch(`${CFG.apiBase}/coins/${encodeURIComponent(coin.id)}/ohlc?vs_currency=usd&days=${days}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      data = await r.json();
      if (!Array.isArray(data) || !data.length) throw new Error('empty OHLC');
      chartCache.set(key, data);
    } catch (e) {
      if (seq !== chartSeq || state.current !== coin) return;
      msg.hidden = false;
      msg.textContent = '📉 Chart unavailable right now';
      cv.removeAttribute('data-candles');
      cv.removeAttribute('data-days');
      chartView = null;
      return;
    }
  }
  if (seq !== chartSeq || state.current !== coin) return;
  chartView = { coin, days, data };
  drawChart(cv, data, days);
  msg.hidden = true;
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function drawChart(cv, data, days) {
  const stage = cv.parentElement;
  const W = stage ? stage.clientWidth : 0;
  const H = 180;
  if (!W || !data.length) return;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const up = cssVar('--up', '#16a34a'), down = cssVar('--down', '#dc2626');
  const muted = cssVar('--muted', '#5b6480'), grid = cssVar('--track', '#f1e9dc');
  let hi = -Infinity, lo = Infinity;
  for (const c of data) { if (c[2] > hi) hi = c[2]; if (c[3] < lo) lo = c[3]; }
  if (!(hi > lo)) hi = lo + 1;
  const padT = 16, padB = 16, padR = 68, padL = 6;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const yFor = p => padT + (hi - p) / (hi - lo) * plotH;
  // Subtle gridlines at the quarters.
  x.strokeStyle = grid; x.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = padT + plotH * i / 4;
    x.beginPath(); x.moveTo(padL, y); x.lineTo(padL + plotW, y); x.stroke();
  }
  // Candles: wick line + body, green up / red down.
  const slot = plotW / data.length;
  const bodyW = Math.max(1, Math.floor(slot * 0.62));
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    const o = c[1], h = c[2], l = c[3], cl = c[4];
    const cx = padL + slot * (i + 0.5);
    const col = cl >= o ? up : down;
    x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 1;
    x.beginPath(); x.moveTo(cx, yFor(h)); x.lineTo(cx, yFor(l)); x.stroke();
    const yO = yFor(o), yC = yFor(cl);
    x.fillRect(cx - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1, Math.abs(yC - yO)));
  }
  // Range high / low labels (left, muted).
  x.fillStyle = muted; x.font = '700 11px system-ui, sans-serif'; x.textAlign = 'left';
  x.fillText(fmtPrice(hi), padL + 2, padT - 4);
  x.fillText(fmtPrice(lo), padL + 2, padT + plotH + 12);
  // Last price: dashed guide line + a filled tag on the right edge.
  const last = data[data.length - 1];
  const lastClose = last[4], lastCol = lastClose >= last[1] ? up : down;
  const yLast = yFor(lastClose), yTag = Math.min(Math.max(yLast, 10), H - 10);
  x.strokeStyle = lastCol; x.lineWidth = 1; x.setLineDash([4, 4]);
  x.beginPath(); x.moveTo(padL, yLast); x.lineTo(padL + plotW, yLast); x.stroke();
  x.setLineDash([]);
  const label = fmtPrice(lastClose);
  x.font = '800 11px system-ui, sans-serif';
  const tw = x.measureText(label).width + 12;
  x.fillStyle = lastCol;
  roundRect(x, W - tw - 2, yTag - 9, tw, 18, 9); x.fill();
  x.fillStyle = '#ffffff'; x.textAlign = 'center';
  x.fillText(label, W - tw / 2 - 2, yTag + 4);
  x.textAlign = 'left';
  // Verification hooks: how many candles were drawn, for which range.
  cv.dataset.candles = String(data.length);
  cv.dataset.days = String(days);
}

let chartResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(chartResizeTimer);
  chartResizeTimer = setTimeout(() => {
    const cv = document.getElementById('chart-canvas');
    if (cv && chartView && state.current === chartView.coin) drawChart(cv, chartView.data, chartView.days);
  }, 150);
});

/* ---------------- Result card ---------------- */

const CIRC = 2 * Math.PI * 84;
function showResult(coin, opts = {}) {
  if (!coin) return;
  state.current = coin;
  const s = coin._score, v = S.VERDICTS[s.verdict];
  const rows = S.explain(coin, s).map(r => `
    <div class="signal">
      <div class="signal-top"><span class="icon">${r.icon}</span><span class="title">${r.title}</span><span class="level ${r.cls}">${r.word}</span></div>
      <div class="meter"><div class="${r.cls}" style="width:${Math.round(r.points / r.max * 100)}%"></div></div>
      <p class="gloss">${r.gloss}</p>
    </div>`).join('');
  $('#result').innerHTML = `
  <div class="result-card" style="--band:${v.color}">
    <div class="token-head">
      <img src="${esc(coin.image)}" alt="" data-letter="${esc((coin.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
      <div><div class="name">${esc(coin.name)}</div>
      <div class="meta">${esc(coin.symbol.toUpperCase())} · ${fmtPrice(coin.current_price)} · ${pct(coin.price_change_percentage_24h)} today</div></div>
      <button id="fav-btn" class="fav-btn${isFaved(coin.id) ? ' on' : ''}" type="button" aria-label="${isFaved(coin.id) ? 'Remove from watchlist' : 'Add to watchlist'}">${isFaved(coin.id) ? '⭐' : '☆'}</button>
    </div>
    <div id="ca-slot">${caHTML(coin)}</div>
    <div class="gauge-wrap">
      <svg class="gauge" viewBox="0 0 200 200" role="img" aria-label="Survival Score ${s.total} out of 100">
        <circle class="track" cx="100" cy="100" r="84" fill="none" stroke-width="17"/>
        <circle id="gauge-arc" cx="100" cy="100" r="84" fill="none" stroke="${v.color}" stroke-width="17"
                stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC}"
                transform="rotate(-90 100 100)" style="transition: stroke-dashoffset .1s linear"/>
        <text class="num" id="gauge-num" x="100" y="112" text-anchor="middle">0</text>
        <text class="of" x="100" y="140" text-anchor="middle">out of 100</text>
      </svg>
    </div>
    <div class="verdict" style="color:${v.color}">${v.emoji} ${v.label}</div>
    <p class="verdict-blurb">${v.blurb}</p>
    ${opts.live ? '<p class="live-note">🔴 Checked live just now from CoinGecko</p>' : ''}
    <div class="chart" id="price-chart">
      <div class="chart-head"><h3>📈 Price chart</h3>
        <div class="chart-ranges" role="group" aria-label="Chart time range">
          <button type="button" class="range-pill active" data-days="1">24H</button>
          <button type="button" class="range-pill" data-days="7">7D</button>
          <button type="button" class="range-pill" data-days="30">30D</button>
        </div>
      </div>
      <div class="chart-stage">
        <canvas id="chart-canvas" role="img" aria-label="Candlestick price chart"></canvas>
        <p class="chart-msg" id="chart-msg">Loading chart…</p>
      </div>
    </div>
    <div class="why"><h3>Why this score?</h3>${rows}</div>
    <div id="social-pulse">${socialPulseHTML(coin)}</div>
    <div class="share">
      <a id="share-x" class="share-x" href="#" target="_blank" rel="noopener">𝕏 Share on X</a>
      <button id="save-card" class="save-card" type="button">Save card image</button>
      <p class="hint">Tip: attach the saved card image to your post for more reach.</p>
      <p class="hint share-fallback-hint" id="share-fallback-hint" hidden>Card image saved — in the X tab that just opened, tap the image icon to attach it.</p>
    </div>
    <div class="card-preview" id="card-preview" hidden>
      <div id="card-slot"></div>
      <p class="hint">👆 This is your share card — tap it to save the image.</p>
    </div>
  </div>`;
  $('#result').hidden = false;
  // Animate the gauge count-up.
  const arc = $('#gauge-arc'), num = $('#gauge-num');
  const t0 = performance.now(), dur = 900;
  (function tick(t) {
    const k = Math.min(1, (t - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
    const val = Math.round(s.total * ease);
    num.textContent = val;
    arc.style.strokeDashoffset = CIRC * (1 - (s.total / 100) * ease);
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
  $('#share-x').href = xIntentUrl(coin);
  $('#share-x').addEventListener('click', shareToX);
  $('#save-card').addEventListener('click', saveCardImage);
  const favBtn = $('#fav-btn');
  if (favBtn) favBtn.addEventListener('click', () => toggleFav(coin));
  renderWatchlist(); // a live-searched favorite may have just joined the index
  wireCaRow();
  initChart(coin);
  renderCardPreview(coin);
  if (coin.social === undefined && opts.live) dexSocialFallback(coin);
  if (opts.scroll) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------- Share ---------------- */

function shareText(coin) {
  const s = coin._score, v = S.VERDICTS[s.verdict];
  const social = socialShareLine(coin);
  return `✅ I checked $${coin.symbol.toUpperCase()} on Survival Check:\n` +
    `Survival Score: ${s.total}/100 — ${v.label} ${v.emoji}\n` +
    `${v.blurb}\n` +
    (social ? `${social}\n` : '') +
    `Check your token 👉 ${CFG.appUrl}`;
}

async function drawShareCard(coin) {
  const W = 1200, H = 630, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const s = coin._score, v = S.VERDICTS[s.verdict];
  const grad = x.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#fff3df'); grad.addColorStop(.55, '#ffe9f2'); grad.addColorStop(1, '#e6f4ff');
  x.fillStyle = grad; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff';
  roundRect(x, 40, 40, W - 80, H - 80, 36); x.fill();
  x.strokeStyle = v.color; x.lineWidth = 10;
  roundRect(x, 40, 40, W - 80, H - 80, 36); x.stroke();
  // Token avatar: try the real logo, fall back to a letter badge.
  // Two traps make the naive crossOrigin load fail in real browsers
  // (Ren's PONKE card showed the letter, 2026-12-11):
  //  1. coin-images.coingecko.com sends Access-Control-Allow-Origin
  //     only when the request carries an Origin header. The page's
  //     plain <img> loads the logo first (no CORS), caching a response
  //     WITHOUT the header; the canvas load then reuses that cache
  //     entry and fails the CORS check. A cache-busting query param
  //     forces a fresh fetch that does carry Origin + ACAO.
  //  2. assets.coingecko.com never sends ACAO at all, so URLs on that
  //     host are rewritten to coin-images (same paths, CORS-enabled).
  let drew = false;
  if (coin.image) {
    for (const src of logoCandidates(coin.image)) {
      try {
        const img = await loadImage(src);
        x.save();
        x.beginPath(); x.arc(150, 150, 52, 0, 7); x.clip();
        x.fillStyle = '#ffffff'; x.fillRect(98, 98, 104, 104);
        // Cover-crop so non-square logos are not stretched.
        const iw = img.naturalWidth || 104, ih = img.naturalHeight || 104;
        const scale = Math.max(104 / iw, 104 / ih);
        const dw = iw * scale, dh = ih * scale;
        x.drawImage(img, 150 - dw / 2, 150 - dh / 2, dw, dh);
        x.restore();
        // Subtle ring so pale/transparent logos still read as an avatar.
        x.save();
        x.strokeStyle = v.color; x.lineWidth = 5;
        x.beginPath(); x.arc(150, 150, 49.5, 0, 7); x.stroke();
        x.restore();
        drew = true;
        break;
      } catch (e) { /* try the next candidate, then the letter badge */ }
    }
  }
  if (!drew) {
    x.fillStyle = v.color; x.beginPath(); x.arc(150, 150, 52, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '900 52px system-ui, sans-serif'; x.textAlign = 'center';
    x.fillText((coin.symbol || '?').slice(0, 1).toUpperCase(), 150, 168);
  }
  x.textAlign = 'left'; x.fillStyle = '#1c2440';
  x.font = '900 54px system-ui, sans-serif';
  x.fillText(truncate(coin.name, 22), 228, 148);
  x.font = '700 30px system-ui, sans-serif'; x.fillStyle = '#5b6480';
  x.fillText(`${coin.symbol.toUpperCase()} · ${fmtPrice(coin.current_price)} · ${pct(coin.price_change_percentage_24h)} today`, 228, 192);
  // Left column: the big score. Right column: verdict + mini signal bars.
  x.fillStyle = v.color; x.font = '900 170px system-ui, sans-serif';
  x.fillText(String(s.total), 84, 410);
  const scoreW = x.measureText(String(s.total)).width;
  x.font = '700 34px system-ui, sans-serif'; x.fillStyle = '#5b6480';
  x.fillText('/ 100', 84 + scoreW + 22, 410);
  x.fillStyle = v.color; x.font = '900 54px system-ui, sans-serif';
  x.fillText(`${v.emoji} ${v.label}`, 430, 322);
  const rows = S.explain(coin, s);
  x.font = '700 24px system-ui, sans-serif';
  rows.forEach((r, i) => {
    const y = 378 + i * 36;
    x.fillStyle = '#1c2440'; x.fillText(`${r.icon} ${r.title}`, 430, y);
    x.fillStyle = '#f1e9dc'; roundRect(x, 946, y - 19, 170, 16, 8); x.fill();
    x.fillStyle = r.cls === 'good' ? '#22c55e' : r.cls === 'ok' ? '#f59e0b' : '#ef4444';
    roundRect(x, 946, y - 19, Math.max(10, 170 * r.points / r.max), 16, 8); x.fill();
  });
  x.fillStyle = '#5b6480'; x.font = '700 25px system-ui, sans-serif';
  // Lifebuoy drawn with arcs, not the lifebuoy emoji (tofu on older Windows).
  drawLifebuoy(x, 98, 568, 14);
  x.fillText('Survival Check · Data: CoinGecko · Scores are signals, not financial advice', 122, 576);
  return cv;
}
/* Red/white lifebuoy ring centered at (cx, cy), outer radius r. */
function drawLifebuoy(x, cx, cy, r) {
  const mid = r * 0.75, lw = r * 0.5;
  x.save();
  x.lineWidth = lw;
  x.strokeStyle = '#ffffff';
  x.beginPath(); x.arc(cx, cy, mid, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = '#ef4444';
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2; // red patches on the diagonals
    x.beginPath(); x.arc(cx, cy, mid, a - Math.PI / 8, a + Math.PI / 8); x.stroke();
  }
  x.lineWidth = Math.max(1.5, r * 0.08);
  x.strokeStyle = 'rgba(15,23,42,.18)';
  x.beginPath(); x.arc(cx, cy, r - x.lineWidth / 2, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.arc(cx, cy, r * 0.5 + x.lineWidth / 2, 0, Math.PI * 2); x.stroke();
  x.restore();
}
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function truncate(t, n) { return t.length > n ? t.slice(0, n - 1) + '…' : t; }
/* Candidate URLs for the canvas logo load, best first: CORS host +
 * cache-bust, then the original + cache-bust, then the original as-is.
 * Duplicates removed; non-URL values pass through untouched. */
function logoCandidates(src) {
  const bust = u => u + (u.includes('?') ? '&' : '?') + 'sc-cors=1';
  const out = [];
  try {
    const u = new URL(src);
    if (u.hostname === 'assets.coingecko.com') u.hostname = 'coin-images.coingecko.com';
    out.push(bust(u.toString()));
  } catch (e) { /* not an absolute URL — fall through */ }
  out.push(bust(src), src);
  return [...new Set(out)];
}
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    // A hung logo request must not stall the card (or its preview)
    // forever — after 4s, fall back to the letter badge.
    const t = setTimeout(() => rej(new Error('logo load timeout')), 4000);
    img.crossOrigin = 'anonymous';
    img.onload = () => { clearTimeout(t); res(img); };
    img.onerror = e => { clearTimeout(t); rej(e); };
    img.src = src;
  });
}

/* Sharing goes straight to X (Ren's call, 2026-12-07): the post text is
 * the verdict, pre-written. X intent URLs CANNOT attach media, so:
 *  - Mobile only: Web Share API with the card PNG as a File — the OS
 *    share sheet hands image + text to the X app.
 *  - Desktop: X intent URLs cannot attach media, so the closest flow
 *    (Ren, 2026-12-11: "harusnya gambarnya langsung ikut ke X") is to
 *    copy the card PNG to the clipboard, then open the intent — one
 *    Ctrl+V in the composer attaches it. If the clipboard write is
 *    unsupported or fails, fall back to auto-downloading the PNG.
 * The device gate matters (regression, 2026-12-08): desktop Chrome DOES
 * report canShare({files}) === true, but its "share sheet" is the
 * Windows OS sheet (My Phone, OneNote, WhatsApp…) with no X target —
 * Ren tested it and wants the straight-to-X tab back. So capability
 * alone must never route a desktop browser into Web Share.
 * The anchor keeps its intent href for no-JS / long-press use; the click
 * handler below intercepts and runs the smart flow. */
function xIntentUrl(coin) {
  return 'https://x.com/intent/post?text=' + encodeURIComponent(shareText(coin));
}

function cardFilename(coin) {
  return `survival-check-${coin.symbol.toLowerCase()}-${coin._score.total}.png`;
}

async function cardBlob(coin) {
  const cv = await drawShareCard(coin);
  return new Promise(r => cv.toBlob(r, 'image/png'));
}

function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* Can this browser share FILES via the Web Share API? Probed once with a
 * throwaway 1-byte file — canShare is a platform capability check, so the
 * probe answers for the real card too. */
let _canShareFiles = null;
function canShareCardFiles() {
  if (_canShareFiles !== null) return _canShareFiles;
  try {
    _canShareFiles = !!(navigator.share && navigator.canShare &&
      navigator.canShare({ files: [new File(['x'], 'probe.png', { type: 'image/png' })] }));
  } catch (e) { _canShareFiles = false; }
  return _canShareFiles;
}

/* Is this a mobile device, where the OS share sheet actually contains
 * the X app? Primary signal: a coarse pointer (touch-first device) via
 * matchMedia('(pointer: coarse)'); secondary: a mobile user-agent
 * string. Either one marks the device as mobile. Desktop Chrome on
 * Windows reports canShare({files}) === true yet has no X in its OS
 * sheet, so desktops must fail this check even when capable. */
let _isMobile = null;
function isMobileShareTarget() {
  if (_isMobile !== null) return _isMobile;
  let coarse = false;
  try { coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { /* ignore */ }
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i
    .test(navigator.userAgent || '');
  _isMobile = coarse || uaMobile;
  return _isMobile;
}

async function shareToX(ev) {
  ev.preventDefault();
  const coin = state.current; if (!coin) return;
  // Web Share is mobile-only; on desktop it lands on an OS share sheet
  // with no X target, so desktops skip straight to the intent fallback.
  if (isMobileShareTarget() && canShareCardFiles()) {
    try {
      const blob = await cardBlob(coin);
      if (blob) {
        const file = new File([blob], cardFilename(coin), { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: shareText(coin) });
          return; // shared (or handed to the share sheet) — done
        }
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // user closed the share sheet
      // anything else: fall through to the intent fallback below
    }
  }
  // Desktop (plus mobile without file sharing): copy the card PNG to
  // the clipboard BEFORE opening the intent tab — clipboard.write
  // needs this document focused, and the new tab would steal focus.
  // Card generation is fast (the logo is already cached from the
  // preview), so the window.open still lands inside the browser's
  // transient-activation window and is not popup-blocked.
  let blob = null, copied = false;
  try {
    blob = await cardBlob(coin);
    if (blob) { await copyPngToClipboard(blob); copied = true; }
  } catch (e) { /* clipboard unsupported/denied — download fallback below */ }
  window.open(xIntentUrl(coin), '_blank', 'noopener');
  if (blob) {
    const hint = document.getElementById('share-fallback-hint');
    if (copied) {
      if (hint) {
        hint.textContent = 'Card image copied — in the X tab that just opened, press Ctrl+V to attach it.';
        hint.hidden = false;
      }
    } else {
      downloadBlob(blob, cardFilename(coin));
      if (hint) {
        hint.textContent = 'Card image saved — in the X tab that just opened, tap the image icon to attach it.';
        hint.hidden = false;
      }
    }
  }
}

/* Copy a PNG blob to the clipboard as an image (pasteable into the X
 * composer). Throws when the Async Clipboard API or ClipboardItem is
 * unavailable, or the browser denies the write — callers fall back to
 * downloading the file instead. */
async function copyPngToClipboard(blob) {
  if (!navigator.clipboard || !navigator.clipboard.write ||
      typeof ClipboardItem === 'undefined') {
    throw new Error('clipboard image write unsupported');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

/* Inline preview of the share card, rendered from the same canvas the
 * save button downloads — what you see is exactly what you share.
 * Tapping the preview saves the image (same action as the button). */
async function renderCardPreview(coin) {
  const wrap = document.getElementById('card-preview');
  const slot = document.getElementById('card-slot');
  if (!wrap || !slot) return;
  try {
    const cv = await drawShareCard(coin);
    if (state.current !== coin) return; // a newer check already replaced it
    cv.className = 'card-canvas';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', `Share card preview for ${coin.name}`);
    cv.addEventListener('click', saveCardImage);
    slot.innerHTML = '';
    slot.appendChild(cv);
    wrap.hidden = false;
  } catch (e) { wrap.hidden = true; }
}

async function saveCardImage() {
  const coin = state.current; if (!coin) return;
  try {
    const blob = await cardBlob(coin);
    if (!blob) throw new Error('card render failed');
    downloadBlob(blob, cardFilename(coin));
    toast('✅ Card image saved — attach it to your post!');
  } catch (e) { toast('😕 Could not make the card image — try again.'); }
}
let toastTimer = null;
function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
}

/* ---------------- Search ---------------- */

function localMatches(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const out = [];
  for (const c of state.index.values()) {
    if (c.symbol.toLowerCase() === q || c.name.toLowerCase() === q) out.unshift(c);
    else if (c.symbol.toLowerCase().startsWith(q) || c.name.toLowerCase().includes(q)) out.push(c);
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

function renderSuggest(list) {
  const box = $('#suggest');
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.innerHTML = list.map(c => `<button type="button" data-id="${esc(c.id)}">
      <img src="${esc(c.image)}" alt="" data-letter="${esc((c.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${S.VERDICTS[c._score.verdict].color}"><span>${esc(c.name)} <span class="sym">${esc(c.symbol.toUpperCase())}</span></span>
      <span class="mini-score" style="color:${S.VERDICTS[c._score.verdict].color}">${c._score.total}</span>
    </button>`).join('');
  box.hidden = false;
  box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    box.hidden = true;
    showResult(state.index.get(b.dataset.id), { scroll: true });
  }));
}

async function live(path) {
  const r = await fetch(CFG.apiBase + path);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

async function searchAndShow(q) {
  q = (q || '').trim(); if (!q) return;
  clearTimeout(debounce); // a pending keystroke-debounce must not re-open the list
  $('#suggest').hidden = true;
  const local = localMatches(q);
  if (local.length) { showResult(local[0], { scroll: true }); return; }
  $('#status').textContent = `🔎 Looking up “${q}” on CoinGecko…`;
  try {
    const found = await live('/search?query=' + encodeURIComponent(q));
    const hit = (found.coins || [])[0];
    if (!hit) { showNotFound(q); return; }
    const markets = await live(`/coins/markets?vs_currency=usd&ids=${encodeURIComponent(hit.id)}&price_change_percentage=24h,7d`);
    if (!markets || !markets.length) { showNotFound(q); return; }
    const coin = scoreCoin(markets[0]);
    state.index.set(coin.id, coin);
    showResult(coin, { scroll: true, live: true });
    $('#status').textContent = '📡 Data: CoinGecko';
  } catch (e) {
    showNotFound(q, true);
  }
}
function showNotFound(q, err) {
  $('#result').innerHTML = `<div class="result-card"><p class="notfound">${err
    ? '😕 CoinGecko is busy right now — wait a few seconds and try again.'
    : `😕 Couldn't find “${esc(q)}” on CoinGecko. Check the spelling, or try one of today's strongest survivors below.`}</p></div>`;
  $('#result').hidden = false;
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------- Theme toggle ----------------
 * The initial theme is set by the inline script in index.html (saved
 * choice, else OS preference) before first paint. Here we only wire the
 * button: flip, persist, and keep following the OS until the user picks
 * a theme explicitly. */
function syncThemeToggle() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const btn = $('#theme-toggle');
  if (!btn) return;
  btn.textContent = dark ? '☀️' : '🌙';
  btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
function initTheme() {
  syncThemeToggle();
  const btn = $('#theme-toggle');
  if (btn) btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sc-theme', next); } catch (e) { /* storage blocked */ }
    syncThemeToggle();
    // The chart reads its colors from the theme variables at draw time —
    // redraw it so a flip doesn't leave light-theme candles behind.
    const cv = document.getElementById('chart-canvas');
    if (cv && chartView && state.current === chartView.coin) drawChart(cv, chartView.data, chartView.days);
  });
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onOsChange = e => {
      let saved = null;
      try { saved = localStorage.getItem('sc-theme'); } catch (err) { /* storage blocked */ }
      if (saved !== 'light' && saved !== 'dark') {
        document.documentElement.dataset.theme = e.matches ? 'dark' : 'light';
        syncThemeToggle();
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onOsChange);
    else if (mq.addListener) mq.addListener(onOsChange);
  }
}

/* ---------------- Boot ---------------- */

async function boot() {
  let snapOk = false;
  try {
    const r = await fetch('./data/snapshot.json');
    if (r.ok) {
      const j = await r.json();
      state.snapshotAt = j.fetched_at;
      ingest(j.data); snapOk = true;
      $('#status').textContent = `📡 Data: CoinGecko · snapshot from ${new Date(j.fetched_at).toLocaleString()} — refreshing live…`;
    }
  } catch (e) { /* snapshot missing */ }
  try {
    const pumpFun = await live('/coins/markets?vs_currency=usd&category=pump-fun&order=market_cap_desc&per_page=100&page=1&price_change_percentage=24h,7d');
    ingest({ pumpFun });
    $('#status').textContent = '📡 Data: CoinGecko · live, updated just now';
  } catch (e) {
    $('#status').textContent = snapOk
      ? `📡 Data: CoinGecko · showing the ${new Date(state.snapshotAt).toLocaleString()} snapshot (live refresh unavailable right now)`
      : '😕 Could not load data — check your connection and reload.';
  }
}

let debounce = null;
$('#search').addEventListener('input', e => {
  clearTimeout(debounce);
  debounce = setTimeout(() => renderSuggest(localMatches(e.target.value)), 120);
});
$('#search').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); searchAndShow(e.target.value); } });
$('#go').addEventListener('click', () => searchAndShow($('#search').value));
document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) $('#suggest').hidden = true; });
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  state.tab = btn.dataset.tab;
  state.mktPage = 1; // a different list starts back on page 1
  document.querySelectorAll('.tab').forEach(b => {
    const on = b === btn;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  renderMarkets();
}));
function mktPagerNav(dir) {
  state.mktPage += dir; // renderMarkets clamps to the valid range
  renderMarkets();
  const sec = document.querySelector('.markets');
  if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('#mkt-prev').addEventListener('click', () => { if (state.mktPage > 1) mktPagerNav(-1); });
$('#mkt-next').addEventListener('click', () => mktPagerNav(1));
initTheme();
renderWatchlist(); // stored favorites render immediately; ingest() refreshes their scores
boot();
