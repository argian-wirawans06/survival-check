#!/usr/bin/env python3
"""Headless verification for Survival Check (Playwright + Chrome for Testing).

Covers: home render (desktop + 390px mobile), search for a real token
(ZEREBRO) via suggestions, top-10 card tap, share-card PNG generation,
the canvas price chart (OHLC route-mocked with fixture candles — the
sandbox's headless Chrome cannot reach api.coingecko.com), the chart
failure path, market-list pagination (20 rows/page), the New-tab
two-line row layout (name + symbol on line 1, amber age label under
the name), and the Watchlist
(localStorage favorites: star from card/rows, persistence across
reload, score-delta math against seeded entries, stale-token rows,
the 50-entry cap, and the empty state), and the page layout (one
shared 920px width for every section — no Explore breakout — and
survivor-card stars pinned to the top-right corner, never touching
the rank).
Screenshots land in shots/. Run with the demo-video venv python:
  ~/workspace/long-tail-analytics/demo-video/work/venv/bin/python scripts/verify.py
Assumes the site is being served at http://localhost:4174.
"""
import glob
import json
import os
import random
import re
import sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("VERIFY_BASE", "http://localhost:4174")
# Optional theme pass: VERIFY_THEME=light|dark presets localStorage
# 'sc-theme' before first paint (only when unset, so the persistence
# check below can flip it) and adds theme assertions + screenshots.
THEME = os.environ.get("VERIFY_THEME", "")
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SHOTS = os.path.join(ROOT, "shots")
SHOTS_LIVE = os.path.join(ROOT, "shots-live")
os.makedirs(SHOTS, exist_ok=True)
os.makedirs(SHOTS_LIVE, exist_ok=True)

# A snapshot token with genuinely no social data (for the no-data state).
_snap = json.load(open(os.path.join(ROOT, "data", "snapshot.json")))
def _no_social(c):
    s = c.get("social") or {}
    return not (s.get("xHandle") or s.get("telegramHandle") or s.get("website"))
NO_DATA_NAME = None
for _lst in ("pumpFun", "solanaEcosystem", "solanaMeme"):
    for _c in _snap["data"].get(_lst) or []:
        if _c and _no_social(_c):
            NO_DATA_NAME = _c["name"]
            break
    if NO_DATA_NAME:
        break

# A snapshot token WITH a verified mint (for the CA row checks) and one
# whose mint is explicitly null (CA row must stay hidden). ZEREBRO is
# preferred for the mint checks so they ride the existing search flow.
MINT_NAME = MINT_ADDR = None
NO_MINT_NAME = None
for _lst in ("pumpFun", "solanaEcosystem", "solanaMeme"):
    for _c in _snap["data"].get(_lst) or []:
        if not _c:
            continue
        if _c.get("id") == "zerebro" and _c.get("mint"):
            MINT_NAME, MINT_ADDR = _c["name"], _c["mint"]
    if MINT_NAME:
        break
for _lst in ("pumpFun", "solanaEcosystem", "solanaMeme"):
    for _c in _snap["data"].get(_lst) or []:
        if _c and "mint" in _c and _c.get("mint") is None:
            NO_MINT_NAME = _c["name"]
            break
    if NO_MINT_NAME:
        break
if not MINT_NAME:
    for _lst in ("pumpFun", "solanaEcosystem", "solanaMeme"):
        for _c in _snap["data"].get(_lst) or []:
            if _c and _c.get("mint"):
                MINT_NAME, MINT_ADDR = _c["name"], _c["mint"]
                break
        if MINT_NAME:
            break

# --- CoinGecko OHLC fixture -------------------------------------------------
# Headless Chrome in this sandbox cannot egress to api.coingecko.com, so
# the chart's OHLC requests are intercepted at the network layer and
# answered with deterministic fixture candles (a seeded random walk).
# Counts mirror the real API's granularity: days=1 -> 48 half-hour
# candles, days=7 -> 42 four-hour candles, days=30 -> 180 four-hour.
def _ohlc_fixture(n, start, seed):
    rnd = random.Random(seed)
    rows, price, t = [], start, 1_730_000_000_000
    for _ in range(n):
        o = price
        c = o * (1 + (rnd.random() - 0.46) * 0.06)
        h = max(o, c) * (1 + rnd.random() * 0.02)
        l = min(o, c) * (1 - rnd.random() * 0.02)
        rows.append([t, o, h, l, c])
        price, t = c, t + 1_800_000
    return rows

OHLC_FIXTURES = {
    "1": _ohlc_fixture(48, 0.0231, 11),
    "7": _ohlc_fixture(42, 0.0194, 22),
    "30": _ohlc_fixture(180, 0.0112, 33),
}
OHLC_RE = re.compile(r"/coins/[^/]+/ohlc\?")
ohlc_days_seen = []

def mock_ohlc(page, fail=False):
    """Route a page's OHLC requests to the fixture (or abort them all
    when fail=True, to exercise the chart's unavailable path)."""
    def handler(route):
        q = parse_qs(urlparse(route.request.url).query)
        days = (q.get("days") or ["1"])[0]
        ohlc_days_seen.append(days)
        if fail:
            route.abort()
        else:
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(OHLC_FIXTURES.get(days, OHLC_FIXTURES["1"])))
    page.route(OHLC_RE, handler)

# --- Token-logo fixture -----------------------------------------------------
# The share card draws the token's real logo onto a canvas, which needs
# a CORS-clean image. Sandbox Chrome cannot egress to CoinGecko's image
# hosts, so logo requests are route-mocked with a solid-orange PNG
# served WITH Access-Control-Allow-Origin (mirroring
# coin-images.coingecko.com, which sends ACAO:* when Origin is present;
# assets.coingecko.com never sends it — app.js rewrites that host and
# cache-busts with ?sc-cors=1 to dodge the no-CORS cache entry the
# page's plain <img> creates). The orange avatar centre in the
# downloaded card PNG proves the logo path; the failure mock proves
# the letter-badge fallback still yields a downloadable card.
import base64
import struct
import zlib

def _solid_png(w, h, rgb):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b""))

LOGO_RGB = (249, 115, 22)  # orange — impossible to confuse with a verdict colour
LOGO_PNG = _solid_png(200, 200, LOGO_RGB)
LOGO_RE = re.compile(r"(coin-images|assets)\.coingecko\.com/")
logo_requests = []

def mock_logo(page, fail=False):
    """Answer CoinGecko logo requests with the orange fixture + CORS
    headers, or abort them all when fail=True (letter-badge path)."""
    def handler(route):
        logo_requests.append(route.request.url)
        if fail:
            route.abort()
        else:
            route.fulfill(status=200, content_type="image/png", body=LOGO_PNG,
                          headers={"Access-Control-Allow-Origin": "*"})
    page.route(LOGO_RE, handler)

def png_pixel(page, path, x, y):
    """Sample one pixel of a PNG file by decoding it in the page."""
    b64 = base64.b64encode(open(path, "rb").read()).decode()
    return page.evaluate("""async ([b64, x, y]) => {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej;
        img.src = 'data:image/png;base64,' + b64; });
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(x, y, 1, 1).data;
      return [d[0], d[1], d[2]];
    }""", [b64, x, y])

chrome_candidates = glob.glob(os.path.expanduser(
    "~/workspace/long-tail-analytics/demo-video/work/chrome-linux64/chrome")) + \
    glob.glob(os.path.expanduser(
    "~/workspace/long-tail-analytics/demo-video/work/chrome/**/chrome"), recursive=True)
CHROME = chrome_candidates[0] if chrome_candidates else None

results = []
def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""))

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    errors = []

    def preset_theme(p):
        if THEME:
            p.add_init_script(
                "try { if (!localStorage.getItem('sc-theme')) "
                "localStorage.setItem('sc-theme', '" + THEME + "'); } catch (e) {}")

    # ---------- Desktop ----------
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    mock_ohlc(page)
    mock_logo(page)
    preset_theme(page)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector(".top-card", timeout=20000)
    cards = page.locator(".top-card").count()
    check("desktop: top-10 survivors rendered", cards == 10, f"{cards} cards")
    # Survivor-card stars are pinned to the card's top-right corner,
    # out of flow — they must never touch the rank at the top-left
    # (the old in-flow star could be shoved off the card's right edge
    # by a long name and land on the neighbouring card's rank).
    star_geo = page.evaluate("""() => [...document.querySelectorAll('.top-card')].map(c => {
      const card = c.getBoundingClientRect();
      const rank = c.querySelector('.rank').getBoundingClientRect();
      const star = c.querySelector('.fav-star').getBoundingClientRect();
      const pill = c.querySelector('.pill').getBoundingClientRect();
      const hit = (a, b) => !(a.right <= b.left || a.left >= b.right ||
                              a.bottom <= b.top || a.top >= b.bottom);
      return { rankHit: hit(star, rank), pillHit: hit(star, pill),
               inside: star.left >= card.left - 0.5 && star.right <= card.right + 0.5 &&
                       star.top >= card.top - 0.5 && star.bottom <= card.bottom + 0.5,
               corner: Math.abs(star.right - card.right) <= 24 &&
                       Math.abs(star.top - card.top) <= 16 };
    })""")
    check("top: survivor stars never overlap the rank",
          len(star_geo) == 10 and not any(g["rankHit"] for g in star_geo),
          f"{sum(g['rankHit'] for g in star_geo)} overlaps")
    check("top: survivor stars stay inside their card, clear of the pill",
          all(g["inside"] and not g["pillHit"] for g in star_geo))
    check("top: survivor stars sit in the top-right corner",
          all(g["corner"] for g in star_geo))
    status = page.locator("#status").inner_text()
    check("desktop: status line shows CoinGecko data", "CoinGecko" in status, status[:80])
    check("watchlist: section present on the homepage", page.locator("#watchlist").count() == 1)
    check("watchlist: empty state invites a first star",
          "No favorites yet" in page.locator("#watch-list").inner_text())
    page.screenshot(path=os.path.join(SHOTS, "home-desktop.png"))

    # Market lists: Top 100 (default tab) / Gainers / Losers.
    check("markets: 4 tabs present", page.locator(".tab").count() == 4)
    mrows = page.locator(".mkt-row").count()
    check("markets: Top 100 paginates at 20 rows per page", mrows == 20, f"{mrows} rows on page 1")
    # Pagination: indicator, disabled states, page turns, rank continuity.
    check("markets: pager visible for the 100-row list", page.locator("#mkt-pager").is_visible())
    pinfo1 = page.locator("#mkt-pageinfo").inner_text()
    check("markets: page indicator reads 'Page 1 of 5'", pinfo1.strip() == "Page 1 of 5", pinfo1.strip())
    check("markets: Back disabled on page 1", page.locator("#mkt-prev").is_disabled())
    check("markets: Next enabled on page 1", page.locator("#mkt-next").is_enabled())
    page1_first = page.locator(".mkt-row .tname").first.inner_text()
    page.click("#mkt-next")
    page.wait_for_timeout(400)
    pinfo2 = page.locator("#mkt-pageinfo").inner_text()
    page2_first = page.locator(".mkt-row .tname").first.inner_text()
    page2_rank = page.locator(".mkt-row .rank").first.inner_text()
    check("markets: Next advances to page 2 with different tokens",
          pinfo2.strip() == "Page 2 of 5" and page2_first != page1_first
          and page.locator(".mkt-row").count() == 20,
          f"{pinfo2.strip()} · {page1_first} -> {page2_first}")
    check("markets: ranks continue across pages (page 2 starts at 21)",
          page2_rank.strip() == "21", page2_rank.strip())
    page.click("#mkt-prev")
    page.wait_for_timeout(400)
    check("markets: Back returns to page 1",
          page.locator("#mkt-pageinfo").inner_text().strip() == "Page 1 of 5"
          and page.locator(".mkt-row .tname").first.inner_text() == page1_first)
    for _ in range(4):
        page.click("#mkt-next")
        page.wait_for_timeout(250)
    pinfo5 = page.locator("#mkt-pageinfo").inner_text()
    check("markets: last page is 'Page 5 of 5' with Next disabled",
          pinfo5.strip() == "Page 5 of 5" and page.locator("#mkt-next").is_disabled()
          and page.locator(".mkt-row").count() == 20, pinfo5.strip())
    for _ in range(4):
        page.click("#mkt-prev")
        page.wait_for_timeout(250)
    msub = page.locator("#markets-sub").inner_text()
    check("markets: Top 100 sub-label is honest about the tracked set",
          "market cap among the" in msub and "we track" in msub, msub[:90])
    first_top_name = page.locator(".mkt-row .tname").first.inner_text()
    page.locator(".mkt-row").first.click()
    page.wait_for_selector(".result-card", timeout=10000)
    page.wait_for_timeout(400)
    tapped_name = page.locator(".result-card .name").inner_text()
    check("markets: Top 100 row tap opens that token's check",
          tapped_name == first_top_name, f"{first_top_name} -> {tapped_name}")
    page.click('.tab[data-tab="gainers"]')
    grows = page.locator(".mkt-row").count()
    gfirst = page.locator(".mkt-row").first
    gbig = gfirst.locator(".mkt-big")
    check("markets: Gainers renders 15 rows", grows == 15, f"{grows} rows")
    check("markets: pager hides on a single-page list", page.locator("#mkt-pager").is_hidden())
    check("markets: top gainer is green with a + move and a 24h label",
          "up" in (gbig.get_attribute("class") or "") and gbig.inner_text().strip().startswith("+")
          and "24h" in gfirst.inner_text(), gfirst.inner_text().replace("\n", " · ")[:90])
    gsub = page.locator("#markets-sub").inner_text()
    check("markets: Gainers sub-label names 24h + tracked set",
          "24 hours" in gsub and "tracked Solana tokens" in gsub, gsub[:90])
    page.click('.tab[data-tab="losers"]')
    lrows = page.locator(".mkt-row").count()
    lbig = page.locator(".mkt-row .mkt-big").first
    check("markets: Losers renders 15 rows, top loser is red",
          lrows == 15 and "down" in (lbig.get_attribute("class") or ""), f"{lrows} rows")

    # New Listings tab: tokens ≤30 days on market (age = days since
    # atl_date, the score's own track-record basis), youngest first.
    page.click('.tab[data-tab="new"]')
    page.wait_for_timeout(400)
    def row_age(i):
        t = page.locator(".mkt-row .age-label").nth(i).inner_text().strip()
        return 0 if t == "today" else int(t.split("d on market")[0])
    nrows = page.locator(".mkt-row").count()
    check("markets: New tab renders its first page of 20 rows", nrows == 20, f"{nrows} rows")
    check("markets: New tab pager visible", page.locator("#mkt-pager").is_visible())
    nsub = page.locator("#markets-sub").inner_text()
    check("markets: New sub-label is honest about the age basis",
          "all-time low" in nsub and "we track" in nsub, nsub[:110])
    check("markets: New rows carry the 🆕 NEW badge",
          all("🆕 NEW" in page.locator(".mkt-row").nth(i).inner_text() for i in range(min(5, nrows))))
    ages_p1 = [row_age(i) for i in range(nrows)]
    check("markets: New page 1 is youngest-first, all ≤30d, youngest ≤5d",
          ages_p1 == sorted(ages_p1) and ages_p1[-1] <= 30 and ages_p1[0] <= 5,
          f"ages {ages_p1[0]}..{ages_p1[-1]}")
    total_pages = int(page.locator("#mkt-pageinfo").inner_text().split("of")[1])
    all_ages = list(ages_p1)
    for _ in range(total_pages - 1):
        page.click("#mkt-next")
        page.wait_for_timeout(300)
        all_ages += [row_age(i) for i in range(page.locator(".mkt-row").count())]
    check("markets: New list stays youngest-first across all pages",
          all_ages == sorted(all_ages), f"{len(all_ages)} rows over {total_pages} pages")
    check("markets: New total is the ≤30d set (66 in the current snapshot, ±drift)",
          60 <= len(all_ages) <= 72 and all(a <= 31 for a in all_ages), f"total={len(all_ages)}")
    check("markets: New last page disables Next", page.locator("#mkt-next").is_disabled())
    for _ in range(total_pages - 1):
        page.click("#mkt-prev")
        page.wait_for_timeout(250)
    # Two-line row layout (Ren's fix): line 1 = name + symbol with the
    # name given the flexible width; line 2 = 🆕 badge + the age label
    # in amber, directly under the name — the age no longer sits in the
    # right block squeezing names down to 1–2 characters.
    lay = page.evaluate("""() => {
      const row = document.querySelector('.mkt-row');
      const name = row.querySelector('.mkt-line1 .tname');
      const sym = row.querySelector('.mkt-line1 .tsym');
      const badge = row.querySelector('.mkt-sub .new-badge');
      const age = row.querySelector('.mkt-sub .age-label');
      const nr = name.getBoundingClientRect(), sr = sym.getBoundingClientRect();
      const br = badge.getBoundingClientRect(), ar = age.getBoundingClientRect();
      return { sym: sym.textContent.trim(),
               sameLine: Math.abs(sr.top - nr.top) <= 6,
               ageBelow: ar.top > nr.top + 4,
               badgeBesideAge: Math.abs(br.top - ar.top) <= 4,
               ageColor: getComputedStyle(age).color,
               theme: document.documentElement.dataset.theme };
    }""")
    check("markets: New row line 1 carries name + symbol on one line",
          bool(lay["sym"]) and lay["sameLine"], f"sym={lay['sym']}")
    check("markets: New age label sits on line 2 under the name, badge beside it",
          lay["ageBelow"] and lay["badgeBesideAge"])
    want_age = "rgb(251, 191, 36)" if lay["theme"] == "dark" else "rgb(217, 119, 6)"
    check("markets: New age label is yellow/amber for the theme",
          lay["ageColor"] == want_age, f"{lay['ageColor']} (theme={lay['theme']})")
    vis = page.evaluate("""() => [...document.querySelectorAll('.mkt-row .tname')]
      .map(el => ({ name: el.textContent.trim(),
                    cut: el.scrollWidth > el.clientWidth + 1 }))""")
    normal_cut = [v["name"] for v in vis if v["cut"] and len(v["name"]) <= 20]
    check("markets: New names of normal length (≤20 chars) are not ellipsized",
          not normal_cut, f"cut: {normal_cut}")
    nvis = sum(1 for v in vis if not v["cut"])
    check("markets: most New page-1 names render in full",
          nvis >= 15, f"{nvis}/{len(vis)} fully visible")
    list_w = page.evaluate(
        "document.querySelector('.mkt-list').getBoundingClientRect().width")
    check("markets: desktop list spans the full shared column so names fit",
          list_w > 700, f"list width {list_w:.0f}px")
    # Star from a New row (watchlist integration), then undo it — the
    # dedicated watchlist block below starts from an empty store.
    nfirst = page.locator(".mkt-row").first
    nid = nfirst.get_attribute("data-id")
    nfirst.locator(".fav-star").click()
    page.wait_for_timeout(300)
    check("markets: starring a New row adds it to the watchlist",
          any(e["id"] == nid for e in page.evaluate(
              "JSON.parse(localStorage.getItem('sc-watchlist') || '[]')")), f"starred={nid}")
    nfirst.locator(".fav-star").click()
    page.wait_for_timeout(300)
    check("markets: unstarring the New row empties the watchlist again",
          page.evaluate("JSON.parse(localStorage.getItem('sc-watchlist') || '[]')") == [])
    nname = page.locator(".mkt-row .tname").first.inner_text()
    page.locator(".mkt-row").first.click()
    page.wait_for_selector(".result-card", timeout=10000)
    page.wait_for_timeout(400)
    check("markets: New row tap opens that token's check",
          page.locator(".result-card .name").inner_text() == nname, nname)
    page.click('.tab[data-tab="top100"]')
    page.wait_for_selector(".mkt-row", timeout=10000)
    page.screenshot(path=os.path.join(SHOTS, "markets-desktop.png"), full_page=False)

    if THEME:
        applied = page.evaluate("document.documentElement.dataset.theme")
        check(f"theme[{THEME}]: data-theme applied on load", applied == THEME, f"data-theme={applied}")
        bg = page.evaluate("getComputedStyle(document.body).backgroundColor")
        want_bg = "rgb(13, 18, 32)" if THEME == "dark" else "rgb(255, 248, 238)"
        check(f"theme[{THEME}]: body background matches theme palette", bg == want_bg, bg)
        check(f"theme[{THEME}]: theme toggle visible", page.locator("#theme-toggle").is_visible())
        other = "light" if THEME == "dark" else "dark"
        page.click("#theme-toggle")
        flipped = page.evaluate("document.documentElement.dataset.theme")
        check(f"theme[{THEME}]: toggle flips to {other}", flipped == other, f"data-theme={flipped}")
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".top-card", timeout=20000)
        persisted = page.evaluate("document.documentElement.dataset.theme")
        check(f"theme[{THEME}]: choice persists across reload", persisted == other, f"data-theme={persisted}")
        page.click("#theme-toggle")
        back = page.evaluate("document.documentElement.dataset.theme")
        check(f"theme[{THEME}]: toggle flips back to {THEME}", back == THEME, f"data-theme={back}")
        page.screenshot(path=os.path.join(SHOTS, f"theme-{THEME}-desktop.png"))

    # Search ZEREBRO via the suggestion list.
    page.fill("#search", "ZEREBRO")
    page.wait_for_selector("#suggest button", timeout=10000)
    page.locator("#suggest button").first.click()
    page.wait_for_selector(".result-card", timeout=10000)
    page.wait_for_timeout(1400)  # gauge count-up animation
    verdict = page.locator(".verdict").inner_text()
    num = page.locator("#gauge-num").text_content()
    check("desktop: ZEREBRO result card", "Built to last" in verdict, verdict.strip())
    check("desktop: gauge animated to final score", num.strip() not in ("", "0"), f"gauge={num}")
    signals = page.locator(".signal").count()
    check("desktop: 5 plain-language signals", signals == 5, f"{signals} signals")

    # Page layout: ONE shared width top to bottom. The outer boxes
    # (hero / main / footer) must be identical, and every section's
    # content block (search box, result, watchlist, survivors,
    # Explore, how) must share the same left edge and width — the
    # Explore section no longer breaks out wider than the rest.
    align = page.evaluate("""() => {
      const box = s => { const r = document.querySelector(s).getBoundingClientRect();
        return { x: r.x, w: r.width }; };
      return { outer: { hero: box('.hero'), main: box('main'), footer: box('footer') },
               inner: { search: box('.search-box'), result: box('#result'),
                        watch: box('#watchlist'), top: box('section.top'),
                        markets: box('.markets'), how: box('.how') } };
    }""")
    def _same(boxes):
        xs = [b["x"] for b in boxes.values()]
        ws = [b["w"] for b in boxes.values()]
        return max(xs) - min(xs) <= 1.5 and max(ws) - min(ws) <= 1.5
    check("layout: hero/main/footer share one outer width and left edge",
          _same(align["outer"]),
          " · ".join(f"{k} x={v['x']:.0f} w={v['w']:.0f}" for k, v in align["outer"].items()))
    check("layout: every section's content aligns (no Explore breakout)",
          _same(align["inner"]),
          " · ".join(f"{k} x={v['x']:.0f} w={v['w']:.0f}" for k, v in align["inner"].items()))
    page.screenshot(path=os.path.join(SHOTS, "home-fullpage-desktop.png"), full_page=True)

    # Price chart: OHLC is route-mocked with fixture candles (no egress
    # to api.coingecko.com from this sandbox). 24H fixture = 48 candles.
    check("chart: section present with 'Price chart' heading",
          page.locator("#price-chart").count() == 1
          and "Price chart" in page.locator("#price-chart h3").inner_text())
    check("chart: canvas present", page.locator("#chart-canvas").count() == 1)
    page.wait_for_function(
        "document.querySelector('#chart-canvas') && document.querySelector('#chart-canvas').dataset.candles",
        timeout=15000)
    candles = page.evaluate("document.querySelector('#chart-canvas').dataset.candles")
    check("chart: 24H draws all 48 fixture candles", candles == "48", f"candles={candles}")
    px = page.evaluate("""() => {
      const cv = document.querySelector('#chart-canvas');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let green = 0, red = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
        if (a > 200 && g > 100 && g > r + 25 && g > b + 25) green++;
        if (a > 200 && r > 100 && r > g + 25 && r > b + 25) red++;
      }
      return { green, red };
    }""")
    check("chart: canvas actually paints green and red candles",
          px["green"] > 20 and px["red"] > 20, f"green={px['green']} red={px['red']}")
    seen_mark = len(ohlc_days_seen)
    page.click('.range-pill[data-days="7"]')
    page.wait_for_function(
        "document.querySelector('#chart-canvas').dataset.days === '7'", timeout=15000)
    c7 = page.evaluate("document.querySelector('#chart-canvas').dataset.candles")
    check("chart: 7D toggle requests days=7 and draws its 42 candles",
          c7 == "42" and "7" in ohlc_days_seen[seen_mark:], f"candles={c7}")
    n_1d = ohlc_days_seen.count("1")
    page.click('.range-pill[data-days="1"]')
    page.wait_for_function(
        "document.querySelector('#chart-canvas').dataset.days === '1'", timeout=15000)
    check("chart: returning to 24H is served from cache (no refetch)",
          ohlc_days_seen.count("1") == n_1d, f"days=1 requests={ohlc_days_seen.count('1')}")
    page.click('.range-pill[data-days="30"]')
    page.wait_for_function(
        "document.querySelector('#chart-canvas').dataset.days === '30'", timeout=15000)
    c30 = page.evaluate("document.querySelector('#chart-canvas').dataset.candles")
    check("chart: 30D toggle draws its 180 candles", c30 == "180", f"candles={c30}")
    page.click('.range-pill[data-days="1"]')
    page.wait_for_function(
        "document.querySelector('#chart-canvas').dataset.days === '1'", timeout=15000)
    page.screenshot(path=os.path.join(SHOTS, "result-chart-desktop.png"), full_page=True)

    # Social Pulse: real enriched data for ZEREBRO.
    pulse = page.locator(".social")
    check("desktop: Social Pulse panel present", pulse.count() == 1)
    ptxt = pulse.inner_text()
    check("desktop: Social Pulse shows real X handle", "@0xzerebro" in ptxt, ptxt.replace("\n", " · ")[:110])
    chip = page.locator(".social-chip")
    chip_txt = chip.inner_text() if chip.count() else ""
    check("desktop: Social Pulse verdict chip", any(w in chip_txt for w in ("Alive", "Quiet", "Ghost town")), chip_txt.strip())
    check("desktop: Social Pulse trend is honest (tracking just started)",
          "Trend tracking just started" in ptxt or "% followers over" in ptxt, "")
    page.screenshot(path=os.path.join(SHOTS_LIVE, "social-pulse-desktop.png"), full_page=True)
    page.screenshot(path=os.path.join(SHOTS, "result-zerebro-desktop.png"), full_page=True)
    if THEME:
        page.screenshot(path=os.path.join(SHOTS, f"theme-{THEME}-result-desktop.png"), full_page=True)

    # Share: the anchor href is a direct "Share on X" intent link carrying
    # the encoded verdict post (kept for no-JS use), but the click handler
    # runs the device-gated flow: Web Share API with the PNG attached on
    # mobile only, intent + auto-download + attach hint everywhere else
    # (desktop included, even when canShare({files}) is true). The
    # branches are exercised on stubbed pages further below.
    href = page.locator("#share-x").get_attribute("href") or ""
    check("share: primary action is an X intent link",
          href.startswith("https://x.com/intent/post?text="), href[:64])
    check("share: line 1 is cashtag only (no name, no parens)",
          "%E2%9C%85%20I%20checked%20%24ZEREBRO%20on%20Survival%20Check%3A" in href
          and "(%24" not in href and "Zerebro%20(" not in href,
          href.split("%0A")[0][:80] if href else "missing")
    check("share: href carries encoded verdict",
          "Built%20to%20last" in href, "")
    check("share: href carries encoded score + app URL",
          "%2F100" in href and "https%3A%2F%2Fsurvival-check.pages.dev" in href, "")
    check("share: href carries encoded Socials line with @handle",
          "Socials%3A" in href and "%400xzerebro" in href,
          next((p for p in href.split("%0A") if p.startswith("Socials")), "missing"))
    check("share: old copy-text box is gone", page.locator("#share-text").count() == 0)
    check("share: footer disclaimer line removed (280-char fit)",
          "financial%20advice" not in href and "Data%3A%20CoinGecko" not in href, "")
    check("share: text starts with green check ✅, lifebuoy gone",
          "%E2%9C%85%20I%20checked" in href and "%F0%9F%9B%9F" not in href, href[:48])
    check("share: symbol carries $ cashtag",
          "%24ZEREBRO" in href, next((p for p in href.split("%0A") if "ZEREBRO" in p), "missing"))
    with page.expect_download(timeout=15000) as dl:
        page.click("#save-card")
    download = dl.value
    png_path = os.path.join(SHOTS, "share-card-zerebro.png")
    download.save_as(png_path)
    size = os.path.getsize(png_path)
    check("share: PNG card downloaded via save button", size > 10000, f"{download.suggested_filename} {size} bytes")
    # The card avatar must be the token's real logo (orange fixture),
    # not the letter badge: sample the avatar centre of the PNG.
    centre = png_pixel(page, png_path, 150, 150)
    check("share: card avatar is the real token logo, not a letter",
          tuple(centre) == LOGO_RGB, f"centre pixel {centre}")
    cors_reqs = [u for u in logo_requests if "sc-cors=1" in u]
    check("share: canvas logo load is cache-busted on the CORS host",
          bool(cors_reqs) and all("coin-images.coingecko.com" in u for u in cors_reqs),
          cors_reqs[-1][:90] if cors_reqs else "no sc-cors request seen")
    page.wait_for_selector("#card-slot canvas", timeout=15000)
    page.locator("#card-slot canvas").screenshot(
        path=os.path.join(SHOTS, "share-card-logo.png"))
    page.screenshot(path=os.path.join(SHOTS, "result-share-desktop.png"), full_page=True)

    # Share-flow branches, on throwaway pages with the share APIs stubbed
    # before load (headless Chrome has no real share sheet). The flow is
    # device-gated (2026-12-08 regression fix): Web Share is mobile-only,
    # because desktop Chrome reports canShare({files}) === true but its
    # OS sheet has no X target.
    #  A) simulated MOBILE (mobile UA + coarse pointer) + canShare true
    #     -> navigator.share receives PNG + text; intent must NOT fire.
    #  B) simulated DESKTOP (coarse pointer false) + canShare TRUE
    #     -> fallback anyway: X intent opened, PNG auto-downloaded,
    #     attach hint shown, navigator.share never called.
    SHARE_STUB = """
      window.__shareCalls = [];
      window.__openedUrls = [];
      try { window.open = function (url) { window.__openedUrls.push(String(url)); return null; }; } catch (e) {}
    """
    def MM_STUB(coarse):
        # Pin matchMedia('(pointer: coarse)') so the device gate is
        # deterministic in headless Chrome; other queries delegate.
        return """
      try {
        var __origMM = window.matchMedia ? window.matchMedia.bind(window) : null;
        window.matchMedia = function (q) {
          if (String(q).indexOf('pointer') !== -1) {
            return { matches: %s, media: String(q), onchange: null,
              addEventListener: function () {}, removeEventListener: function () {},
              addListener: function () {}, removeListener: function () {},
              dispatchEvent: function () { return false; } };
          }
          return __origMM ? __origMM(q) : { matches: false, media: String(q), onchange: null,
            addEventListener: function () {}, removeEventListener: function () {},
            addListener: function () {}, removeListener: function () {} };
        };
      } catch (e) {}
    """ % ("true" if coarse else "false")
    def open_result_page(p):
        preset_theme(p)
        p.goto(BASE, wait_until="networkidle")
        p.wait_for_selector(".top-card", timeout=20000)
        p.fill("#search", "ZEREBRO")
        p.wait_for_selector("#suggest button", timeout=10000)
        p.locator("#suggest button").first.click()
        p.wait_for_selector(".result-card", timeout=10000)

    spage = browser.new_page(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                   "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
    mock_ohlc(spage)
    spage.add_init_script(SHARE_STUB + MM_STUB(True) + """
      try {
        Object.defineProperty(navigator, 'share', { configurable: true,
          value: async function (data) {
            window.__shareCalls.push({
              fileCount: data.files ? data.files.length : 0,
              fileType: data.files && data.files[0] ? data.files[0].type : '',
              fileName: data.files && data.files[0] ? data.files[0].name : '',
              text: data.text || ''
            });
          } });
        Object.defineProperty(navigator, 'canShare', { configurable: true,
          value: function (data) { return !!(data && data.files && data.files.length); } });
      } catch (e) {}
    """)
    open_result_page(spage)
    spage.click("#share-x")
    spage.wait_for_function("window.__shareCalls.length === 1", timeout=20000)
    call = spage.evaluate("window.__shareCalls[0]")
    check("shareflow[mobile]: Web Share branch sends exactly one PNG file",
          call["fileCount"] == 1 and call["fileType"] == "image/png"
          and call["fileName"].startswith("survival-check-zerebro-") and call["fileName"].endswith(".png"),
          f"{call['fileName']} {call['fileType']}")
    check("shareflow[mobile]: Web Share branch carries the verdict text",
          "I checked $ZEREBRO" in call["text"] and "/100" in call["text"],
          call["text"].split("\n")[0][:70])
    check("shareflow[mobile]: Web Share branch does NOT open the intent fallback",
          spage.evaluate("window.__openedUrls.length") == 0
          and spage.locator("#share-fallback-hint").is_hidden())
    spage.close()

    # Desktop regression case: canShare({files}) is TRUE (real desktop
    # Chrome behaviour) and navigator.share exists — the flow must still
    # take the desktop path because the device is not mobile. Desktop
    # path (2026-12-11): copy the card PNG to the clipboard, then open
    # the X intent; Ctrl+V in the composer attaches the image. No
    # auto-download when the clipboard write succeeds.
    CLIP_STUB_OK = """
      window.__clipboardCalls = [];
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true,
          value: { write: async function (items) {
            window.__clipboardCalls.push({
              count: items.length,
              types: items[0] ? items[0].types : []
            });
          } } });
      } catch (e) {}
    """
    CLIP_STUB_FAIL = """
      window.__clipboardCalls = [];
      try {
        Object.defineProperty(navigator, 'clipboard', { configurable: true,
          value: { write: async function (items) {
            window.__clipboardCalls.push({ count: items.length });
            throw new Error('clipboard denied (stub)');
          } } });
      } catch (e) {}
    """
    DESKTOP_SHARE_STUB = """
      try {
        Object.defineProperty(navigator, 'share', { configurable: true,
          value: async function (data) {
            window.__shareCalls.push({ fileCount: data.files ? data.files.length : 0 });
          } });
        Object.defineProperty(navigator, 'canShare', { configurable: true,
          value: function (data) { return !!(data && data.files && data.files.length); } });
      } catch (e) {}
    """
    fpage = browser.new_page(viewport={"width": 1280, "height": 800})
    mock_ohlc(fpage)
    mock_logo(fpage)
    fpage.add_init_script(SHARE_STUB + MM_STUB(False) + DESKTOP_SHARE_STUB + CLIP_STUB_OK)
    fdownloads = []
    fpage.on("download", lambda d: fdownloads.append(d.suggested_filename))
    open_result_page(fpage)
    fpage.click("#share-x")
    fpage.wait_for_selector("#share-fallback-hint:visible", timeout=20000)
    clips = fpage.evaluate("window.__clipboardCalls")
    check("shareflow[desktop]: card PNG copied to clipboard as image/png",
          len(clips) == 1 and clips[0]["count"] == 1
          and "image/png" in clips[0]["types"], str(clips))
    opened = fpage.evaluate("window.__openedUrls")
    check("shareflow[desktop]: fallback opens the X intent",
          len(opened) == 1 and opened[0].startswith("https://x.com/intent/post?text="),
          opened[0][:64] if opened else "none")
    fhint = fpage.locator("#share-fallback-hint").inner_text()
    check("shareflow[desktop]: hint says press Ctrl+V (no tofu emoji)",
          "Card image copied" in fhint and "Ctrl+V" in fhint
          and "🖼" not in fhint, fhint.strip()[:80])
    fpage.wait_for_timeout(500)
    check("shareflow[desktop]: no auto-download when clipboard copy succeeds",
          fdownloads == [], str(fdownloads))
    check("shareflow[desktop]: OS share sheet is never invoked on desktop",
          fpage.evaluate("window.__shareCalls.length") == 0)
    fpage.close()

    # Desktop clipboard-failure case: clipboard.write rejects, so the
    # flow must fall back to auto-downloading the PNG + saved hint.
    gpage = browser.new_page(viewport={"width": 1280, "height": 800})
    mock_ohlc(gpage)
    mock_logo(gpage)
    gpage.add_init_script(SHARE_STUB + MM_STUB(False) + DESKTOP_SHARE_STUB + CLIP_STUB_FAIL)
    open_result_page(gpage)
    with gpage.expect_download(timeout=20000) as gdl:
        gpage.click("#share-x")
    gname = gdl.value.suggested_filename
    check("shareflow[desktop]: clipboard failure falls back to PNG download",
          gname.startswith("survival-check-zerebro-") and gname.endswith(".png"), gname)
    gopened = gpage.evaluate("window.__openedUrls")
    check("shareflow[desktop]: clipboard failure still opens the X intent",
          len(gopened) == 1 and gopened[0].startswith("https://x.com/intent/post?text="),
          gopened[0][:64] if gopened else "none")
    gpage.wait_for_selector("#share-fallback-hint:visible", timeout=5000)
    ghint = gpage.locator("#share-fallback-hint").inner_text()
    check("shareflow[desktop]: fallback hint says attach the saved image (no tofu emoji)",
          "Card image saved" in ghint and "tap the image icon" in ghint
          and "🖼" not in ghint, ghint.strip()[:80])
    check("shareflow[desktop]: clipboard was attempted before the fallback",
          gpage.evaluate("window.__clipboardCalls.length") == 1)
    gpage.close()

    # Logo failure path: every logo request aborts, so the card must
    # fall back to the letter badge AND still download as a PNG.
    lpage = browser.new_page(viewport={"width": 1280, "height": 800})
    mock_ohlc(lpage)
    mock_logo(lpage, fail=True)
    lpage.on("pageerror", lambda e: errors.append("logofail: " + str(e)))
    open_result_page(lpage)
    lpage.wait_for_selector("#card-slot canvas", timeout=20000)
    lpage.locator("#card-slot canvas").screenshot(
        path=os.path.join(SHOTS, "share-card-fallback.png"))
    with lpage.expect_download(timeout=20000) as ldl:
        lpage.click("#save-card")
    fb_path = os.path.join(SHOTS, "share-card-fallback-download.png")
    ldl.value.save_as(fb_path)
    # Avatar ring interior off-centre (clear of the letter glyph) is
    # the verdict-green letter badge, not the orange logo fixture.
    badge = png_pixel(lpage, fb_path, 118, 118)
    check("share: logo failure falls back to letter badge, card still downloads",
          os.path.getsize(fb_path) > 10000 and tuple(badge) != LOGO_RGB
          and badge[1] > badge[0] and badge[1] > badge[2],
          f"badge pixel {badge}, {os.path.getsize(fb_path)} bytes")
    lpage.close()

    # Chart failure path: every OHLC request is aborted, so the chart
    # must degrade to its quiet unavailable note while the rest of the
    # result card (verdict, signals) renders untouched.
    cpage = browser.new_page(viewport={"width": 1280, "height": 800})
    mock_ohlc(cpage, fail=True)
    cpage.on("pageerror", lambda e: errors.append("chartfail: " + str(e)))
    open_result_page(cpage)
    cpage.wait_for_function(
        "document.querySelector('#chart-msg') && "
        "document.querySelector('#chart-msg').textContent.includes('unavailable')",
        timeout=15000)
    cmsg = cpage.locator("#chart-msg").inner_text()
    check("chart: failure shows 'Chart unavailable right now' in the chart box",
          "Chart unavailable right now" in cmsg, cmsg.strip())
    check("chart: failure leaves the result card intact",
          len(cpage.locator(".verdict").inner_text().strip()) > 0
          and cpage.locator(".signal").count() == 5)
    cpage.close()

    # Share-card preview: the same card, rendered inline under the share
    # area for the currently checked token (ZEREBRO at this point).
    page.wait_for_selector("#card-slot canvas", timeout=15000)
    pv = page.locator("#card-slot canvas")
    check("preview: share card renders inline", pv.count() == 1 and pv.is_visible())
    pv_box = pv.bounding_box()
    card_box = page.locator(".result-card").bounding_box()
    check("preview: canvas scales to the card width",
          pv_box and card_box and pv_box["width"] <= card_box["width"] + 1,
          f"canvas {pv_box['width']:.0f}px vs card {card_box['width']:.0f}px" if pv_box and card_box else "no box")
    page.screenshot(path=os.path.join(SHOTS, "result-preview-desktop.png"), full_page=True)

    # Contract address row: ZEREBRO carries a verified mint in the
    # snapshot, so its result (still on screen) must show the truncated
    # CA, a working Copy button, and the Jupiter deep link.
    if MINT_ADDR:
        check("ca: CA row present for a token with a mint", page.locator(".ca-row").count() == 1)
        ca_txt = page.locator(".ca-addr").inner_text()
        want = MINT_ADDR[:6] + "…" + MINT_ADDR[-4:]
        check("ca: address is truncated (head…tail)", ca_txt.strip() == want, ca_txt.strip())
        jup = page.locator(".ca-buy").get_attribute("href") or ""
        check("ca: Buy on Jupiter deep-links SOL -> mint on jup.ag",
              jup == f"https://jup.ag/swap/SOL-{MINT_ADDR}", jup[:60])
        page.click("#copy-ca")
        page.wait_for_timeout(300)
        copied_label = page.locator("#copy-ca").inner_text()
        check("ca: Copy button confirms with a Copied state", "Copied" in copied_label, copied_label.strip())
    else:
        check("ca: CA row present for a token with a mint", False, "no mint found in snapshot")

    # No-data state: a snapshot token with no social data at all.
    if NO_DATA_NAME:
        page.fill("#search", NO_DATA_NAME)
        page.keyboard.press("Enter")
        page.wait_for_selector(".result-card", timeout=15000)
        page.wait_for_timeout(1200)
        ntxt = page.locator(".social").inner_text()
        check("desktop: no-data state renders cleanly",
              "No social data found for this token" in ntxt and page.locator(".social-chip").count() == 0,
              f"token={NO_DATA_NAME}")
    else:
        check("desktop: no-data state renders cleanly", False, "no no-social token found in snapshot")

    # No-mint token: the CA row must stay hidden rather than guess.
    if NO_MINT_NAME:
        page.fill("#search", NO_MINT_NAME)
        page.keyboard.press("Enter")
        page.wait_for_selector(".result-card", timeout=15000)
        page.wait_for_timeout(1200)
        check("ca: CA row hidden for a token with no mint on record",
              page.locator(".ca-row").count() == 0, f"token={NO_MINT_NAME}")
    else:
        check("ca: CA row hidden for a token with no mint on record", True,
              "skipped — every snapshot token has a mint")

    # Tap the 2nd top-survivor card -> result updates.
    first_name = page.locator(".result-card .name").inner_text()
    page.locator(".top-card").nth(1).click()
    page.wait_for_timeout(1200)
    second_name = page.locator(".result-card .name").inner_text()
    check("desktop: top-10 tap swaps result card", first_name != second_name, f"{first_name} -> {second_name}")
    page.wait_for_function(
        "document.querySelector('#chart-canvas') && document.querySelector('#chart-canvas').dataset.candles",
        timeout=15000)
    tap_candles = page.evaluate("document.querySelector('#chart-canvas').dataset.candles")
    check("chart: renders for a top-10 tap result too, not only search",
          int(tap_candles) > 0, f"candles={tap_candles}")

    # Watchlist: star ZEREBRO from its result card, star a market row
    # (which must NOT open that token's check), then reload + unstar.
    def star_text(sel):
        return page.evaluate(
            f"(document.querySelector({json.dumps(sel)}) || {{}}).textContent?.trim()")
    page.fill("#search", "ZEREBRO")
    page.wait_for_selector("#suggest button", timeout=10000)
    page.locator("#suggest button").first.click()
    page.wait_for_selector(".result-card", timeout=10000)
    page.wait_for_timeout(1400)  # gauge count-up animation
    zscore = int(page.locator("#gauge-num").text_content().strip())
    check("watchlist: result-card star starts empty", star_text("#fav-btn") == "☆",
          f"star={star_text('#fav-btn')}")
    page.click("#fav-btn")
    page.wait_for_timeout(300)
    check("watchlist: result-card star fills on tap", star_text("#fav-btn") == "⭐")
    stored = page.evaluate("JSON.parse(localStorage.getItem('sc-watchlist') || '[]')")
    check("watchlist: entry persisted with add-time score, verdict and timestamp",
          len(stored) == 1 and stored[0]["id"] == "zerebro" and stored[0]["score"] == zscore
          and bool(stored[0]["verdict"]) and stored[0]["addedAt"] > 0,
          json.dumps(stored)[:130])
    wrow = page.locator('#watch-list .wl-row[data-id="zerebro"]')
    wrow_txt = wrow.first.inner_text() if wrow.count() else ""
    check("watchlist: row appears showing the current score",
          wrow.count() == 1 and str(zscore) in wrow_txt)
    check("watchlist: delta reads '— unchanged' while the score has not moved",
          "— unchanged" in wrow_txt, wrow_txt.replace("\n", " · ")[:120])
    check("watchlist: top-10 star syncs with the card star",
          star_text('.top-card[data-id="zerebro"] .fav-star') == "⭐")
    mrow0 = page.locator(".mkt-row").first
    mid = mrow0.get_attribute("data-id")
    mrow0.locator(".fav-star").click()
    page.wait_for_timeout(300)
    stored2 = page.evaluate("JSON.parse(localStorage.getItem('sc-watchlist') || '[]')")
    check("watchlist: starring a market row adds it WITHOUT opening its check",
          any(e["id"] == mid for e in stored2)
          and page.locator(".result-card .name").inner_text() == "Zerebro",
          f"starred={mid}")
    check("watchlist: two rows after two stars", page.locator("#watch-list .wl-row").count() == 2)
    page.locator("#watchlist").screenshot(path=os.path.join(SHOTS, "watchlist-desktop.png"))
    page.reload(wait_until="networkidle")
    page.wait_for_selector(".top-card", timeout=20000)
    page.wait_for_selector("#watch-list .wl-row", timeout=10000)
    check("watchlist: favorites survive a page reload",
          page.locator("#watch-list .wl-row").count() == 2)
    check("watchlist: star state survives reload in the lists",
          star_text('.top-card[data-id="zerebro"] .fav-star') == "⭐")
    page.locator('#watch-list .wl-row[data-id="zerebro"] .fav-star').click()
    page.wait_for_timeout(300)
    check("watchlist: unstar on the row removes it and unsyncs the list star",
          page.locator("#watch-list .wl-row").count() == 1
          and star_text('.top-card[data-id="zerebro"] .fav-star') == "☆")
    page.locator("#watch-list .wl-row .fav-star").first.click()
    page.wait_for_timeout(300)
    check("watchlist: removing the last favorite restores the empty state",
          page.locator("#watch-list .wl-row").count() == 0
          and "No favorites yet" in page.locator("#watch-list").inner_text())
    page.close()

    # Watchlist, seeded pages: deterministic localStorage fixtures for
    # the delta math, the stale-token path and the 50-entry cap.
    def seed_page(entries, tag):
        p = browser.new_page(viewport={"width": 1280, "height": 800})
        mock_ohlc(p)
        preset_theme(p)
        p.on("pageerror", lambda e: errors.append(tag + ": " + str(e)))
        p.add_init_script(
            "try { localStorage.setItem('sc-watchlist', "
            + json.dumps(json.dumps(entries)) + "); } catch (e) {}")
        p.goto(BASE, wait_until="networkidle")
        p.wait_for_selector(".top-card", timeout=20000)
        p.wait_for_timeout(600)  # let any live-refresh re-render settle
        return p

    # Delta math: ZEREBRO stored at 0 -> delta must be +current (up,
    # green); MOODENG stored at 100 -> delta must be current-100
    # (down, red). Current scores are read from the rows themselves in
    # a single DOM snapshot, so the math is checked against whatever
    # the app computed.
    dpage = seed_page([
        {"id": "zerebro", "symbol": "ZEREBRO", "name": "Zerebro", "image": "",
         "score": 0, "verdict": "Critical", "addedAt": 1730000000000},
        {"id": "moo-deng", "symbol": "MOODENG", "name": "Moo Deng", "image": "",
         "score": 100, "verdict": "Established survivor", "addedAt": 1730000001000},
    ], "watchlist-delta")
    dpage.wait_for_selector("#watch-list .wl-row", timeout=10000)
    def row_data(p, sel):
        return p.evaluate("""sel => {
          const el = document.querySelector(sel); if (!el) return null;
          const q = s => (el.querySelector(s) || {}).textContent?.trim();
          return { score: q('.wl-score'), delta: q('.wl-delta'),
                   cls: (el.querySelector('.wl-delta') || {}).className || '' };
        }""", sel)
    zd = row_data(dpage, '#watch-list .wl-row[data-id="zerebro"]')
    check("watchlist: delta = current - score-at-add (up, green)",
          zd and int(zd["score"]) > 0 and zd["delta"] == f"↑ +{zd['score']} since added"
          and "up" in zd["cls"], f"{zd}")
    md = row_data(dpage, '#watch-list .wl-row[data-id="moo-deng"]')
    check("watchlist: delta = current - score-at-add (down, red)",
          md and int(md["score"]) < 100 and md["delta"] == f"↓ -{100 - int(md['score'])} since added"
          and "down" in md["cls"], f"{md}")
    dpage.locator('#watch-list .wl-row[data-id="zerebro"]').click()
    dpage.wait_for_selector(".result-card", timeout=10000)
    check("watchlist: row tap opens that token's check",
          dpage.locator(".result-card .name").inner_text() == "Zerebro")
    dpage.wait_for_function(
        "document.querySelector('#chart-canvas') && document.querySelector('#chart-canvas').dataset.candles",
        timeout=15000)
    check("watchlist: check opened from a row includes the price chart",
          int(dpage.evaluate("document.querySelector('#chart-canvas').dataset.candles")) > 0)
    dpage.close()

    # Stale token: favorited, then gone from the data. The row must
    # stay, showing the last known score + a "not in current data"
    # note, and tapping it must not open a bogus check.
    gpage = seed_page([
        {"id": "no-such-token-xyz", "symbol": "GHOST", "name": "Ghost Token", "image": "",
         "score": 42, "verdict": "Fragile", "addedAt": 1730000000000},
    ], "watchlist-stale")
    gpage.wait_for_selector("#watch-list .wl-row", timeout=10000)
    grow = gpage.locator('#watch-list .wl-row[data-id="no-such-token-xyz"]')
    gtxt = grow.inner_text()
    check("watchlist: missing token stays listed with last known score + note",
          grow.count() == 1 and "42" in gtxt and "not in current data" in gtxt.lower(),
          gtxt.replace("\n", " · ")[:120])
    grow.click()
    gpage.wait_for_timeout(600)
    check("watchlist: tapping a stale row opens no bogus check",
          gpage.locator(".result-card").count() == 0)
    # Un-starring a stale row must still work (its token is not in the index).
    grow.locator(".fav-star").click()
    gpage.wait_for_timeout(300)
    check("watchlist: stale row can still be unstarred",
          gpage.locator("#watch-list .wl-row").count() == 0)
    gpage.close()

    # Cap: 50 seeded entries; starring a 51st must be refused with a toast.
    cap_entries = [{"id": f"fake-token-{i}", "symbol": f"F{i}", "name": f"Fake {i}",
                    "image": "", "score": 10, "verdict": "Critical",
                    "addedAt": 1730000000000 + i} for i in range(50)]
    cppage = seed_page(cap_entries, "watchlist-cap")
    cppage.wait_for_selector("#watch-list .wl-row", timeout=10000)
    check("watchlist: a full seeded list renders all 50 rows",
          cppage.locator("#watch-list .wl-row").count() == 50)
    open_result_page(cppage)
    cppage.click("#fav-btn")
    cppage.wait_for_timeout(400)
    after = cppage.evaluate("JSON.parse(localStorage.getItem('sc-watchlist') || '[]')")
    check("watchlist: cap of 50 refuses a 51st favorite",
          len(after) == 50 and not any(e["id"] == "zerebro" for e in after),
          f"count={len(after)}")
    toast_txt = cppage.evaluate("(document.querySelector('.toast') || {}).textContent || ''")
    check("watchlist: cap explains itself with a toast", "full" in toast_txt.lower(), toast_txt[:70])
    cppage.close()

    # ---------- Mobile 390px ----------
    mob = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    mock_ohlc(mob)
    preset_theme(mob)
    mob.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
    mob.goto(BASE, wait_until="networkidle")
    mob.wait_for_selector(".top-card", timeout=20000)
    overflow = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no horizontal overflow at 390px", overflow)
    mob.screenshot(path=os.path.join(SHOTS, "home-mobile.png"))
    if THEME:
        mt = mob.evaluate("document.documentElement.dataset.theme")
        check(f"theme[{THEME}]: mobile uses the same theme", mt == THEME, f"data-theme={mt}")
        check(f"theme[{THEME}]: mobile toggle reachable", mob.locator("#theme-toggle").is_visible())
        mob.screenshot(path=os.path.join(SHOTS, f"theme-{THEME}-mobile.png"))
    # Market lists on mobile: tabs fit and lists render without overflow.
    mob.click('.tab[data-tab="gainers"]')
    mob.wait_for_timeout(300)
    check("mobile: Gainers renders 15 rows", mob.locator(".mkt-row").count() == 15)
    mo = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with Gainers rendered at 390px", mo)
    mob.screenshot(path=os.path.join(SHOTS, "markets-mobile.png"), full_page=True)
    mob.click('.tab[data-tab="top100"]')
    mob.wait_for_timeout(300)
    check("mobile: Top 100 paginates at 20 rows", mob.locator(".mkt-row").count() == 20)
    check("mobile: pager visible with 'Page 1 of 5'",
          mob.locator("#mkt-pager").is_visible()
          and mob.locator("#mkt-pageinfo").inner_text().strip() == "Page 1 of 5")
    mo2 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with Top 100 + pager rendered at 390px", mo2)
    mob.click('.tab[data-tab="new"]')
    mob.wait_for_timeout(300)
    check("mobile: New tab renders 20 rows with the 🆕 badge",
          mob.locator(".mkt-row").count() == 20
          and "🆕 NEW" in mob.locator(".mkt-row").first.inner_text())
    mo3 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with the New tab at 390px", mo3)
    mlay = mob.evaluate("""() => {
      const row = document.querySelector('.mkt-row');
      const name = row.querySelector('.mkt-line1 .tname');
      const age = row.querySelector('.mkt-sub .age-label');
      const cut = [...document.querySelectorAll('.mkt-row .tname')]
        .filter(el => el.textContent.trim().length <= 12
          && el.scrollWidth > el.clientWidth + 1)
        .map(el => el.textContent.trim());
      return { ageBelow: age.getBoundingClientRect().top
                 > name.getBoundingClientRect().top + 4,
               ageColor: getComputedStyle(age).color, cut };
    }""")
    check("mobile: New age label sits under the name in amber",
          mlay["ageBelow"] and mlay["ageColor"] in ("rgb(217, 119, 6)", "rgb(251, 191, 36)"),
          mlay["ageColor"])
    check("mobile: short New names (≤12 chars) are not ellipsized",
          not mlay["cut"], f"cut: {mlay['cut']}")
    mob.click('.tab[data-tab="top100"]')
    mob.wait_for_timeout(300)
    mob.fill("#search", "moodeng")
    mob.keyboard.press("Enter")
    mob.wait_for_selector(".result-card", timeout=15000)
    mob.wait_for_timeout(1400)
    mverdict = mob.locator(".verdict").inner_text()
    check("mobile: lowercase search 'moodeng' works", len(mverdict.strip()) > 0, mverdict.strip())
    mob.wait_for_function(
        "document.querySelector('#chart-canvas') && document.querySelector('#chart-canvas').dataset.candles",
        timeout=15000)
    mcandles = mob.evaluate("document.querySelector('#chart-canvas').dataset.candles")
    check("mobile: price chart renders candles for MOODENG", mcandles == "48", f"candles={mcandles}")
    movf = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with the chart rendered at 390px", movf)
    mob.screenshot(path=os.path.join(SHOTS, "result-moodeng-mobile.png"), full_page=True)
    if THEME:
        mob.screenshot(path=os.path.join(SHOTS, f"theme-{THEME}-result-mobile.png"), full_page=True)
    mpulse = mob.locator(".social")
    check("mobile: Social Pulse present with handle",
          mpulse.count() == 1 and "@" in mpulse.inner_text(), mpulse.inner_text().replace("\n", " · ")[:90] if mpulse.count() else "missing")
    overflow2 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with Social Pulse rendered", overflow2)
    # Share-card preview + CA row on mobile (MOODENG result is on screen).
    mob.wait_for_selector("#card-slot canvas", timeout=15000)
    mpv = mob.locator("#card-slot canvas")
    check("mobile: share-card preview renders inline", mpv.count() == 1 and mpv.is_visible())
    check("mobile: CA row present for MOODENG", mob.locator(".ca-row").count() == 1)
    overflow3 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with preview + CA row rendered", overflow3)
    mob.screenshot(path=os.path.join(SHOTS, "result-preview-mobile.png"), full_page=True)
    mhref = mob.locator("#share-x").get_attribute("href") or ""
    check("mobile: Share on X intent link present",
          mhref.startswith("https://x.com/intent/post?text="), mhref[:64])
    check("mobile: share line 1 is $MOODENG cashtag only",
          "%E2%9C%85%20I%20checked%20%24MOODENG%20on%20Survival%20Check%3A" in mhref
          and "(%24" not in mhref, mhref.split("%0A")[0][:80] if mhref else "missing")
    check("mobile: share Socials line carries @MooDengSOL",
          "%40MooDengSOL" in mhref,
          next((p for p in mhref.split("%0A") if p.startswith("Socials")), "missing"))
    mob.screenshot(path=os.path.join(SHOTS_LIVE, "social-pulse-mobile.png"), full_page=True)
    # Watchlist on mobile: star MOODENG from its result card (still on
    # screen) and confirm the row renders cleanly at 390px.
    mob.click("#fav-btn")
    mob.wait_for_timeout(300)
    mwl = mob.locator("#watch-list .wl-row")
    mwl_count = mwl.count()
    mwl_txt = mwl.first.inner_text() if mwl_count else ""
    check("mobile: watchlist row renders after starring from the card",
          mwl_count == 1 and "Moo Deng" in mwl_txt and "— unchanged" in mwl_txt,
          mwl_txt.replace("\n", " · ")[:120])
    movf4 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with a watchlist row rendered", movf4)
    mob.locator("#watchlist").screenshot(path=os.path.join(SHOTS, "watchlist-mobile.png"))
    mob.close()

    browser.close()

# Resource-load failures (token logos, keyless API) inside this sandbox go
# through a proxy and can fail with ERR_TUNNEL_CONNECTION_FAILED; the app
# handles those gracefully (snapshot fallback + letter avatars), so only
# genuine JS errors fail the run.
real_errors = [e for e in errors
               if "favicon" not in e.lower() and "Failed to load resource" not in e]
check("no JS page errors", len(real_errors) == 0, "; ".join(real_errors[:3]))
failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
