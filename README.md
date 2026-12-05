# StockScope Agent

**A research-to-portfolio agent for tokenized stocks on Base.**
Built for the **Base Builder Quest — Stocks Maxxing Season**, *Agentic Stock Finance* track.

Pick a theme (AI & Semiconductors, Big Tech, Frontier & Private Giants, Crypto-Adjacent Finance, Defensive Staples, or fully Diversified), a sample budget, and a risk profile. The agent reads **live** tokenized-stock data on Base and produces an explained sample portfolio: per-position rationale, allocation caps, diversification/concentration checks (HHI), and a transparent, deterministic risk score. No black box, no LLM key — explainable rules whose inputs are all on-chain or from the official API.

> **Research only — not financial advice, and no trading.** StockScope never places orders, swaps tokens, or takes custody. It generates hypothetical sample portfolios for education. (The quest rules put projects enabling trading for US users out of scope; this app is read-only by design.)

## Live data — verified, not invented

| Source | What | Verification |
|---|---|---|
| Coinbase Tokenized Stocks API — `https://api.coinbase.com/v1/tokenized-stocks` (documented at [docs.base.org/sdks/tokenized-stocks/overview](https://docs.base.org/sdks/tokenized-stocks/overview)) | 236 live tokenized stocks with non-zero supply: contract address, symbol, company name, ISIN, total supply, multiplier, and Chainlink-based NAV where a feed exists (13 names at build time, e.g. NVDAc $134.08, AAPLc $346.13, METAc $617.81) | Fetched live on 2026-12-05; full snapshot in `data/snapshot.json` with fetch timestamp |
| Base mainnet RPC — `https://mainnet.base.org` | Direct ERC-20 reads on the B20 token precompiles to cross-check the API | Verified 2026-12-05: `name()` → "Apple Inc.", `symbol()` → "AAPLc", `totalSupply()` raw 633200000024 ÷ 10^8 = 6,332 — matches the API exactly |

Tokens are B20 native tokens on Base. Always identify a token by its **contract address**, never by ticker alone.

### Data modes in the app
1. **Live (via `node server.js`)** — the API sends no CORS headers, so `server.js` (zero-dependency) proxies it and the app shows `LIVE via local proxy`.
2. **Snapshot (open `index.html` directly)** — falls back to the verified snapshot bundled in the page, clearly labelled with its fetch time. The app also cross-checks `totalSupply()` for portfolio names against Base RPC directly from the browser (the RPC does send CORS headers).

## How the agent decides
- **Universe**: every live token from the API (236 at build time).
- **Classification**: a small curated table (in `agent.js`) maps well-known underlyings to themes and a 1–3 volatility class — public knowledge about what each company does. Unclassified names are labelled as such.
- **Scoring**: theme tier × risk-profile volatility tilt × log-scaled liquidity (supply × NAV where a feed exists, else supply).
- **Allocation**: water-filling under a per-position cap (Conservative 18% / Balanced 26% / Growth 36%). If a theme pool is mathematically too small to fill 100% under the cap, the cap is relaxed **and the UI says so** — the agent never silently breaks its own rules.
- **Risk score (0–100)**: 50% concentration (HHI) + 50% weighted volatility class, with plain-language checks listed under every portfolio.

## Run it
```bash
node server.js          # live mode → http://localhost:8787
# or just open index.html in a browser (snapshot mode)
npm test                # portfolio-engine tests (18 theme×profile combos)
```

## On-chain footprint (Base Sepolia)
`contracts/PortfolioRegistry.sol` records a portfolio snapshot (hash, theme, risk score, timestamp) — provenance for research outputs; it holds no funds and executes no trades. It **compiles cleanly** (solc 0.8.28; ABI + bytecode in `contracts/PortfolioRegistry.compiled.json`).

**Deployment status: not deployed.** The agent wallet (`0x5A0c6B6e2192dA6E7d1e70EdB6e3821373E5c395`) holds 0 Base Sepolia ETH, and no faucet would dispense via plain HTTP without a login/captcha during the build (tried Bware Labs, QuickNode, Chainstack, P2P.org, Thirdweb endpoints on 2026-12-05). The project therefore relies on its live Base **mainnet** data integration. To deploy later: fund the wallet from any Base Sepolia faucet, `npm install`, then `KEY_FILE=/path/to/key.txt npm run deploy:sepolia`.

## Layout
- `index.html` — the self-contained app (engine + verified snapshot inlined; regenerate from `index.template.html`)
- `agent.js` — the portfolio engine (browser + Node)
- `server.js` — zero-dependency static server + API proxy
- `data/snapshot.json` — verified live snapshot (2026-12-05)
- `test/agent.test.js` — engine tests
- `contracts/` — PortfolioRegistry contract + compiled artifact
- `scripts/deploy.js` — Base Sepolia deployment

## License
MIT. Research & education only; nothing here is financial advice or an offer to buy or sell any security.
