/* Zero-dependency Node server: serves the app + proxies the Coinbase
 * Tokenized Stocks API (the API sends no CORS headers, so browsers cannot
 * call it directly). Usage: node server.js [port]  →  http://localhost:8787
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2]) || 8787;
const API = 'https://api.coinbase.com/v1/tokenized-stocks';

async function fetchAllTokens() {
  let url = `${API}?include_zero_supply=false&page_size=200`;
  const tokens = [];
  while (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('API HTTP ' + res.status);
    const d = await res.json();
    tokens.push(...(d.tokens || []));
    url = d.next_page_token ? `${API}?include_zero_supply=false&page_size=200&page_token=${encodeURIComponent(d.next_page_token)}` : null;
  }
  return tokens;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/tokens')) {
      const tokens = await fetchAllTokens();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' });
      res.end(JSON.stringify({ source: API, fetched_at: new Date().toISOString(), tokens }));
      return;
    }
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    const safe = path.normalize(file).replace(/^(\.\.[/\\])+/, '');
    const full = path.join(__dirname, safe);
    if (!full.startsWith(__dirname) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.md': 'text/markdown', '.sol': 'text/plain' };
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(e.message || e) }));
  }
});
server.listen(PORT, () => console.log(`StockScope Agent on http://localhost:${PORT}`));
