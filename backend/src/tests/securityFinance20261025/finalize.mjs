import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { spawnSync } from 'node:child_process';
import { root, out, sha } from './prepare.mjs';
const baseline = JSON.parse(fs.readFileSync(path.join(out, 'baseline.json')));
const hashes = {}, patches = [];
for (const file of Object.keys(baseline.hashes)) {
  hashes[file] = sha(fs.readFileSync(path.join(root, file)));
  const diff = spawnSync('git', ['diff', '--no-index', '--', path.join(out, 'baseline-source', file), path.join(root, file)],
    { cwd: root, encoding: 'utf8', windowsHide: true });
  if (![0, 1].includes(diff.status)) throw new Error('DIFF_FAILED');
  patches.push(diff.stdout);
}
fs.writeFileSync(path.join(out, 'finance-source.diff'), patches.join('\n'));
const original = JSON.parse(fs.readFileSync(path.join(root, 'audit_results/security_fixes_2026_10_25/access/baseline.json')));
const rules = 'backend/src/config/saasRules.js';
const rulesUnchanged = original.files[rules] === sha(fs.readFileSync(path.join(root, rules)));
const authController = 'backend/src/controllers/authController.js';
const authBeforeHash = sha(fs.readFileSync(path.join(out, 'auth-boundary-before.js')));
const authBoundary = { file: authController, beforeHash: authBeforeHash,
  matchesInitialBaseline: original.files[authController] === authBeforeHash,
  afterHash: sha(fs.readFileSync(path.join(root, authController))) };
const authDiff = spawnSync('git', ['diff', '--no-index', '--', path.join(out, 'auth-boundary-before.js'), path.join(root, authController)],
  { cwd: root, encoding: 'utf8', windowsHide: true });
if (![0, 1].includes(authDiff.status)) throw new Error('AUTH_DIFF_FAILED');
fs.writeFileSync(path.join(out, 'auth-boundary.diff'), authDiff.stdout);
const controller = 'backend/src/controllers/marketController.js';
function bodies(text) {
  const source = ts.createSourceFile(controller, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  if (source.parseDiagnostics.length) throw new Error('CONTROLLER_PARSE_FAILED');
  const result = {};
  for (const node of source.statements) {
    if (ts.isFunctionDeclaration(node) && node.name) result[node.name.text] = sha(node.body.getText(source).replace(/\r/g, ''));
    if (ts.isVariableStatement(node)) for (const declaration of node.declarationList.declarations) {
      if (declaration.initializer && ts.isIdentifier(declaration.name)) result[declaration.name.text] = sha(declaration.initializer.getText(source).replace(/\r/g, ''));
    }
  }
  return result;
}
const before = bodies(fs.readFileSync(path.join(out, 'baseline-source', controller), 'utf8'));
const after = bodies(fs.readFileSync(path.join(root, controller), 'utf8'));
const changedFunctions = Object.keys(before).filter(name => before[name] !== after[name]);
const allowed = ['unlockAutoSignal', 'unlockOpportunity', 'unlockPatternHunterCard'];
const unexpected = changedFunctions.filter(name => !allowed.includes(name));
const result = { at: new Date().toISOString(), hashes, rulesUnchanged, authBoundary, changedControllerFunctions: changedFunctions,
  newControllerFunctions: Object.keys(after).filter(name => !(name in before)), unexpectedControllerChanges: unexpected,
  scope: 'isolated replica-set tests; no production writes, orders, payment, restart, credentials, commit, push or deploy' };
fs.writeFileSync(path.join(out, 'integrity-check.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
if (!rulesUnchanged || !authBoundary.matchesInitialBaseline || unexpected.length) process.exitCode = 1;
