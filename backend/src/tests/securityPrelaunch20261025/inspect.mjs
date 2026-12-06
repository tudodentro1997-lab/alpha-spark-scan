import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { root, out } from './prepare.mjs';
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const git = args => execFileSync('git', args, { cwd:root, encoding:'utf8',maxBuffer:40e6 }).trim();
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const baseline=JSON.parse(read('audit_results/security_prelaunch_2026_10_25/baseline.json'));
const inspected=[];
const signatures=[
  ['google-api-key', /AIza[0-9A-Za-z_-]{35}/g],
  ['stripe-secret', /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g],
  ['telegram-bot-token', /\b\d{7,12}:[A-Za-z0-9_-]{30,}\b/g],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['authenticated-mongo-uri', /mongodb(?:\+srv)?:\/\/[^\s:@'"<>]+:[^\s@'"<>]+@[^\s'"<>]+/g],
  ['jwt-value', /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}/g],
];
function scan(text, file, scope) {
  for(const [type,regex] of signatures){regex.lastIndex=0;for(const match of text.matchAll(regex))inspected.push({scope,file,type,line:text.slice(0,match.index).split('\n').length,value:'REDACTED',validity:'NOT_TESTED'});}
  if(file.endsWith('.env.example') || /(^|\/)\.env$/.test(file)) for(const match of text.matchAll(/^\s*(JWT_SECRET|GMAIL_PASS|GEMINI_API_KEY|APIFY_TOKEN|BINANCE_API_SECRET|BYBIT_API_SECRET|STRIPE_WEBHOOK_SECRET)\s*=\s*(.+)$/gm)) {
    const value=match[2].trim().replace(/^['"]|['"]$/g,'');
    if(value && !/^(?:your|sua|seu|configure|example|placeholder|changeme|optional|opcional|<|\$\{)/i.test(value))inspected.push({scope,file,type:match[1]+'-non-placeholder-candidate',line:text.slice(0,match.index).split('\n').length,value:'REDACTED',validity:'NOT_TESTED'});
  }
}
const tracked=git(['ls-files']).split(/\r?\n/).filter(Boolean);
for(const file of tracked) {if(!fs.existsSync(path.join(root,file)))continue;const stat=fs.statSync(path.join(root,file));if(!stat.isFile()||stat.size>5e6||/\.(?:png|jpg|jpeg|webp|gif|pdf|zip|exe|ico|woff2?|ttf|mp4|db|sqlite)$/i.test(file))continue;scan(read(file),file,'worktree-tracked');}
const localMeta=[];
for(const file of ['.env','backend/.env'])if(fs.existsSync(path.join(root,file))){const text=read(file);const keys=Object.fromEntries([...text.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/gm)].map(m=>[m[1],m[2].trim().replace(/^['"]|['"]$/g,'')]));
  localMeta.push({file,ignored:!!git(['check-ignore',file]),configured:Object.fromEntries(['JWT_SECRET','FIREBASE_SERVICE_ACCOUNT','FIREBASE_PROJECT_ID','EXCHANGE_CREDENTIALS_KEY','STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','REDIS_URL'].map(k=>[k,Boolean(keys[k])])),nodeEnv:keys.NODE_ENV==='production'?'production':keys.NODE_ENV?'non-production':'unset',wildcardOrigin:!keys.ALLOWED_ORIGIN||keys.ALLOWED_ORIGIN==='*',jwtLength:keys.JWT_SECRET?.length||0});
}
const refs=git(['for-each-ref','--format=%(refname)']).split(/\r?\n/);
const historical=[];
for(const file of ['.env','.env.example','backend/.env','backend/.env.example','backend/src/config/env.js','src/lib/firebase.ts']) {
  const commits=git(['log','--all','--format=%H','--',file]).split(/\r?\n/).filter(Boolean);
  for(const commit of commits.slice(0,60)) {try{const data=git(['show',`${commit}:${file}`]);const before=inspected.length;scan(data,file,`history:${commit}`);if(inspected.length>before)historical.push({file,commit,candidates:inspected.length-before});}catch{}}
}
const parseEnv=text=>Object.fromEntries([...text.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/gm)].map(m=>[m[1],m[2].trim().replace(/^['"]|['"]$/g,'')]));
const locals=['.env','backend/.env'].filter(f=>fs.existsSync(path.join(root,f))).map(file=>({file,values:parseEnv(read(file))}));
const exposureLinks=[];
for(const file of ['.env.example','.env']){
  const revisions=git(['log','--all','--format=%H','--',file]).split(/\r?\n/).filter(Boolean).slice(0,60);
  for(const rev of revisions){let values;try{values=parseEnv(git(['show',`${rev}:${file}`]));}catch{continue;}
    for(const key of ['JWT_SECRET','GMAIL_PASS','MONGO_URI','MONGODB_URI'])if(values[key])exposureLinks.push({file,revision:rev,key,sameAsLocalFiles:locals.filter(l=>l.values[key]===values[key]).map(l=>l.file),placeholder:/user:pass@|username:password@|your_|sua_|configure|example\.com/i.test(values[key]),validity:'NOT_TESTED'});
  }
}
fs.writeFileSync(path.join(out,'exposure-links.json'),JSON.stringify({note:'Equality only, no secret values/fingerprints; matching a local file does not prove deployment configuration.',links:exposureLinks},null,2));
const artifactMeta=[];
for(const folder of ['dist','backend/logs','logs','backend/archive','archive','.github/workflows']){
  const full=path.join(root,folder);if(!fs.existsSync(full)){artifactMeta.push({folder,available:false});continue;}
  let count=0,bytes=0,skipped=0;const walk=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,entry.name);if(entry.isDirectory())walk(f);else if(entry.isFile()){count++;const stat=fs.statSync(f);bytes+=stat.size;const rel=path.relative(root,f).replaceAll('\\','/');if(stat.size<5e6&&/\.(?:js|map|html|json|ya?ml|log|txt)$/i.test(f))scan(fs.readFileSync(f,'utf8'),rel,'artifact-read-only');else skipped++;}}};walk(full);artifactMeta.push({folder,available:true,files:count,bytes,contentSkippedFiles:skipped,limit:'signature scan only; no user data copied'});
}
fs.writeFileSync(path.join(out,'secret-review.json'),JSON.stringify({at:new Date().toISOString(),localConfigurationMetadata:localMeta,refs:refs.length,historyScope:'all available refs; selected sensitive paths <=60 versions/path, not exhaustive blob history',historical,artifactMeta,candidates:inspected,warning:'Candidate is not a valid credential. Public Firebase API keys may be expected. No candidate used against any service.'},null,2));
const versions={};
for(const base of ['','backend/'])for(const pkg of ['express','express-rate-limit','mongoose','mongodb','firebase-admin','stripe','ws','jsonwebtoken','nodemailer','axios','vite']){
  const p=path.join(root,base,'node_modules',pkg,'package.json');if(fs.existsSync(p)){const j=JSON.parse(fs.readFileSync(p));versions[base+pkg]={version:j.version,engines:j.engines};}}
fs.writeFileSync(path.join(out,'versions.json'),JSON.stringify(versions,null,2));
if(process.argv.includes('--npm-audit')){
  const npmCli=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
  for(const base of ['', 'backend']){
    const run=spawnSync(process.execPath,['--use-system-ca',npmCli,'audit','--json','--ignore-scripts','--package-lock-only'],{cwd:path.join(root,base),encoding:'utf8',timeout:120000,maxBuffer:12e6,env:{...process.env,NODE_OPTIONS:'--use-system-ca'}});
    let data;try{data=JSON.parse(run.stdout);}catch{data={error:'AUDIT_UNAVAILABLE',exit:run.status,code:run.error?.code};}
    const safe={at:new Date().toISOString(),scope:base||'root',exit:run.status,metadata:data.metadata,error:data.error?{code:data.error.code||'AUDIT_UNAVAILABLE'}:undefined,vulnerabilities:data.vulnerabilities};
    fs.writeFileSync(path.join(out,`npm-audit-${base||'root'}.json`),JSON.stringify(safe,null,2));
    console.log('npm-audit',base||'root',run.status,JSON.stringify(data.metadata?.vulnerabilities||safe.error));
  }
}
const changed=[],missing=[];
for(const [file,before]of Object.entries(baseline.files)){if(!fs.existsSync(path.join(root,file))){missing.push(file);continue;}if(hash(fs.readFileSync(path.join(root,file)))!==before)changed.push(file);}
fs.writeFileSync(path.join(out,'integrity-check.json'),JSON.stringify({at:new Date().toISOString(),baselineFiles:Object.keys(baseline.files).length,changed,missing},null,2));
console.log(JSON.stringify({secretCandidates:inspected.length,trackedFiles:tracked.length,historyVersionsWithCandidates:historical.length,changedSinceBaseline:changed,missing}));
