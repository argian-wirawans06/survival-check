#!/usr/bin/env python3
"""Headless verification for Survival Check (Playwright + Chrome for Testing).

Covers: home render (desktop + 390px mobile), search for a real token
(ZEREBRO) via suggestions, top-10 card tap, and share-card PNG generation.
Screenshots land in shots/. Run with the demo-video venv python:
  ~/workspace/long-tail-analytics/demo-video/work/venv/bin/python scripts/verify.py
Assumes the site is being served at http://localhost:4174.
"""
import glob
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("VERIFY_BASE", "http://localhost:4174")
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

    # ---------- Desktop ----------
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector(".top-card", timeout=20000)
    cards = page.locator(".top-card").count()
    check("desktop: top-10 survivors rendered", cards == 10, f"{cards} cards")
    status = page.locator("#status").inner_text()
    check("desktop: status line shows CoinGecko data", "CoinGecko" in status, status[:80])
    page.screenshot(path=os.path.join(SHOTS, "home-desktop.png"))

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

    # Share: expect a PNG download + a visible copyable summary.
    with page.expect_download(timeout=15000) as dl:
        page.click("#share-btn")
    download = dl.value
    png_path = os.path.join(SHOTS, "share-card-zerebro.png")
    download.save_as(png_path)
    size = os.path.getsize(png_path)
    check("share: PNG card downloaded", size > 10000, f"{download.suggested_filename} {size} bytes")
    box = page.locator("#share-text")
    check("share: summary box visible", box.is_visible())
    txt = box.input_value()
    check("share: summary contains score + live URL",
          "/100" in txt and "survival-check.pages.dev" in txt, txt.splitlines()[1] if len(txt.splitlines()) > 1 else txt[:60])
    check("share: summary contains Socials line", "Socials:" in txt,
          next((l for l in txt.splitlines() if l.startswith("Socials:")), "missing"))
    page.screenshot(path=os.path.join(SHOTS, "result-share-desktop.png"), full_page=True)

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

    # Tap the 2nd top-survivor card -> result updates.
    first_name = page.locator(".result-card .name").inner_text()
    page.locator(".top-card").nth(1).click()
    page.wait_for_timeout(1200)
    second_name = page.locator(".result-card .name").inner_text()
    check("desktop: top-10 tap swaps result card", first_name != second_name, f"{first_name} -> {second_name}")
    page.close()

    # ---------- Mobile 390px ----------
    mob = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    mob.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
    mob.goto(BASE, wait_until="networkidle")
    mob.wait_for_selector(".top-card", timeout=20000)
    overflow = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no horizontal overflow at 390px", overflow)
    mob.screenshot(path=os.path.join(SHOTS, "home-mobile.png"))
    mob.fill("#search", "moodeng")
    mob.keyboard.press("Enter")
    mob.wait_for_selector(".result-card", timeout=15000)
    mob.wait_for_timeout(1400)
    mverdict = mob.locator(".verdict").inner_text()
    check("mobile: lowercase search 'moodeng' works", len(mverdict.strip()) > 0, mverdict.strip())
    mob.screenshot(path=os.path.join(SHOTS, "result-moodeng-mobile.png"), full_page=True)
    mpulse = mob.locator(".social")
    check("mobile: Social Pulse present with handle",
          mpulse.count() == 1 and "@" in mpulse.inner_text(), mpulse.inner_text().replace("\n", " · ")[:90] if mpulse.count() else "missing")
    overflow2 = mob.evaluate("document.documentElement.scrollWidth <= 390")
    check("mobile: no overflow with Social Pulse rendered", overflow2)
    mob.screenshot(path=os.path.join(SHOTS_LIVE, "social-pulse-mobile.png"), full_page=True)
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
