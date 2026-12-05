/* Node test: portfolio engine must produce sane allocations summing to 100%. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Agent = require('../agent.js');

const snap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'snapshot.json'), 'utf8'));
const tokens = snap.tokens;
assert(tokens.length > 100, 'snapshot should carry the live universe, got ' + tokens.length);

let failures = 0;
for (const theme of Object.keys(Agent.THEMES)) {
  for (const profile of Object.keys(Agent.PROFILES)) {
    const p = Agent.generatePortfolio(tokens, { theme, profile, budget: 10000 });
    const sum = p.positions.reduce((s, x) => s + x.weightPct, 0);
    const cap = Agent.PROFILES[profile].capPct;
    const maxW = Math.max(...p.positions.map(x => x.weightPct));
    const usdSum = p.positions.reduce((s, x) => s + x.usd, 0);
    try {
      assert(Math.abs(sum - 100) < 0.011, `weights sum ${sum}`);
      if (p.positions.length * cap >= 100) assert(maxW <= cap + 0.011, `cap respected: max ${maxW} <= ${cap}`);
      assert(p.positions.length >= 3, 'at least 3 positions');
      assert(p.riskScore >= 0 && p.riskScore <= 100, 'risk score in range');
      assert(Math.abs(usdSum - 10000) < 1.0, `usd sums to budget (${usdSum})`);
      assert(p.positions.every(x => x.address && x.address.startsWith('0x')), 'every position has an on-chain address');
      console.log(`OK  ${theme.padEnd(10)} ${profile.padEnd(13)} n=${p.positions.length} sum=${sum.toFixed(2)} max=${maxW.toFixed(1)}% risk=${p.riskScore} (${p.riskBand}) top=${p.positions[0].symbol} ${p.positions[0].weightPct}%`);
    } catch (e) {
      failures++;
      console.log(`FAIL ${theme}/${profile}: ${e.message}`);
    }
  }
}
const demo = Agent.generatePortfolio(tokens, { theme: 'ai', profile: 'balanced', budget: 10000 });
const priced = demo.positions.filter(x => x.navPrice);
assert(priced.length >= 2, 'AI portfolio should include NAV-priced names');
console.log('Sample AI/Balanced portfolio:', JSON.stringify(demo.positions.map(p => [p.symbol, p.weightPct, p.navPrice, p.units]), null, 0));
if (failures) { console.error(failures + ' failures'); process.exit(1); }
console.log('ALL TESTS PASSED');
