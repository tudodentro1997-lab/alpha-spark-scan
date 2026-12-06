import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
export const out=path.join(root,'audit_results/security_fixes_2026_10_25/access');
export const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
export const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:8e6}).trim();
if(process.argv.includes('--capture')){
  fs.mkdirSync(out,{recursive:true});
  const target=path.join(out,'baseline.json');if(fs.existsSync(target))throw new Error('BASELINE_ALREADY_EXISTS');
  const paths=git(['ls-files','--cached','--others','--exclude-standard']).split(/\r?\n/).filter(p=>/^(backend\/src\/|src\/|docs\/brain\/|package.*\.json$|backend\/package.*\.json$)/.test(p)&&fs.existsSync(path.join(root,p))&&fs.statSync(path.join(root,p)).isFile());
  const files=Object.fromEntries(paths.map(p=>[p,sha(fs.readFileSync(path.join(root,p)))]));
  const copies=['backend/src/middlewares/auth.js','backend/src/middlewares/adminAuditLog.js','backend/src/services/websocket/index.js','backend/src/services/auth/index.js','backend/src/models/User.js','backend/src/routes/radarRoutes.js','src/hooks/useWebSocket.ts','src/lib/exchange-hub-api.ts'];
  for(const p of copies){const dest=path.join(out,'baseline-source',p);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,p),dest);}
  fs.writeFileSync(target,JSON.stringify({at:new Date().toISOString(),branch:git(['branch','--show-current']),head:git(['rev-parse','HEAD']),status:git(['status','--short']),node:process.version,files,copied:copies,scope:'local fixes only; no credentials, orders, production restart/database/deploy'},null,2));
  console.log(JSON.stringify({files:paths.length,copied:copies.length,branch:git(['branch','--show-current']),head:git(['rev-parse','HEAD'])}));
}
