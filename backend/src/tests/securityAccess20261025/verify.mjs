import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, out } from './prepare.mjs';

const checks = [
  ['backend-regressions', ['--import', './backend/src/tests/securityAccess20261025/existing-tests-preload.mjs', '--test',
    'backend/src/tests/authSecurityRegression.test.js', 'backend/src/tests/authPasswordReset.test.js',
    'backend/src/tests/authDatabaseAvailability.test.js', 'backend/src/tests/saasCreditMiddleware.test.js',
    'backend/src/tests/credentialVault.test.js']],
  ['frontend-tests', ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2']],
  ['typecheck', ['node_modules/typescript/bin/tsc', '--noEmit', '-p', 'tsconfig.app.json']],
  ['targeted-lint', ['node_modules/eslint/bin/eslint.js', 'src/hooks/useWebSocket.ts', 'src/hooks/useWebSocket.regression.test.tsx',
    'src/lib/exchange-hub-api.ts', 'src/lib/exchange-hub-api.test.ts']],
  ['global-lint-sources', ['node_modules/eslint/bin/eslint.js', '.', '--ignore-pattern', 'audit_results/**']],
  ['production-build-isolated', ['node_modules/vite/bin/vite.js', 'build', '--outDir',
    'audit_results/security_fixes_2026_10_25/access/build', '--emptyOutDir']]
];
const syntaxFiles = ['backend/src/middlewares/auth.js', 'backend/src/middlewares/adminAuditLog.js', 'backend/src/models/User.js',
  'backend/src/services/auth/index.js', 'backend/src/utils/authSession.js', 'backend/src/routes/radarRoutes.js',
  'backend/src/services/websocket/index.js', 'backend/src/services/websocket/policy.js',
  'backend/src/models/CreditOperation.js', 'backend/src/services/creditOperations.js', 'backend/src/services/entitlementService.js',
  'backend/src/services/saasManager.js', 'backend/src/services/stripeService.js', 'backend/src/middlewares/saasCreditMiddleware.js',
  'backend/src/middlewares/saasGate.js', 'backend/src/controllers/marketController.js', 'backend/src/controllers/stripeController.js', 'backend/src/controllers/authController.js',
  ...fs.readdirSync(path.join(root, 'backend/src/tests/securityFinance20261025')).filter(f => f.endsWith('.mjs')).map(f => `backend/src/tests/securityFinance20261025/${f}`),
  ...fs.readdirSync(path.join(root, 'backend/src/tests/securityAccess20261025')).filter(f => f.endsWith('.mjs')).map(f => `backend/src/tests/securityAccess20261025/${f}`)];
for (const file of syntaxFiles) checks.push([`syntax:${file}`, ['--check', file]]);
const results = [];
for (const [name, args] of checks) {
  const start = Date.now();
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 240000, maxBuffer: 16e6, windowsHide: true });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const record = { name, command: ['node', ...args].join(' '), exitCode: result.status,
    status: result.status === 0 ? 'PASS' : 'FAIL', durationMs: Date.now() - start, error: result.error?.message, output };
  results.push(record);
  fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify({ at: new Date().toISOString(), node: process.version, results }, null, 2));
  console.log(`${record.status} ${name} (${record.durationMs}ms)`);
}
console.log(JSON.stringify({ passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length }));
process.exitCode = results.some(r => r.status !== 'PASS') ? 1 : 0;
