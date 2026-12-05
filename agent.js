/*
 * StockScope Agent — deterministic research-to-portfolio engine.
 * Shared by the web app (browser) and the Node test-suite.
 * No LLM, no trading: explainable rules only. Research/education only.
 *
 * Data model: tokens come from the Coinbase Tokenized Stocks API
 * (https://api.coinbase.com/v1/tokenized-stocks) — live when reachable,
 * otherwise the verified snapshot bundled in data/snapshot.json.
 */
(function (global) {
  'use strict';

  /* Curated classification for well-known underlyings (public knowledge:
   * what the company does). volClass: 1 = lower volatility, 2 = medium, 3 = high.
   * themeTier: 2 = core name for the theme, 1 = related. Unlisted tokens are
   * treated as "diversified" with volClass 2 — the agent says so openly. */
  var CLASSIFICATION = {
    NVDAc:  { themes: { ai: 2 },            volClass: 3, note: 'AI accelerator leader' },
    AMDc:   { themes: { ai: 2 },            volClass: 3, note: 'CPUs/GPUs for AI data centres' },
    AVGOc:  { themes: { ai: 2 },            volClass: 2, note: 'Custom AI silicon + networking' },
    INTCc:  { themes: { ai: 1 },            volClass: 3, note: 'Legacy chipmaker in turnaround' },
    MUc:    { themes: { ai: 2 },            volClass: 3, note: 'HBM/memory for AI servers' },
    ARMc:   { themes: { ai: 1 },            volClass: 3, note: 'CPU architecture licensor' },
    SNDKc:  { themes: { ai: 1 },            volClass: 3, note: 'Flash storage, spun out of WDC' },
    PLTRc:  { themes: { ai: 2 },            volClass: 3, note: 'AI data platforms for gov/enterprise' },
    ANTc:   { themes: { ai: 2 },            volClass: 3, note: 'Frontier AI lab (private co.)' },
    AAPLc:  { themes: { bigtech: 2 },       volClass: 1, note: 'Consumer hardware + services' },
    MSFTc:  { themes: { bigtech: 2, ai: 1 },volClass: 1, note: 'Cloud/Azure + AI distribution' },
    GOOGLc: { themes: { bigtech: 2, ai: 1 },volClass: 2, note: 'Search, cloud and Gemini AI' },
    METAc:  { themes: { bigtech: 2, ai: 1 },volClass: 2, note: 'Social platforms + heavy AI capex' },
    AMZNc:  { themes: { bigtech: 2 },       volClass: 2, note: 'E-commerce + AWS cloud' },
    NFLXc:  { themes: { bigtech: 1 },       volClass: 2, note: 'Streaming leader' },
    ORCLc:  { themes: { bigtech: 1, ai: 1 },volClass: 2, note: 'Enterprise DB + cloud infra' },
    CRMc:   { themes: { bigtech: 1 },       volClass: 2, note: 'Enterprise SaaS/CRM' },
    TSLAc:  { themes: { frontier: 1 },      volClass: 3, note: 'EVs, energy and robotics bets' },
    SPCXc:  { themes: { frontier: 2 },      volClass: 3, note: 'SpaceX — launch + Starlink (private co.)' },
    MSTRc:  { themes: { crypto: 2 },        volClass: 3, note: 'Leveraged Bitcoin treasury proxy' },
    CRCLc:  { themes: { crypto: 2 },        volClass: 3, note: 'USDC stablecoin issuer' },
    HOODc:  { themes: { crypto: 1 },        volClass: 3, note: 'Retail brokerage, crypto-exposed' },
    JNJc:   { themes: { defensive: 2 },     volClass: 1, note: 'Diversified healthcare staple' },
    KOc:    { themes: { defensive: 2 },     volClass: 1, note: 'Global beverage staple' },
    LLYc:   { themes: { defensive: 1 },     volClass: 2, note: 'Pharma growth (GLP-1 leader)' },
    UNHc:   { themes: { defensive: 1 },     volClass: 2, note: 'US health insurer' },
    'BRK.Bc': { themes: { defensive: 2 },   volClass: 1, note: 'Berkshire Hathaway conglomerate' }
  };

  var THEMES = {
    ai:        { label: 'AI & Semiconductors', blurb: 'The picks-and-shovels of the AI build-out.' },
    bigtech:   { label: 'Big Tech Platforms',  blurb: 'Mega-cap platform compounders.' },
    frontier:  { label: 'Frontier & Private Giants', blurb: 'Space, EVs and pre-IPO giants — highest risk.' },
    crypto:    { label: 'Crypto-Adjacent Finance', blurb: 'Listed proxies for the crypto economy.' },
    defensive: { label: 'Defensive Staples',   blurb: 'Lower-volatility compounders and staples.' },
    all:       { label: 'Diversified (all live names)', blurb: 'Spread across every classified live name.' }
  };

  var PROFILES = {
    conservative: { label: 'Conservative', maxPositions: 8, capPct: 18, volTilt: { 1: 1.5, 2: 1.0, 3: 0.55 } },
    balanced:     { label: 'Balanced',     maxPositions: 7, capPct: 26, volTilt: { 1: 1.15, 2: 1.0, 3: 0.85 } },
    growth:       { label: 'Growth',       maxPositions: 6, capPct: 36, volTilt: { 1: 0.8, 2: 1.0, 3: 1.3 } }
  };

  function classify(symbol) {
    return CLASSIFICATION[symbol] || null;
  }

  /* Candidate pool for a theme: classified tokens present in the live list.
   * Falls back to the largest-supply live tokens if a theme has <3 names. */
  function candidatesFor(tokens, theme) {
    var bySymbol = {};
    tokens.forEach(function (t) { bySymbol[t.symbol] = t; });
    var pool = [];
    Object.keys(CLASSIFICATION).forEach(function (sym) {
      var c = CLASSIFICATION[sym];
      if (!bySymbol[sym]) return;
      if (theme === 'all' || c.themes[theme]) {
        pool.push({ token: bySymbol[sym], cls: c, tier: theme === 'all' ? 1 : c.themes[theme] });
      }
    });
    if (pool.length < 3) {
      var extra = tokens.slice().sort(function (a, b) {
        return (b.total_supply || 0) - (a.total_supply || 0);
      }).slice(0, 8);
      extra.forEach(function (t) {
        if (!pool.some(function (p) { return p.token.symbol === t.symbol; })) {
          pool.push({ token: t, cls: CLASSIFICATION[t.symbol] || { themes: {}, volClass: 2, note: 'Unclassified live name' }, tier: 1 });
        }
      });
    }
    return pool;
  }

  /* Score = theme tier x profile volatility tilt x liquidity factor.
   * Liquidity factor uses on-chain supply (and NAV where a feed exists),
   * log-scaled so mega-supplies do not swamp everything. */
  function scoreOf(entry, profile) {
    var t = entry.token;
    var liq = t.nav_price ? (t.total_supply || 0) * t.nav_price : (t.total_supply || 0);
    var liqFactor = Math.log10(Math.max(liq, 1));
    return entry.tier * 10 * profile.volTilt[entry.cls.volClass] * (0.5 + liqFactor / 10);
  }

  /* Water-filling allocation with a per-position cap; returns weights in %
   * that sum to exactly 100.00 after a final rounding correction. */
  function allocate(entries, profile) {
    var picked = entries.slice(0, profile.maxPositions);
    var weights = picked.map(function () { return 0; });
    var remaining = 100, active = picked.map(function (_, i) { return i; });
    while (remaining > 0.0001 && active.length) {
      var totalScore = active.reduce(function (s, i) { return s + picked[i].score; }, 0);
      var capped = [];
      active.forEach(function (i) {
        var share = remaining * (picked[i].score / totalScore);
        if (weights[i] + share >= profile.capPct) { weights[i] = profile.capPct; capped.push(i); }
      });
      if (!capped.length) {
        active.forEach(function (i) { weights[i] += remaining * (picked[i].score / totalScore); });
        remaining = 0;
      } else {
        remaining = 100 - weights.reduce(function (s, w) { return s + w; }, 0);
        active = active.filter(function (i) { return capped.indexOf(i) === -1; });
        if (remaining < 0) remaining = 0;
      }
    }
    var capRelaxed = false;
    if (remaining > 0.001) {
      // Pool too small for the cap (n x cap < 100): distribute the rest by
      // score and flag it — honesty over a silently broken cap.
      capRelaxed = true;
      var tot = picked.reduce(function (s, e) { return s + e.score; }, 0);
      picked.forEach(function (e, i) { weights[i] += remaining * (e.score / tot); });
      remaining = 0;
    }
    // rounding to 2dp + fix drift on the largest position
    var rounded = weights.map(function (w) { return Math.round(w * 100) / 100; });
    var drift = Math.round((100 - rounded.reduce(function (s, w) { return s + w; }, 0)) * 100) / 100;
    if (rounded.length) {
      var maxI = rounded.indexOf(Math.max.apply(null, rounded));
      rounded[maxI] = Math.round((rounded[maxI] + drift) * 100) / 100;
    }
    var out = picked.map(function (e, i) { return { entry: e, weightPct: rounded[i] }; });
    out.capRelaxed = capRelaxed;
    return out;
  }

  function generatePortfolio(tokens, opts) {
    opts = opts || {};
    var theme = THEMES[opts.theme] ? opts.theme : 'ai';
    var profile = PROFILES[opts.profile] || PROFILES.balanced;
    var budget = Math.max(100, Number(opts.budget) || 10000);

    var pool = candidatesFor(tokens, theme);
    pool.forEach(function (e) { e.score = scoreOf(e, profile); });
    pool.sort(function (a, b) { return b.score - a.score; });
    var alloc = allocate(pool, profile);

    var positions = alloc.map(function (a) {
      var t = a.entry.token, c = a.entry.cls;
      var usd = budget * a.weightPct / 100;
      return {
        symbol: t.symbol, name: t.name, address: t.contract_address,
        weightPct: a.weightPct, usd: Math.round(usd * 100) / 100,
        navPrice: t.nav_price || null,
        units: t.nav_price ? Math.round((usd / t.nav_price) * 10000) / 10000 : null,
        totalSupply: t.total_supply || null, volClass: c.volClass,
        rationale: c.note + ' · theme tier ' + a.entry.tier +
          (t.nav_price ? ' · live NAV $' + t.nav_price.toFixed(2) : ' · no NAV feed yet — sized by on-chain supply') +
          ' · vol class ' + c.volClass + '/3'
      };
    });

    // Risk analytics: HHI concentration + weighted volatility class
    var hhi = positions.reduce(function (s, p) { return s + Math.pow(p.weightPct / 100, 2); }, 0);
    var wVol = positions.reduce(function (s, p) { return s + (p.weightPct / 100) * p.volClass; }, 0);
    var top = positions.length ? Math.max.apply(null, positions.map(function (p) { return p.weightPct; })) : 0;
    // Risk score 0-100: concentration (HHI scaled) 50% + volatility 50%
    var riskScore = Math.round(100 * (0.5 * Math.min(hhi / 0.35, 1) + 0.5 * ((wVol - 1) / 2)));
    var checks = [];
    checks.push({ ok: top <= profile.capPct + 0.01, text: 'Largest position ' + top.toFixed(1) + '% (cap ' + profile.capPct + '%' + (alloc.capRelaxed ? ' — cap relaxed: theme pool too small to fill 100% under the cap' : '') + ')' });
    checks.push({ ok: positions.length >= 5, text: positions.length + ' positions (target ≥5 for diversification)' });
    checks.push({ ok: hhi < 0.25, text: 'Concentration HHI ' + hhi.toFixed(3) + ' (' + (hhi < 0.18 ? 'well diversified' : hhi < 0.25 ? 'moderately concentrated' : 'concentrated') + ')' });
    checks.push({ ok: wVol <= 2.2, text: 'Weighted volatility class ' + wVol.toFixed(2) + '/3' });

    return {
      theme: theme, themeLabel: THEMES[theme].label,
      profile: opts.profile || 'balanced', profileLabel: profile.label,
      budget: budget, positions: positions, riskScore: riskScore,
      riskBand: riskScore < 34 ? 'Low' : riskScore < 67 ? 'Moderate' : 'High',
      hhi: Math.round(hhi * 1000) / 1000, checks: checks,
      universeSize: tokens.length,
      generatedAt: new Date().toISOString()
    };
  }

  var api = { THEMES: THEMES, PROFILES: PROFILES, CLASSIFICATION: CLASSIFICATION, classify: classify, generatePortfolio: generatePortfolio };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.StockAgent = api;
})(typeof window !== 'undefined' ? window : globalThis);
