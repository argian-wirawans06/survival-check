/**
 * Survival Check — scoring engine (shared Node + browser).
 *
 * The Survival Score (0–100) uses the SAME methodology as the Long-Tail
 * Radar analyst project: five transparent signals computed from CoinGecko
 * /coins/markets data, identical weights and verdict bands. What differs
 * in this consumer product is only the presentation layer below the score:
 * plain-language verdicts and a "Why?" explanation in everyday words.
 *
 *   1. Liquidity activity (0–25): 24h volume / market-cap ratio, log-scaled.
 *   2. Market-cap maturity (0–20): log10(market cap), $10k → 0, $100M → 20.
 *   3. Track record / age (0–20): days since ATL date, capped at 365 days.
 *   4. Momentum stability (0–20): rewards modest 7d momentum, penalises
 *      crashes (< -30%/7d) and parabolic blow-offs (> +150%/7d).
 *   5. Resilience (0–15): distance from ATH + intraday (high-low) range.
 *
 * Bands: 70+ "Established survivor", 50–69 "Holding on", 30–49 "Fragile",
 * <30 "Critical" — mapped to consumer labels in VERDICTS below.
 */
(function (global) {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const logScale = (v, lo, hi) => (hi === lo ? 0 : clamp((v - lo) / (hi - lo), 0, 1));

  function survivalScore(c) {
    const mcap = c.market_cap || 0;
    const vol = c.total_volume || 0;
    const ratio = mcap > 0 ? vol / mcap : 0;
    const liquidity = 25 * logScale(Math.log10(ratio + 0.001), Math.log10(0.005), Math.log10(2));
    const maturity = mcap > 0 ? 20 * logScale(Math.log10(mcap), 4, 8) : 0;
    let ageDays = 0;
    if (c.atl_date) ageDays = Math.max(0, (Date.now() - new Date(c.atl_date).getTime()) / 864e5);
    const age = 20 * clamp(ageDays / 365, 0, 1);
    const ch7 = c.price_change_percentage_7d_in_currency ?? c.price_change_percentage_7d ?? 0;
    let momentum;
    if (ch7 >= -10 && ch7 <= 60) momentum = 14 + 6 * (1 - Math.abs(ch7 - 10) / 70);
    else if (ch7 < -10) momentum = Math.max(0, 14 - (-10 - ch7) * 0.35);
    else momentum = Math.max(0, 20 - (ch7 - 60) * 0.15);
    const athDist = Math.abs(c.ath_change_percentage || 0); // 0 = at ATH, 99 = -99%
    const rangePct = c.current_price > 0 ? ((c.high_24h || 0) - (c.low_24h || 0)) / c.current_price * 100 : 100;
    const resilience = 15 * (0.6 * clamp(1 - athDist / 99, 0, 1) + 0.4 * clamp(1 - rangePct / 80, 0, 1));
    const parts = { liquidity: +liquidity.toFixed(1), maturity: +maturity.toFixed(1), age: +age.toFixed(1), momentum: +clamp(momentum, 0, 20).toFixed(1), resilience: +resilience.toFixed(1) };
    const total = Math.round(Object.values(parts).reduce((a, b) => a + b, 0));
    const verdict = total >= 70 ? 'Established survivor' : total >= 50 ? 'Holding on' : total >= 30 ? 'Fragile' : 'Critical';
    return { total, verdict, parts, ageDays: Math.round(ageDays), turnover: +(ratio * 100).toFixed(1) };
  }

  /* ---------------- Consumer presentation layer ---------------- */

  const VERDICTS = {
    'Established survivor': {
      label: 'Built to last', emoji: '💪', color: '#16a34a',
      blurb: 'This one shows the habits of a token that sticks around: real trading, real size, and a track record.',
    },
    'Holding on': {
      label: 'Holding on', emoji: '🤔', color: '#d97706',
      blurb: 'Still standing — but not rock-solid yet. Some signals look healthy, others are shaky.',
    },
    'Fragile': {
      label: 'Fragile', emoji: '⚠️', color: '#ea580c',
      blurb: 'Handle with care. Several warning signs here are the same ones that often show up before a token fades away.',
    },
    'Critical': {
      label: 'Critical', emoji: '🚨', color: '#dc2626',
      blurb: 'This is the danger zone. Most launchpad tokens that look like this never come back.',
    },
  };

  const levelOf = (points, max) => {
    const f = max > 0 ? points / max : 0;
    return f >= 0.66 ? { word: 'Strong', cls: 'good' } : f >= 0.38 ? { word: 'Okay', cls: 'ok' } : { word: 'Weak', cls: 'bad' };
  };

  const fmt$ = n => n == null ? '—' : n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + (+n).toFixed(2);
  const pct = n => n == null ? '—' : (n >= 0 ? '+' : '') + (+n).toFixed(1) + '%';

  /** Five plain-language explanations of the score, one per signal. */
  function explain(c, s) {
    const p = s.parts;
    const ch7 = c.price_change_percentage_7d_in_currency ?? c.price_change_percentage_7d ?? 0;
    const athDist = Math.abs(c.ath_change_percentage || 0);
    const rangePct = c.current_price > 0 ? ((c.high_24h || 0) - (c.low_24h || 0)) / c.current_price * 100 : 100;
    const ageText = s.ageDays >= 730 ? `about ${Math.floor(s.ageDays / 365)} years`
      : s.ageDays >= 60 ? `about ${Math.round(s.ageDays / 30)} months`
      : `about ${s.ageDays} days`;
    let momentumGloss;
    if (ch7 < -30) momentumGloss = `It's down ${Math.abs(ch7).toFixed(0)}% this week — a steep slide. Falling knives are how a lot of tokens end.`;
    else if (ch7 > 150) momentumGloss = `It's up ${ch7.toFixed(0)}% this week — a rocket ride. Moves that fast usually crash back down just as fast.`;
    else if (ch7 >= -10 && ch7 <= 60) momentumGloss = `It's moved ${pct(ch7)} this week. Steady beats spectacular — slow, boring moves are what survivors look like.`;
    else momentumGloss = `It's moved ${pct(ch7)} this week — jumpier than we'd like. Big swings in either direction are a warning sign.`;
    return [
      {
        icon: '💧', title: 'People are actually trading it', points: p.liquidity, max: 25, ...levelOf(p.liquidity, 25),
        gloss: `About ${fmt$(c.total_volume)} changed hands in the last 24 hours — roughly ${s.turnover}% of the token's whole value. Tokens nobody trades are usually already dead.`,
      },
      {
        icon: '🏦', title: "It's not tiny", points: p.maturity, max: 20, ...levelOf(p.maturity, 20),
        gloss: `Total value (market cap) is ${fmt$(c.market_cap)}. Very small tokens can vanish overnight; bigger ones have more holders standing behind them.`,
      },
      {
        icon: '📅', title: "It's been around a while", points: p.age, max: 20, ...levelOf(p.age, 20),
        gloss: `First tracked ${ageText} ago. Most new tokens die within their first weeks — so every month survived is real evidence.`,
      },
      {
        icon: '📈', title: 'Its price moves steadily, not wildly', points: p.momentum, max: 20, ...levelOf(p.momentum, 20),
        gloss: momentumGloss,
      },
      {
        icon: '🛡️', title: "It hasn't crashed far from its peak", points: p.resilience, max: 15, ...levelOf(p.resilience, 15),
        gloss: `It's trading ${athDist.toFixed(0)}% below the highest price it ever reached, and swings about ${rangePct.toFixed(0)}% within a typical day. Tokens already down ~99% from their peak almost never recover.`,
      },
    ];
  }

  const api = { survivalScore, VERDICTS, explain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SurvivalCheckScoring = api;
})(typeof window !== 'undefined' ? window : globalThis);
