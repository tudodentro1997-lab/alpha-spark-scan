import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {root,out} from './prepare.mjs';
const npm=path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
for(const base of ['', 'backend']){
  const run=spawnSync(process.execPath,['--use-system-ca',npm,'audit','--omit=dev','--json','--ignore-scripts','--package-lock-only'],{cwd:path.join(root,base),encoding:'utf8',timeout:120000,maxBuffer:12e6,env:{...process.env,NODE_OPTIONS:'--use-system-ca'}});
  let data;try{data=JSON.parse(run.stdout);}catch{data={error:{code:'AUDIT_UNAVAILABLE'}};}
  const safe={at:new Date().toISOString(),scope:base||'root',omitDev:true,exit:run.status,metadata:data.metadata,error:data.error?{code:data.error.code}:undefined,vulnerabilities:data.vulnerabilities};
  fs.writeFileSync(path.join(out,`npm-audit-${base||'root'}-production.json`),JSON.stringify(safe,null,2));
  console.log(base||'root',run.status,JSON.stringify(data.metadata?.vulnerabilities||safe.error));
}
