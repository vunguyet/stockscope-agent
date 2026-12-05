/* Deploy PortfolioRegistry to Base Sepolia.
 * Prereqs: the agent wallet holds a little Base Sepolia ETH (faucet).
 * Key is read from the env var KEY_FILE (path to a file containing the
 * private key) — the key is never stored in this repo.
 * Usage: KEY_FILE=/path/to/key.txt node scripts/deploy.js
 */
const fs = require('fs');
const path = require('path');

async function main() {
  let ethers;
  try { ethers = require('ethers'); }
  catch { console.error('Run `npm install` first (ethers is a devDependency).'); process.exit(1); }
  const keyFile = process.env.KEY_FILE;
  if (!keyFile) { console.error('Set KEY_FILE to the agent wallet key file path.'); process.exit(1); }
  const pk = fs.readFileSync(keyFile, 'utf8').trim();
  const provider = new ethers.JsonRpcProvider('https://sepolia.base.org');
  const wallet = new ethers.Wallet(pk, provider);
  const bal = await provider.getBalance(wallet.address);
  console.log('Deployer:', wallet.address, 'Base Sepolia ETH:', ethers.formatEther(bal));
  if (bal === 0n) { console.error('No test ETH — fund from a Base Sepolia faucet first.'); process.exit(1); }
  const artifact = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts', 'PortfolioRegistry.compiled.json'), 'utf8'));
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  console.log('PortfolioRegistry deployed:', await contract.getAddress());
}
main().catch(e => { console.error(e.message); process.exit(1); });
