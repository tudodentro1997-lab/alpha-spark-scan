import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const out = path.join(root, 'audit_results/security_prelaunch_2026_10_25');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 8e6 }).trim();
if (process.argv.includes('--capture')) {
  fs.mkdirSync(out, { recursive: true });
  if (fs.existsSync(path.join(out, 'baseline.json'))) throw new Error('BASELINE_EXISTS_DO_NOT_OVERWRITE');
  const paths = git(['ls-files', '--cached', '--others', '--exclude-standard']).split(/\r?\n/).filter(p =>
    /^(backend\/(src|server\.js)|src\/|\.github\/|scripts\/|services\/|docs\/brain\/|package.*\.json$|backend\/package.*\.json$|render\.yaml$|AGENTS\.md$)/.test(p) &&
    !p.includes('/securityPrelaunch20261025/') && fs.existsSync(path.join(root, p)) && fs.statSync(path.join(root, p)).isFile());
  const files = Object.fromEntries(paths.map(p => [p, hash(fs.readFileSync(path.join(root, p)))]));
  const origin = git(['remote', 'get-url', 'origin']).match(/github\.com[/:]([^\s]+)$/)?.[1] || 'UNVERIFIED';
  const baseline = { at: new Date().toISOString(), node: process.version, branch: git(['branch', '--show-current']), head: git(['rev-parse', 'HEAD']), origin,
    status: git(['status', '--short']), files, limits: { onlyLoopback: true, maxConcurrency: 20, maxTestMs: 180000, productionDatabase: 'FORBIDDEN', orders: 'FORBIDDEN', payments: 'MOCK_ONLY' } };
  fs.writeFileSync(path.join(out, 'baseline.json'), JSON.stringify(baseline, null, 2));
  const app = fs.readFileSync(path.join(root, 'backend/src/app.js'), 'utf8');
  const mounts = [...app.matchAll(/app\.use\('([^']+)',\s*(\w+)\)/g)].map(m => ({ prefix: m[1], router: m[2] }));
  const imports = Object.fromEntries([...app.matchAll(/import (\w+) from '\.\/routes\/([^']+)'/g)].map(m => [m[1], m[2]]));
  const matrix = [];
  for (const mount of mounts.filter(m => imports[m.router])) {
    const file = `backend/src/routes/${imports[mount.router]}`, source = fs.readFileSync(path.join(root, file), 'utf8');
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const precedingUses = [];
    function walk(node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(ast) === 'router') {
        const verb = node.expression.name.text, args = node.arguments;
        if (verb === 'use') precedingUses.push(args.map(a => a.getText(ast)).join(' | '));
        else if (['get', 'post', 'put', 'patch', 'delete'].includes(verb) && args[0] && ts.isStringLiteral(args[0])) {
          const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
          matrix.push({ method: verb.toUpperCase(), path: mount.prefix + args[0].text, file, line,
            global: 'apiLimiter; helmet/CORS/json/mongoSanitize/timeouts', routerMiddleware: [...precedingUses],
            handlers: args.slice(1).map(a => ts.isArrowFunction(a) || ts.isFunctionExpression(a) ? 'inline handler (review required)' : a.getText(ast)),
            identity: 'See auth.js: internal JWT DB or Firebase token', ownershipCostLimits: 'Manual review in report; generated matrix is not a proof of authorization' });
        }
      }
      ts.forEachChild(node, walk);
    }
    walk(ast);
  }
  fs.writeFileSync(path.join(out, 'route-matrix.json'), JSON.stringify({ mounts, matrix }, null, 2));
  const quote = x => `"${String(x).replaceAll('"', '""')}"`;
  fs.writeFileSync(path.join(out, 'route-matrix.csv'), ['method,path,file,line,router_middleware,handlers', ...matrix.map(r => [r.method, r.path, r.file, r.line, r.routerMiddleware.join(';'), r.handlers.join(';')].map(quote).join(','))].join('\n'));
  console.log(JSON.stringify({ files: paths.length, routes: matrix.length, origin, branch: baseline.branch, head: baseline.head }));
}
if (process.argv.includes('--mongo-download')) {
  const base = 'https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.16.zip';
  const checksum = (await (await fetch(base + '.sha256', { signal: AbortSignal.timeout(30_000), redirect: 'error' })).text()).match(/^[a-f0-9]{64}/)?.[0];
  if (!checksum) throw new Error('OFFICIAL_CHECKSUM_UNAVAILABLE');
  const zip = path.join(out, 'mongo-disposable.zip');
  if (!fs.existsSync(zip)) {
    const response = await fetch(base, { signal: AbortSignal.timeout(180_000), redirect: 'error' });
    if (!response.ok) throw new Error(`MONGO_DOWNLOAD_${response.status}`);
    fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  }
  const actual = hash(fs.readFileSync(zip));
  if (actual !== checksum) throw new Error('MONGO_CHECKSUM_MISMATCH');
  const binDir=path.join(out,'mongo-bin'),binary=path.join(binDir,'mongod.exe');fs.mkdirSync(binDir,{recursive:true});
  if(!fs.existsSync(binary)){
    const literal=s=>"'"+s.replaceAll("'","''")+"'";
    const script=`Add-Type -AssemblyName System.IO.Compression.FileSystem\n$archive=[System.IO.Compression.ZipFile]::OpenRead(${literal(zip)})\ntry { $entry=$archive.Entries | Where-Object { $_.FullName -like '*/bin/mongod.exe' } | Select-Object -First 1\nif (-not $entry) { throw 'MONGOD_ENTRY_MISSING' }\n[System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry,${literal(binary)},$false) } finally { $archive.Dispose() }`;
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{cwd:root,stdio:'pipe'});
  }
  fs.writeFileSync(path.join(out, 'mongo-download.json'), JSON.stringify({ source: base, version: '8.0.16', checksumVerified: true, sha256: actual, purpose: 'DISPOSABLE_LOOPBACK_AUDIT_ONLY', dependencyAddedToApp: false }, null, 2));
  console.log(JSON.stringify({ checksumVerified: true, bytes: fs.statSync(zip).size }));
}
