import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import ts from 'typescript';
import {root,out} from './prepare.mjs';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const raw=JSON.parse(read('audit_results/security_prelaunch_2026_10_25/route-matrix.json'));
const costs={analise_simples:10,analise_fundamental:15,sinal_print:15,scan_simples:20,scan_fundamental:25,scan_icos:30};
const rows=raw.matrix.map(r=>{
  const chain=[...r.routerMiddleware,...r.handlers].join(' '),p=r.path;
  let permission=chain.includes('requireAdmin')?'ADMIN':chain.includes('requireAuth')?'AUTHENTICATED':'PUBLIC';
  if(p.startsWith('/api/bot/'))permission=p==='/api/bot/btc-macro-compass'?'AUTHENTICATED':'ADMIN';
  const feature=/requireCredits\('([^']+)'/.exec(chain)?.[1];
  let cost=feature?costs[feature]:'No per-request credit debit identified in route';let debit=feature?'requireCredits -> saasManager.consumeCredits before handler':'N/A';
  if(p.endsWith('/unlock')){cost=p.includes('auto-signals')?20:p.includes('opportunities')?'20 auto / 30 Radar':20;debit='controller -> UserUnlock pending -> consumeCredits -> completed/user grant';}
  let owner='Shared public market data';
  if(/^\/api\/(auth|chart|hold-list|nexus\/me|performance)/.test(p))owner='req.user.uid/email; see report for Firebase alias risk';
  if(permission==='ADMIN')owner='Server-configured owner; global operational scope';
  if(p.includes('/stripe/'))owner='Signed Stripe object client_reference_id/subscription + authenticated owner on verify';
  let sideEffect=r.method==='GET'?'Read; underlying provider/cache/GET upserts may do work':'Mutation/provider work';
  if(feature)sideEffect='Credit debit + paid provider/cache work + possible refund';
  if(p.includes('/stripe/webhook')||p.includes('/stripe/verify-session'))sideEffect='May grant credits/plan';
  if(p.includes('/auth/me')||p.includes('/auth/wallet'))sideEffect='Read profile; daily wallet refresh may write';
  if(p==='/api/nexus/me/status')sideEffect='Settings upsert + possible exchange balance query';
  if(p.endsWith('/fundamental')||p.endsWith('/analyze'))sideEffect+='; potentially expensive analysis';
  const dedicated=chain.includes('analysisLimiter');const admin=chain.includes('adminLimiter')||(p.startsWith('/api/bot/')&&p!=='/api/bot/btc-macro-compass');
  let limit=dedicated?'30/authenticated-user/15min':admin?'60/user/min + global API':'Global API: 900/signed user/15min or300/IP/15min (dedicated auth routes excepted)';
  if(p.startsWith('/api/auth/')&&r.method==='POST'&&!p.includes('logout')&&!p.includes('/me/'))limit+='; auth ingress300/IP, attempt15/IP+email (refresh lacks attempt limiter)';
  if(p.includes('/stripe/webhook'))limit+='; webhook30/IP/min';
  if(p.includes('/exchanges/binance'))limit+='; credential10/IP/15min';
  return{...r,permission,resource:p.split('/').slice(0,4).join('/'),identity:permission==='PUBLIC'?'None':owner,ownership:owner,cost,debit,limit,sideEffect,validation:'STATIC_SOURCE_MAPPING; selected endpoints exercised in results.json'};
});
for(const [event,permission,cost,sideEffect]of [['SUBSCRIBE','ANONYMOUS_ALLOWED',0,'Adds arbitrary channel without allowlist'],['SCAN_RESULT','ANONYMOUS_SUBSCRIBER',0,'Full analysis broadcast'],['SCAN_COMPLETE','ANONYMOUS_SUBSCRIBER',0,'Scanner results broadcast'],['START_SCAN','CACHED_ADMIN',0,'Callback -> forceRestart scanner; may request execution'],['STOP_SCAN','CACHED_ADMIN',0,'Stop shared scanner'],['PING','ANONYMOUS_ALLOWED',0,'PONG']])rows.push({method:'WS',path:'/ws:'+event,file:'backend/src/services/websocket/index.js',permission,identity:'connection-time optional token; no revalidation',resource:'global channels/scanner',ownership:'No per-user broadcast projection',cost,debit:'None',limit:'No application connection/message/channel quotas; default maxPayload100MiB',sideEffect,validation:'source + isolated WebSocket tests'});
for(const [route,flag]of [['/internal/metrics','METRICS_ENABLED'],['/admin/internal/queues/*','BULL_BOARD_ENABLED']])rows.push({method:'GET',path:route,permission:'ADMIN_IF_ENABLED',identity:'requireAdmin',resource:'internal metrics/queues',ownership:'global admin',cost:0,debit:'None',limit:'adminLimiter60/user/min',sideEffect:'inspection only; disabled by default; queue payload redacted',validation:'static source only',flag});
fs.writeFileSync(path.join(out,'endpoint-audit-matrix.json'),JSON.stringify(rows,null,2));
const keys=['method','path','permission','identity','resource','ownership','cost','debit','limit','sideEffect','file','line','validation'];
const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
fs.writeFileSync(path.join(out,'endpoint-audit-matrix.csv'),[keys.join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\n'));
const schedulerFile='backend/src/services/schedulerService.js',scheduler=read(schedulerFile),ast=ts.createSourceFile(schedulerFile,scheduler,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),timers=[];
function visit(node){if(ts.isCallExpression(node)&&['setInterval','setTimeout'].includes(node.expression.getText(ast))){timers.push({file:schedulerFile,line:ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1,type:node.expression.getText(ast),intervalExpression:node.arguments[1]?.getText(ast),context:node.parent?.getText(ast).split('\n')[0],identity:'server scheduler; no browser identity',creditPolicy:'shared collection is not a per-user purchase; hourly billing function currently returns before work',validation:'STATIC_ONLY; scheduler not started in audit'});}ts.forEachChild(node,visit);}visit(ast);
fs.writeFileSync(path.join(out,'scheduler-matrix.json'),JSON.stringify({timers,queue:{name:'NexusTradeMonitor',consumer:'backend/src/services/queue/tradeWorker.js',producer:'tradeQueue.js',workerImportedAtBoot:false,inspectionFlag:'BULL_BOARD_ENABLED',validation:'STATIC_ONLY; Redis not contacted'}},null,2));
const probes=JSON.parse(read('audit_results/security_prelaunch_2026_10_25/results.json')).results;
fs.writeFileSync(path.join(out,'results.csv'),['id,status,expected,evidence',...probes.map(r=>[r.id,r.status,r.expected,JSON.stringify(r)].map(quote).join(','))].join('\n'));
const notes=['README.md','mapa_mental.md','01_central/memoria_principal.md','01_central/regras_para_ia.md','01_central/arquitetura_atual.md','03_nexus_execucao/motor_de_analise.md','03_nexus_execucao/motor_visao_geral.md','03_nexus_execucao/regras_nexus.md','03_nexus_execucao/backtest.md','05_historico_auditorias/bugs_abertos.md','05_historico_auditorias/decisoes_importantes.md','05_historico_auditorias/changelog.md','04_infra_dados/auth_login.md','04_infra_dados/planos_e_creditos.md','04_infra_dados/banco_de_dados.md','04_infra_dados/seguranca.md','04_infra_dados/infraestrutura.md','04_infra_dados/testes_pre_lancamento.md','04_infra_dados/play_billing.md'];
const manifest=notes.map(p=>{const file='docs/brain/'+p,text=read(file);return{file,bytes:Buffer.byteLength(text),sha256:crypto.createHash('sha256').update(text).digest('hex'),lines:text.split('\n').length,review:p.startsWith('05_')||p.endsWith('backtest.md')?'historical index + task-relevant sections; not evidence of current correctness':'task instructions/context reviewed'};});
fs.writeFileSync(path.join(out,'brain-review.json'),JSON.stringify(manifest,null,2));
const baseline=JSON.parse(read('audit_results/security_prelaunch_2026_10_25/baseline.json'));
const changed=[],missing=[];for(const[file,before]of Object.entries(baseline.files)){if(!fs.existsSync(path.join(root,file))){missing.push(file);continue;}const now=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');if(now!==before)changed.push(file);}
fs.writeFileSync(path.join(out,'integrity-check.json'),JSON.stringify({at:new Date().toISOString(),baselineFiles:Object.keys(baseline.files).length,changed,missing},null,2));
const syntax=fs.readdirSync(path.join(root,'backend/src/tests/securityPrelaunch20261025')).filter(p=>p.endsWith('.mjs')).map(p=>{const run=spawnSync(process.execPath,['--check',path.join(root,'backend/src/tests/securityPrelaunch20261025',p)],{encoding:'utf8'});return{file:p,status:run.status===0?'PASS':'FAIL',exit:run.status};});
fs.writeFileSync(path.join(out,'syntax-checks.json'),JSON.stringify(syntax,null,2));
const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const verification={at:new Date().toISOString(),head:git(['rev-parse','HEAD']),branch:git(['branch','--show-current']),headUnchanged:git(['rev-parse','HEAD'])===baseline.head,
  operationalFilesChanged:changed.filter(p=>!p.startsWith('docs/brain/')),missing,
  notesChangedByAudit:changed.filter(p=>p.startsWith('docs/brain/')&&!p.includes('/.obsidian/')),
  concurrentMetadataPreserved:changed.filter(p=>p.includes('/.obsidian/')),
  probes:{total:probes.length,statuses:Object.fromEntries([...new Set(probes.map(p=>p.status))].map(s=>[s,probes.filter(p=>p.status===s).length]))},
  previouslyObservedExistingTests:{auditDate:'2026-10-25',executedByThisGenerator:false,credentialVault:{pass:2,fail:0},frontendSessionApiLogin:{files:3,pass:19,fail:0,initialAttempt:'sandbox/esbuild read denied; same tests succeeded on authorized retry'}},
  previouslyObservedProcessCheck:{auditDate:'2026-10-25',executedByThisGenerator:false,cim:'ACCESS_DENIED; not used as proof',getProcess:'no mongod process present'},
  cleanup:{temporaryZipRemoved:!fs.existsSync(path.join(out,'mongo-disposable.zip')),mongoExecutableRetained:fs.existsSync(path.join(out,'mongo-bin/mongod.exe'))},syntax,
  securityVerdict:'NO_GO; successful probe execution is not a security pass',scope:'No production changes, no real account database/payment/order/provider call'};
fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify(verification,null,2));
const artifacts=['baseline.json','results.json','results.csv','environment.json','endpoint-audit-matrix.json','endpoint-audit-matrix.csv','scheduler-matrix.json','secret-review.json','exposure-links.json','versions.json','npm-audit-root.json','npm-audit-backend.json','npm-audit-root-production.json','npm-audit-backend-production.json','brain-review.json','integrity-check.json','syntax-checks.json','verification.json'];
const hashes=artifacts.map(file=>{const bytes=fs.readFileSync(path.join(out,file));return{file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};});
fs.writeFileSync(path.join(out,'artifact-manifest.json'),JSON.stringify({at:new Date().toISOString(),artifacts:hashes},null,2));
console.log(JSON.stringify({http:raw.matrix.length,totalMatrix:rows.length,schedulerTimers:timers.length,syntax,changedSinceBaseline:changed,missing}));
