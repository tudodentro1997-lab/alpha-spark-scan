import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import express from 'express';
import jwt from 'jsonwebtoken';
import { sanitizeRadarStageForRead } from '../services/scanner/radarStageObservation.js';
import { phase2AnnotateSnapshot } from '../services/phase2ExperimentalResponse.js';

test('real auth middleware and Radar route keep unverified phase neutral', { timeout:process.env.PHASE2_RADAR_BROWSER === '1' ? 180000 : 30000 }, async () => {
  const context = vm.createContext({ process: { env: {} }, Date, console });
  const secret = 'isolated-research-secret-not-used-by-production';
  const users = {
    normal: { _id: 'normal', uid: 'normal', email: 'user@example.test', plano: 'free', unlockedSignals: [], isVerified: true },
    unlocked: { _id: 'unlocked', uid: 'unlocked', email: 'unlocked@example.test', plano: 'free', unlockedSignals: ['radar_r1'], isVerified: true },
    admin: { _id: 'admin', uid: 'admin', email: 'admin@example.test', plano: 'free', unlockedSignals: [], isVerified: true }
  };
  const userModel = { findOne: async query => users[query.uid || query._id] || null };
  let research = false;
  const observed = { _id: 'r1', symbol: 'BTC/USDT', exchange: 'binance', marketType: 'spot', opportunityId: 'o1',
    signal: 'LONG', keyLevel: 100, executionPlan: { secret: 'fixture' }, watcherState: 'WATCHING',
    stageObservation: { status: 'AVAILABLE', stage: 'CONTINUATION', opportunityId: 'o1', identity: { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' },
      operational: false, executionPermission: 'NOT_EVALUATED', technicalConfirmation: 'NOT_EVALUATED', entryCondition: 'NOT_EVALUATED',
      decisionAt: Date.now() - 1000, validUntil: Date.now() + 60000, snapshotHash: 'a'.repeat(64) } };
  const mocks = {
    '../config/firebase.js': { default: { apps: [] } }, 'jsonwebtoken': { default: jwt },
    '../config/env.js': { config: { jwtSecret: secret, adminEmail: 'admin@example.test' } },
    '../utils/logger.js': { default: { warn() {}, error() {} } },
    '../utils/response.js': { sendError: res => res.status(503).json({ success: false }) },
    '../utils/authSession.js': { firebaseSessionIsCurrent: () => false },
    '../models/User.js': { User: userModel }, express: { default: express },
    '../services/scanner/radarService.js': { radarService: { getActive: async () => [observed] } },
    '../config/saasRules.js': { PLAN_LIMITS: { FREE: { maxCoins: 3 } } },
    '../models/NexusRadarDetection.js': { NexusRadarDetection: {} }, '../models/Radar.js': { Radar: {} },
    '../services/nexusRadarHistoryService.js': { getNexusRadarMatchStats() {} },
    '../services/scanner/radarStageObservation.js': { sanitizeRadarStageForRead },
    '../services/phase2ExperimentalResponse.js': { phase2AnnotateSnapshot: (item, consumer, options) => phase2AnnotateSnapshot(item, consumer,
      { ...options, env: research ? { ANDROS_PHASE2_RESEARCH:'1', ANDROS_RESEARCH_ISOLATED:'1', NODE_ENV:'test' } : {} }) }
  };
  const modules = new Map();
  const load = async id => {
    if (modules.has(id)) return modules.get(id);
    if (id === '../middlewares/auth.js') {
      const source = fs.readFileSync('backend/src/middlewares/auth.js', 'utf8');
      const auth = new vm.SourceTextModule(source, { context, identifier: id,
        importModuleDynamically: async name => { const mod = await load(name); if (mod.status === 'unlinked') await mod.link(load); if (mod.status === 'linked') await mod.evaluate(); return mod; } });
      modules.set(id, auth); return auth;
    }
    if (!mocks[id]) throw new Error(`ISOLATED_IMPORT_DENIED:${id}`);
    const values = mocks[id], mod = new vm.SyntheticModule(Object.keys(values), function () {
      for (const [name, value] of Object.entries(values)) this.setExport(name, value);
    }, { context });
    modules.set(id, mod); return mod;
  };
  const route = new vm.SourceTextModule(fs.readFileSync('backend/src/routes/radarRoutes.js', 'utf8'), { context, identifier: 'radarRoutes.js' });
  await route.link(load); await route.evaluate();
  const app = express(); app.use('/api/radar', route.namespace.default);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const token = user => jwt.sign({ userId: user.uid, email: user.email, tokenUse: 'access' }, secret, { expiresIn: '5m' });
  const get = value => fetch(`http://127.0.0.1:${server.address().port}/api/radar`, { headers: value ? { authorization: `Bearer ${value}` } : {} });
  try {
    assert.equal((await get()).status, 401);
    assert.equal((await get('invalid-token-value')).status, 401);
    assert.equal((await get(jwt.sign({ userId: 'normal', email: users.normal.email, tokenUse: 'access' }, secret, { expiresIn: -1 }))).status, 401);
    const locked = await (await get(token(users.normal))).json();
    assert.equal(locked[0].isLocked, true);
    assert.equal(locked[0].keyLevel, null);
    assert.equal(locked[0].executionPlan, null);
    assert.equal(locked[0].stageObservation, undefined);
    assert.doesNotMatch(locked[0].reason, /pré-movimento/i);
    const unlocked = await (await get(token(users.unlocked))).json();
    assert.equal(unlocked[0].isLocked, false);
    assert.equal(unlocked[0].stageObservation.stage, 'CONTINUATION');
    const admin = await (await get(token(users.admin))).json();
    assert.equal(admin[0].stageObservation.stage, 'CONTINUATION');
    assert.equal(admin[0].experimentalPlanDiagnostic, undefined);
    research = true;
    const adminResearch = await (await get(token(users.admin))).json();
    assert.equal(adminResearch[0].experimentalPlanDiagnostic.status, 'INSUFFICIENT_DATA');
    assert.equal(adminResearch[0].experimentalPlanDiagnostic.operational, false);
    const { experimentalPlanDiagnostic: _diagnostic, ...unchangedRadar } = adminResearch[0];
    assert.deepEqual(unchangedRadar, admin[0]);
    const lockedResearch = await (await get(token(users.normal))).json();
    assert.equal(lockedResearch[0].experimentalPlanDiagnostic, undefined);
    observed.stageObservation.validUntil = Date.now() - 1;
    const expired = await (await get(token(users.unlocked))).json();
    assert.equal(expired[0].stageObservation.status, 'UNAVAILABLE');
    assert.equal(expired[0].stageObservation.stage, null);
    if (process.env.PHASE2_RADAR_BROWSER === '1') {
      const { createServer } = await import('vite');
      const { default:react } = await import('@vitejs/plugin-react-swc');
      const { chromium } = await import('@playwright/test');
      const path = await import('node:path');
      const root = process.cwd(), uiRoot = path.join(root, 'audit_results/andros_fase1_validacao_20261108/ui');
      const browser = await chromium.launch({ headless:true, args:['--disable-background-networking', '--disable-gpu', '--no-proxy-server', '--host-resolver-rules=MAP phase2.trycloudflare.com 127.0.0.1'] });
      const ui = await createServer({ configFile:false, root:uiRoot, envDir:uiRoot, envPrefix:'ANDROS_ISOLATED_AUDIT_', logLevel:'silent',
        cacheDir:path.join(uiRoot, `radar-phase2-cache-${process.pid}`), plugins:[react()],
        resolve:{ alias:[{ find:'@/context/AuthContext', replacement:path.join(uiRoot, 'auth-fixture.ts') },
          { find:'@/lib/firebase', replacement:path.join(uiRoot, 'phase2-firebase-fixture.ts') },
          { find:'@/lib/auth-api', replacement:path.join(uiRoot, 'phase1-auth-api-fixture.ts') }, { find:'@', replacement:path.join(root, 'src') }] },
        server:{ host:'127.0.0.1', allowedHosts:['phase2.trycloudflare.com'], port:0, hmr:false, fs:{ allow:[root] }, proxy:{ '/api/radar':`http://127.0.0.1:${server.address().port}` } } });
      try {
        await ui.listen();
        const origin = `http://phase2.trycloudflare.com:${ui.httpServer.address().port}`;
        const cases = [
          { id:'radar-plan', direction:'LONG', plan:{ validUntil:Date.now()+60000, entry:{ price:100 }, stop:{ price:90 }, targets:[{ price:120 }] }, enabled:true, status:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
          { id:'radar-no-plan', direction:'NO_TRADE', plan:null, enabled:true, status:'NO_PLAN', text:'Sem plano direcional' },
          { id:'radar-off', direction:'LONG', plan:{ validUntil:Date.now()+60000, entry:{ price:100 }, stop:{ price:90 }, targets:[{ price:120 }] }, enabled:false },
        ];
        for (const item of cases) {
          research = item.enabled;
          Object.assign(observed, { _id:item.id, rawSignal:item.direction, tradePlan:item.plan,
            firstDetectedAt:'2026-01-01T00:00:00.000Z', stageObservation:null, price:100, score100:80,
            readyToExecute:false, isExecutable:false, finalExecutionDecision:{ status:'BLOCKED', isExecutable:false } });
          const browserContext = await browser.newContext({ viewport:{ width:390, height:844 } });
          try {
            const attemptedOrders = [];
            await browserContext.addInitScript(value => localStorage.setItem('auth_token', value), token(users.admin));
            await browserContext.addInitScript(() => {
              const original = window.fetch.bind(window);
              window.fetch = async (...args) => {
                const response = await original(...args);
                const url = new URL(typeof args[0] === 'string' ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url, location.href);
                if (response.ok && url.pathname === '/api/radar') {
                  const items = await response.clone().json();
                  document.documentElement.dataset.fixtureId = String(items[0]?._id || '');
                  document.documentElement.dataset.fixtureTime = String(items[0]?.firstDetectedAt || '');
                }
                return response;
              };
            });
            await browserContext.routeWebSocket('**/*', socket => socket.close());
            await browserContext.route('**/*', request => {
              const target = new URL(request.request().url());
              if (/\/execute(?:-manual)?(?:\/|$)|\/orders?(?:\/|$)/i.test(target.pathname)) attemptedOrders.push(target.pathname);
              if (target.origin !== origin || (target.pathname.startsWith('/api/') && target.pathname !== '/api/radar')) return request.abort();
              return request.continue();
            });
            const page = await browserContext.newPage(), errors = [];
            page.on('pageerror', error => errors.push(error.message));
            const received = page.waitForResponse(r => new URL(r.url()).pathname === '/api/radar' && r.status() === 200, { timeout:30000 });
            await page.goto(origin, { waitUntil:'domcontentloaded' });
            const response = await received, body = await response.json();
            assert.equal(body[0]._id, item.id);
            assert.equal(body[0].firstDetectedAt, '2026-01-01T00:00:00.000Z');
            await page.waitForFunction(id => document.documentElement.dataset.fixtureId === id && document.documentElement.dataset.fixtureTime === '2026-01-01T00:00:00.000Z', item.id);
            await page.getByText('BTC', { exact:true }).first().waitFor();
            const panel = page.getByRole('region', { name:'Diagnóstico experimental do plano' });
            if (item.enabled) {
              assert.equal(body[0].experimentalPlanDiagnostic.status, item.status);
              assert.equal(body[0].experimentalPlanDiagnostic.operational, false);
              assert.equal(body[0].experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
              await panel.waitFor();
              assert.match(await panel.innerText(), new RegExp(item.text));
              assert.match(await panel.innerText(), /Nao autoriza entrada/);
              assert.equal(await panel.locator('button').count(), 0);
            } else {
              assert.equal(body[0].experimentalPlanDiagnostic, undefined);
              await page.waitForTimeout(300);
              assert.equal(await panel.count(), 0);
            }
            assert.deepEqual(errors, []);
            assert.deepEqual(attemptedOrders, []);
            await page.evaluate(() => document.fonts.ready);
            fs.writeFileSync(`audit_results/andros_fase1_validacao_20261108/radar_phase2_${process.pid}_${item.id}.png`, await page.screenshot({ fullPage:true, animations:'disabled' }), { flag:'wx' });
          } finally { await browserContext.close(); }
        }
      } finally { await ui.close(); await browser.close(); }
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
