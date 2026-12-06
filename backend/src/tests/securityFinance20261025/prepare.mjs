import fs from 'node:fs';
import path from 'node:path';
import { root, git, sha } from '../securityAccess20261025/prepare.mjs';
export { root, sha };
export const out = path.join(root, 'audit_results/security_fixes_2026_10_25/finance');
if (process.argv.includes('--capture-finance')) {
  fs.mkdirSync(out, { recursive: true });
  if (fs.existsSync(path.join(out, 'baseline.json'))) throw new Error('FINANCE_BASELINE_EXISTS');
  const sources = ['backend/src/services/saasManager.js', 'backend/src/services/stripeService.js',
    'backend/src/middlewares/saasCreditMiddleware.js', 'backend/src/middlewares/saasGate.js',
    'backend/src/controllers/marketController.js', 'backend/src/controllers/stripeController.js',
    'backend/src/routes/marketRoutes.js', 'backend/src/models/UserCredit.js', 'backend/src/models/CreditTransaction.js',
    'backend/src/models/UserUnlock.js', 'backend/src/tests/securityPrelaunch20261025/harness.mjs'];
  const hashes = {};
  for (const source of sources) {
    const data = fs.readFileSync(path.join(root, source)); hashes[source] = sha(data);
    const dest = path.join(out, 'baseline-source', source); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, data);
  }
  fs.writeFileSync(path.join(out, 'baseline.json'), JSON.stringify({ at: new Date().toISOString(), branch: git(['branch', '--show-current']),
    head: git(['rev-parse', 'HEAD']), status: git(['status', '--short']), hashes }, null, 2));
  console.log(JSON.stringify({ captured: sources.length }));
}
