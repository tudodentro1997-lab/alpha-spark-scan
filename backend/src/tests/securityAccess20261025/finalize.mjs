import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, out, sha, git } from './prepare.mjs';

const baseline = JSON.parse(fs.readFileSync(path.join(out, 'baseline.json')));
const paths = git(['ls-files', '--cached', '--others', '--exclude-standard']).split(/\r?\n/)
  .filter(file => /^(backend\/src\/|src\/|docs\/brain\/|package.*\.json$|backend\/package.*\.json$)/.test(file)
    && fs.existsSync(path.join(root, file)) && fs.statSync(path.join(root, file)).isFile());
const hashes = Object.fromEntries(paths.map(file => [file, sha(fs.readFileSync(path.join(root, file)))]));
const changed = Object.keys(baseline.files).filter(file => hashes[file] !== baseline.files[file]);
const added = paths.filter(file => !(file in baseline.files));
const protectedFiles = Object.keys(baseline.files).filter(file => file.startsWith('backend/src/services/analysis/')
  || file.startsWith('backend/src/services/scanner/') || /package.*\.json$/.test(file));
const protectedChanged = protectedFiles.filter(file => hashes[file] !== baseline.files[file]);
const patches = [];
for (const file of baseline.copied) {
  const result = spawnSync('git', ['diff', '--no-index', '--', path.join(out, 'baseline-source', file), path.join(root, file)],
    { cwd: root, encoding: 'utf8', windowsHide: true });
  if (![0, 1].includes(result.status)) throw new Error(`DIFF_FAILED:${file}`);
  patches.push(result.stdout);
}
fs.writeFileSync(path.join(out, 'access-source.diff'), patches.join('\n'));
const result = { at: new Date().toISOString(), branch: git(['branch', '--show-current']), head: git(['rev-parse', 'HEAD']),
  status: git(['status', '--short']), changed, added, hashes,
  protected: { checked: protectedFiles.length, changed: protectedChanged },
  baselinePreserved: fs.existsSync(path.join(out, 'baseline-tests.json')),
  scope: 'local access correction only; no production data, restart, orders, payment, commit, push or deploy' };
fs.writeFileSync(path.join(out, 'integrity-check.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ changed, added, protected: result.protected }));
if (protectedChanged.length) process.exitCode = 1;
