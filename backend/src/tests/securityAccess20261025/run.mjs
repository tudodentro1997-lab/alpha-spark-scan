import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import WebSocket from 'ws';
import {harness} from '../securityPrelaunch20261025/harness.mjs';
import {replicaMongo} from '../securityFinance20261025/mongo.mjs';
import {out,root,sha} from './prepare.mjs';
fs.mkdirSync(out,{recursive:true});
const baseline=process.argv.includes('--baseline');
if (baseline && fs.existsSync(path.join(out,'baseline-tests.json'))) throw new Error('BASELINE_TESTS_ALREADY_EXISTS');
const results=[],sockets=[];let db,server,service;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,ms=2000){const end=Date.now()+ms;while(!fn()){if(Date.now()>end)throw new Error('TEST_WAIT_TIMEOUT');await delay(5);}}
async function check(id,fn){try{await fn();results.push({id,status:'PASS'});}catch(e){results.push({id,status:'FAIL',error:String(e.message).slice(0,400)});}console.log(id,results.at(-1).status);}
try{
  db=await replicaMongo();const rt=await harness(db.connection,{},['backend/src/services/creditOperations.js','backend/src/services/entitlementService.js']);
  const {User}=await rt.ns('backend/src/models/User.js');
  const {requireAuth,requireAdmin}=await rt.ns('backend/src/middlewares/auth.js');
  const {adminAuditLog}=await rt.ns('backend/src/middlewares/adminAuditLog.js');
  const app=express();app.use(express.json({limit:'32kb'}));
  app.get('/private',requireAuth,(req,res)=>res.json({uid:req.user.uid,isAdmin:req.user.isAdmin}));
  app.get('/admin',requireAuth,requireAdmin,(_req,res)=>res.json({ok:true}));
  app.post('/admin-log',requireAuth,requireAdmin,adminAuditLog,(_req,res)=>res.json({ok:true}));
  app.use('/api/radar',(await rt.ns('backend/src/routes/radarRoutes.js')).default);
  for(const model of Object.values(db.connection.models)){await model.createCollection();await model.createIndexes();}
  const owner=await User.create({uid:'fixture-owner',email:rt.env.ADMIN_EMAIL});
  const a=await User.create({uid:'fixture-a',email:'a@example.invalid'});
  const b=await User.create({uid:'fixture-b',email:'b@example.invalid'});
  const token=(u,claims={})=>jwt.sign({userId:String(u._id),email:u.email,tokenVersion:u.tokenVersion||0,tokenUse:'access',...claims},rt.env.JWT_SECRET,{expiresIn:'5m'});
  const ownerToken=token(owner),aToken=token(a),bToken=token(b);
  server=http.createServer(app);server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;rt.config.corsOrigin=base;rt.config.allowedOrigin=base;
  const request=async(route,t,body)=>{const r=await fetch(base+route,{method:body?'POST':'GET',headers:{...(t?{Authorization:`Bearer ${t}`} :{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5000)});return{status:r.status,body:await r.json()};};
  const firebase=(name,u,extra={})=>{rt.firebaseTokens.set(name,{uid:u.uid,email:u.email,email_verified:true,auth_time:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300,...extra});return name;};
  await check('anonymous denied',async()=>assert.equal((await request('/admin')).status,401));
  await check('ordinary user denied admin',async()=>assert.equal((await request('/admin',aToken)).status,403));
  await check('legitimate admin allowed',async()=>assert.equal((await request('/admin',ownerToken)).status,200));
  await check('refresh is not access',async()=>assert.equal((await request('/private',token(a,{tokenUse:'refresh'}))).status,401));
  await check('signed subject cannot fall back to different email',async()=>assert.equal((await request('/admin',token(a,{userId:'fixture-missing',email:owner.email}))).status,401));
  await check('email-only JWT denied',async()=>assert.equal((await request('/admin',jwt.sign({email:owner.email},rt.env.JWT_SECRET,{expiresIn:'5m'}))).status,401));
  await check('unverified Firebase never admin',async()=>assert.equal((await request('/admin',firebase('fixture-unverified-admin',owner,{email_verified:false}))).status,401));
  await check('verified Firebase uid must be locally linked',async()=>assert.equal((await request('/private',firebase('fixture-wrong-uid',a,{uid:'not-linked'}))).status,401));
  await check('linked verified Firebase works',async()=>{const r=await request('/private',firebase('fixture-linked',a));assert.equal(r.status,200);assert.equal(r.body.uid,a.uid);assert.equal(r.body.isAdmin,false);});
  await check('Firebase email and canonical account agree',async()=>assert.equal((await request('/admin',firebase('fixture-email-mismatch',a,{email:owner.email}))).status,401));
  await check('Firebase checks revocation at SDK boundary',async()=>{await request('/private',firebase('fixture-revocation-check',a));assert.equal(rt.calls.filter(x=>x.op==='firebase.verifyIdToken').at(-1).checkRevoked,true);});
  await check('local logout cutoff rejects old Firebase session',async()=>{
    await User.collection.updateOne({_id:b._id},{$set:{sessionRevokedAt:new Date()}});
    const r=await request('/private',firebase('fixture-before-logout',b,{auth_time:Math.floor(Date.now()/1000)-60}));assert.equal(r.status,401);
    await User.collection.updateOne({_id:b._id},{$unset:{sessionRevokedAt:''}});
  });
  await check('Google exchange cannot resurrect a logged out Firebase session',async()=>{
    const {authService}=await rt.ns('backend/src/services/auth/index.js');
    await User.updateOne({_id:b._id},{$set:{sessionRevokedAt:new Date()}});
    const old=firebase('fixture-old-google-login',b,{auth_time:Math.floor(Date.now()/1000)-60});
    await assert.rejects(()=>authService.googleLogin(b.uid,b.email,'Fixture',null,old),/novamente/);
    await User.updateOne({_id:b._id},{$set:{sessionRevokedAt:new Date(Date.now()-5000)}});
    const fresh=firebase('fixture-new-google-login',b);
    const r=await authService.googleLogin('ignored-body-uid','ignored@example.invalid','ignored',null,fresh);
    assert.ok(r.token);assert.equal(r.user.email,b.email);
    await User.updateOne({_id:b._id},{$set:{sessionRevokedAt:null}});
  });
  await check('local logout version increments atomically',async()=>{
    const {authService}=await rt.ns('backend/src/services/auth/index.js');
    const temporary=await User.create({uid:'fixture-logout',email:'logout@example.invalid'});
    await Promise.all([authService.logout(temporary.email),authService.logout(temporary.email)]);
    const r=await User.findById(temporary._id);assert.equal(r.tokenVersion,2);assert.ok(r.sessionRevokedAt);
  });
  await check('credential log contains no field aliases or free text secrets',async()=>{
    const n=rt.logs.length,canary='ISOLATED_SECRET_CANARY_20261025';
    const r=await request('/admin-log',ownerToken,{geminiKey:canary,nested:{api_secret:canary},apiKey:canary,notes:canary,active:true});assert.equal(r.status,200);assert.equal(rt.logs.slice(n).some(x=>x.message.includes(canary)),false);
  });
  await check('audit log excludes dynamic path and query secrets',async()=>{
    const n=rt.logs.length,canary='ISOLATED_PATH_SECRET_CANARY';
    adminAuditLog({user:{userId:String(owner._id)},method:'POST',baseUrl:'/api',route:{path:'/admin/:credential'},originalUrl:`/api/admin/${canary}?token=${canary}`,body:{}},{},()=>{});
    assert.equal(rt.logs.slice(n).some(x=>x.message.includes(canary)),false);
  });
  await check('logout cutoff fails closed when provider auth time is missing',async()=>{
    const {firebaseSessionIsCurrent}=await rt.ns('backend/src/utils/authSession.js');
    assert.equal(firebaseSessionIsCurrent({sessionRevokedAt:new Date()},undefined),false);
    assert.equal(firebaseSessionIsCurrent({sessionRevokedAt:new Date()},{auth_time:NaN}),false);
    assert.equal(firebaseSessionIsCurrent({sessionRevokedAt:null},undefined),true);
  });
  const {NexusRadarDetection}=await rt.ns('backend/src/models/NexusRadarDetection.js');
  const {Types}=await import('mongoose');
  const detection=await NexusRadarDetection.create({radarEntryId:new Types.ObjectId(),market:'spot',symbol:'FIX/USDT',normalizedSymbol:'FIXUSDT',direction:'LONG',timeframe:'15m',detectedPrice:100,detectedAt:new Date(),validUntil:new Date(Date.now()+60000),expiresAt:new Date(Date.now()+3600000),structuralContext:{entryLow:99},invalidationPrice:95});
  await check('locked radar history denied',async()=>assert.equal((await request('/api/radar/detections/'+detection._id,aToken)).status,403));
  await check('unlocked radar history allowed',async()=>{await User.updateOne({_id:a._id},{$addToSet:{unlockedSignals:`radar_${detection.radarEntryId}`}});const r=await request('/api/radar/detections/'+detection._id,aToken);assert.equal(r.status,200);assert.equal(r.body.data.detection.invalidationPrice,95);});
  await check('other account cannot reuse radar unlock',async()=>{
    assert.equal((await request('/api/radar/detections/'+detection._id,bToken)).status,403);
    const legacy={_id:new Types.ObjectId(),email:'legacy-radar@example.invalid',isVerified:true};
    await User.collection.insertOne(legacy);
    await User.create({uid:String(legacy._id),email:'uid-alias@example.invalid',unlockedSignals:[`radar_${detection.radarEntryId}`]});
    assert.equal((await request('/api/radar/detections/'+detection._id,token(legacy))).status,403);
    const radar=rt.mocks.get('backend/src/services/scanner/radarService.js').radarService,original=radar.getActive;
    radar.getActive=async()=>[{_id:detection.radarEntryId,symbol:'FIX/USDT',marketType:'spot',executionPlan:{entry:777}}];
    try{const listed=await request('/api/radar',token(legacy));assert.equal(listed.status,200);assert.equal(listed.body[0].isLocked,true);}finally{radar.getActive=original;}
    await User.updateOne({_id:legacy._id},{$addToSet:{unlockedSignals:`radar_${detection.radarEntryId}`}});
    assert.equal((await request('/api/radar/detections/'+detection._id,token(legacy))).status,200);
  });
  service=(await rt.ns('backend/src/services/websocket/index.js')).webSocketService;service.initialize(server);
  const connect=async({token:headerToken,query,origin=base,allowRejected=false}={})=>{
    const ws=new WebSocket(base.replace('http:','ws:')+'/ws'+(query?'?token='+encodeURIComponent(query):''),{headers:headerToken?{Authorization:`Bearer ${headerToken}`}:{},origin});
    sockets.push(ws);const messages=[];let error,closeCode;ws.on('error',e=>error=e);ws.on('close',code=>closeCode=code);ws.on('message',m=>messages.push(JSON.parse(m)));
    await wait(()=>error||closeCode||messages.some(m=>m.type==='CONNECTED'));if(error)throw error;
    if(closeCode&&!allowRejected)throw new Error(`CLOSED_BEFORE_HANDSHAKE_${closeCode}`);return{ws,messages,closeCode};
  };
  const send=async(c,m)=>{c.ws.send(JSON.stringify(m));await delay(40);};
  const broadcast=async(type,data,channel)=>{await service.broadcast(type,data,channel);await delay(40);};
  await check('WS query never carries authority',async()=>{const c=await connect({query:ownerToken});assert.equal(c.messages[0].data.authenticated,false);c.ws.close();});
  await check('WS rejects untrusted Origin',async()=>{let rejected=false;try{await connect({origin:'https://untrusted.example.invalid'});}catch{rejected=true;}assert.equal(rejected,true);});
  await check('anonymous cannot subscribe to raw scans',async()=>{const c=await connect();await send(c,{type:'SUBSCRIBE',data:{channel:'scans'}});await broadcast('SCAN_RESULT',{entry:100,secretCanary:true},'scans');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'),false);c.ws.close();});
  await check('ordinary user cannot receive raw scans',async()=>{const c=await connect({token:aToken});await send(c,{type:'SUBSCRIBE',data:{channel:'scans'}});await broadcast('SCAN_RESULT',{entry:100},'scans');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'),false);c.ws.close();});
  const admin=await connect({token:ownerToken});
  await check('valid admin receives raw scan',async()=>{await send(admin,{type:'SUBSCRIBE',data:{channel:'scans'}});await broadcast('SCAN_RESULT',{entry:123},'scans');assert.equal(admin.messages.some(m=>m.type==='SCAN_RESULT'&&m.data.entry===123),true);});
  await check('browser authentication frame is supported',async()=>{const c=await connect();await send(c,{type:'AUTHENTICATE',data:{token:ownerToken}});assert.equal(c.messages.some(m=>m.type==='AUTHENTICATED'&&m.data.isAdmin),true);c.ws.close();});
  await check('identity switch clears old subscriptions',async()=>{const c=await connect({token:ownerToken});await send(c,{type:'SUBSCRIBE',data:{channel:'scans'}});await send(c,{type:'AUTHENTICATE',data:{token:aToken}});await broadcast('SCAN_RESULT',{entry:456},'scans');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'),false);c.ws.close();});
  await check('unknown broadcasts fail closed',async()=>{const c=await connect();await broadcast('UNKNOWN_PRIVATE_EVENT',{secretCanary:true},null);assert.equal(c.messages.some(m=>m.type==='UNKNOWN_PRIVATE_EVENT'),false);c.ws.close();});
  await check('public quote projects fields',async()=>{const c=await connect();await send(c,{type:'SUBSCRIBE',data:{channel:'price:BTCUSDT'}});await broadcast('PRICE_UPDATE',{exchange:'binance',symbol:'BTCUSDT',price:100,secretCanary:'never'},'price:BTCUSDT');const m=c.messages.find(m=>m.type==='PRICE_UPDATE');assert.ok(m);assert.equal('secretCanary' in m.data,false);c.ws.close();});
  await check('invalid channel is not retained',async()=>{const c=await connect();await send(c,{type:'SUBSCRIBE',data:{channel:'not-a-channel'}});assert.equal([...service.clients.values()].some(x=>x.channels.has('not-a-channel')),false);c.ws.close();});
  await check('channel count is bounded',async()=>{const c=await connect();for(let i=0;i<40;i++)c.ws.send(JSON.stringify({type:'SUBSCRIBE',data:{channel:`price:FIX${i}`}}));await delay(100);const max=Math.max(0,...[...service.clients.values()].map(x=>x.channels.size));assert.ok(max<=32);c.ws.close();});
  await check('message payload limit is explicit and small',async()=>assert.ok(service.wss.options.maxPayload<=16*1024));
  await check('oversized WebSocket message is closed before callback',async()=>{
    const c=await connect(),closed=once(c.ws,'close');
    c.ws.send('X'.repeat(17*1024));const [code]=await closed;assert.equal(code,1009);
  });
  await check('message rate is bounded per connection',async()=>{
    const c=await connect(),closed=once(c.ws,'close');
    for(let i=0;i<61;i++)c.ws.send(JSON.stringify({type:'PING'}));
    const [code]=await closed;assert.equal(code,1008);
  });
  await check('concurrent sockets cannot exceed per-account connection cap',async()=>{
    const clients=await Promise.all(Array.from({length:6},()=>connect({token:bToken,allowRejected:true})));
    await delay(60);
    const accepted=[...service.clients.values()].filter(x=>x.user?.userId===String(b._id));
    assert.equal(accepted.length,service.limits.maxConnectionsPerUser);
    assert.equal(clients.filter(c=>c.messages[0]?.data.authenticated).length,service.limits.maxConnectionsPerUser);
    assert.equal(clients.filter(c=>c.closeCode===1008).length,2);
    clients.forEach(c=>c.ws.close());
  });
  await check('revoked admin receives no protected delivery',async()=>{await User.updateOne({_id:owner._id},{$inc:{tokenVersion:1}});assert.equal((await request('/admin',ownerToken)).status,401);await broadcast('SCAN_RESULT',{entry:999},'scans');assert.equal(admin.messages.some(m=>m.type==='SCAN_RESULT'&&m.data.entry===999),false);});
  await check('revoked admin cannot start scanner',async()=>{let n=0;service.setOnScanRequested(()=>n++);if(admin.ws.readyState===WebSocket.OPEN)await send(admin,{type:'START_SCAN',data:{}});assert.equal(n,0);});
  await check('ordinary user cannot start scanner',async()=>{const c=await connect({token:aToken});let n=0;service.setOnScanRequested(()=>n++);await send(c,{type:'START_SCAN',data:{}});assert.equal(n,0);c.ws.close();});
  await check('current admin legitimate command survives',async()=>{const refreshed=await User.findById(owner._id),c=await connect({token:token(refreshed)});let n=0;service.setOnScanRequested(()=>n++);await send(c,{type:'START_SCAN',data:{options:{mode:'safe',market:'spot',scanScope:'fast_discovery',executeNexus:false}}});assert.equal(n,1);c.ws.close();});
  await check('database outage drops protected data but preserves recoverable connection',async()=>{
    const refreshed=await User.findById(owner._id),c=await connect({token:token(refreshed)});await send(c,{type:'SUBSCRIBE',data:{channel:'scans'}});
    const original=User.findOne;User.findOne=async()=>{throw new Error('ISOLATED_DATABASE_OUTAGE');};
    try{await broadcast('SCAN_RESULT',{entry:777},'scans');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'),false);}finally{User.findOne=original;}
    await broadcast('SCAN_RESULT',{entry:778},'scans');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'&&m.data.entry===778),true);c.ws.close();
  });
  await check('protected broadcast cannot bypass scan permission by changing channel',async()=>{
    const c=await connect();await send(c,{type:'SUBSCRIBE',data:{channel:'price:BTCUSDT'}});
    await broadcast('SCAN_RESULT',{entry:555},'price:BTCUSDT');assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'),false);c.ws.close();
  });
  await check('invalid command cannot reach callback',async()=>{
    const refreshed=await User.findById(owner._id),c=await connect({token:token(refreshed)});let n=0;service.setOnScanRequested(()=>n++);
    await send(c,{type:'START_SCAN',data:{options:{market:'invalid',executeNexus:'true'}}});assert.equal(n,0);c.ws.close();
  });
  await check('authentication attempts are bounded per socket',async()=>{
    const c=await connect();const closed=once(c.ws,'close');for(let i=0;i<4;i++)c.ws.send(JSON.stringify({type:'AUTHENTICATE',data:{token:'invalid-fixture-token'}}));
    const [code]=await closed;assert.equal(code,1008);
  });
  await check('identity change during pending broadcast invalidates old authority',async()=>{
    const refreshed=await User.findById(owner._id),c=await connect({token:token(refreshed)});await send(c,{type:'SUBSCRIBE',data:{channel:'scans'}});
    const original=User.findOne;let blocked=false,started=false,release;
    const gate=new Promise(resolve=>release=resolve);
    User.findOne=async function(query,...args){const doc=await original.call(this,query,...args);if(String(query?._id)===String(owner._id)&&!blocked){blocked=true;started=true;await gate;}return doc;};
    try{
      const pending=service.broadcast('SCAN_RESULT',{entry:4242},'scans');await wait(()=>started);
      await send(c,{type:'AUTHENTICATE',data:{token:aToken}});release();await pending;await delay(40);
      assert.equal(c.messages.some(m=>m.type==='SCAN_RESULT'&&m.data.entry===4242),false);
    }finally{User.findOne=original;release?.();c.ws.close();}
  });
}finally{
  for(const s of sockets)s.terminate();
  if(service){clearInterval(service.heartbeatInterval);service.wss?.close();}
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  if(db)await db.close();
}
const sources=['backend/src/middlewares/auth.js','backend/src/middlewares/adminAuditLog.js','backend/src/services/websocket/index.js','backend/src/routes/radarRoutes.js'];
const summary={at:new Date().toISOString(),baseline,node:process.version,realMongo:true,remoteProviders:'MOCKED',passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,results,hashes:Object.fromEntries(sources.map(p=>[p,sha(fs.readFileSync(path.join(root,p)))]))};
fs.writeFileSync(path.join(out,baseline?'baseline-tests.json':'candidate-tests.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify({passed:summary.passed,failed:summary.failed}));if(summary.failed)process.exitCode=1;
