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

const state = { index: new Map(), pump: [], current: null, snapshotAt: null };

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
}

function renderTop() {
  $('#top-list').innerHTML = state.pump.slice(0, 10).map((c, i) => {
    const v = S.VERDICTS[c._score.verdict];
    return `<button type="button" class="top-card" data-id="${esc(c.id)}">
      <span class="rank">${i + 1}</span>
      <img src="${esc(c.image)}" alt="" loading="lazy" data-letter="${esc((c.symbol || '?').slice(0, 1).toUpperCase())}" data-color="${v.color}">
      <span><span class="tname">${esc(c.name)}</span><br><span class="tsym">${esc(c.symbol.toUpperCase())} · ${fmt$(c.market_cap)}</span></span>
      <span class="pill"><span class="score" style="color:${v.color}">${c._score.total}</span><span class="vlabel" style="color:${v.color}">${v.emoji} ${v.label}</span></span>
    </button>`;
  }).join('');
  document.querySelectorAll('.top-card').forEach(el =>
    el.addEventListener('click', () => showResult(state.index.get(el.dataset.id) || state.pump.find(p => p.id === el.dataset.id), { scroll: true })));
}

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
    </div>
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
    <div class="why"><h3>Why this score?</h3>${rows}</div>
    <div class="share">
      <button id="share-btn" type="button">📣 Share my check</button>
      <p class="hint">Makes a picture card + a ready-to-paste summary for X, Telegram, anywhere.</p>
      <textarea id="share-text" class="share-text" rows="4" hidden readonly></textarea>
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
  $('#share-btn').addEventListener('click', shareCurrent);
  if (opts.scroll) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------------- Share ---------------- */

function shareText(coin) {
  const s = coin._score, v = S.VERDICTS[s.verdict];
  return `🛟 I checked ${coin.name} (${coin.symbol.toUpperCase()}) on Survival Check:\n` +
    `Survival Score: ${s.total}/100 — ${v.label} ${v.emoji}\n` +
    `${v.blurb}\n` +
    `Check your token 👉 ${CFG.appUrl}\n` +
    `(Data: CoinGecko · Scores are signals, not financial advice)`;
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
  let drew = false;
  if (coin.image) {
    try {
      const img = await loadImage(coin.image);
      x.save(); x.beginPath(); x.arc(150, 150, 52, 0, 7); x.clip(); x.drawImage(img, 98, 98, 104, 104); x.restore(); drew = true;
    } catch (e) { /* fall through to letter badge */ }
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
  x.fillText('🛟 Survival Check · Data: CoinGecko · Scores are signals, not financial advice', 84, 576);
  return cv;
}
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function truncate(t, n) { return t.length > n ? t.slice(0, n - 1) + '…' : t; }
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

async function shareCurrent() {
  const coin = state.current; if (!coin) return;
  const text = shareText(coin);
  const box = $('#share-text');
  box.value = text; box.hidden = false;
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { box.select(); }
  try {
    const cv = await drawShareCard(coin);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `survival-check-${coin.symbol.toLowerCase()}-${coin._score.total}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { /* canvas is best-effort; the text summary still works */ }
  if (navigator.share) { try { await navigator.share({ title: 'Survival Check', text }); } catch (e) { /* user cancelled */ } }
  toast(copied ? '✅ Card downloaded + summary copied — paste it anywhere!' : '✅ Card downloaded — copy the summary from the box!');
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
boot();
