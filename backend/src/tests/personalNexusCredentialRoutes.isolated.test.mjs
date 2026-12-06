import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Load the real router with isolated collaborators: no app startup, environment,
// database, external requests or actual exchange credentials.
async function loadRoutes() {
  const routes = [];
  const calls = [];
  const router = {
    use(...handlers) { routes.push({ method: 'USE', handlers }); },
    get(path, ...handlers) { routes.push({ method: 'GET', path, handlers }); },
    post(path, ...handlers) { routes.push({ method: 'POST', path, handlers }); },
    patch(path, ...handlers) { routes.push({ method: 'PATCH', path, handlers }); },
    delete(path, ...handlers) { routes.push({ method: 'DELETE', path, handlers }); }
  };
  const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'AUTH_REQUIRED' });
  const requireAdmin = (req, res, next) => req.user?.isAdmin ? next() : res.status(403).json({ error: 'ADMIN_REQUIRED' });
  const noop = (_req, _res, next) => next();
  const fake = (name) => async (...args) => { calls.push({ name, args }); return { name }; };
  const modules = {
    express: { default: { Router: () => router } },
    '../middlewares/auth.js': { requireAuth, requireAdmin },
    '../middlewares/rateLimiter.js': { exchangeCredentialLimiter: noop },
    '../services/personalNexusService.js': Object.fromEntries([
      'getPersonalNexusDashboard', 'listPersonalTrades', 'removePersonalBinanceConnection',
      'savePersonalBinanceCredentials', 'testPersonalBinanceConnection', 'updatePersonalNexusSettings'
    ].map(name => [name, fake(name)])),
    '../services/personalSpotExecutionService.js': {
      armPersonalSpotExecution: fake('armPersonalSpotExecution'),
      disarmPersonalSpotExecution: fake('disarmPersonalSpotExecution')
    }
  };
  const code = await fs.readFile(new URL('../routes/personalNexusRoutes.js', import.meta.url), 'utf8');
  const context = vm.createContext({});
  const entry = new vm.SourceTextModule(code, { context });
  await entry.link(async specifier => {
    const exports = modules[specifier];
    if (!exports) throw new Error(`Unexpected dependency: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await entry.evaluate();
  return { routes, calls };
}

async function request(fixture, method, path, user) {
  const route = fixture.routes.find(item => item.method === method && item.path === path);
  assert.ok(route, `missing ${method} ${path}`);
  const handlers = [...fixture.routes.find(item => item.method === 'USE').handlers, ...route.handlers];
  const req = { user, body: { apiKey: 'fixture-key', apiSecret: 'fixture-secret' }, query: {} };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  async function run(index) {
    if (index >= handlers.length) return;
    let nextCalled = false;
    await handlers[index](req, res, () => { nextCalled = true; });
    if (nextCalled) await run(index + 1);
  }
  await run(0);
  return res.statusCode;
}

for (const path of ['/exchanges/binance', '/exchanges/binance/test']) {
  test(`credential POST ${path} requires an administrator`, async () => {
    const fixture = await loadRoutes();
    assert.equal(await request(fixture, 'POST', path, undefined), 401);
    assert.equal(await request(fixture, 'POST', path, { uid: 'user', isAdmin: false }), 403);
    assert.equal(fixture.calls.length, 0);
    assert.equal(await request(fixture, 'POST', path, { uid: 'admin', isAdmin: true }), 200);
    assert.equal(fixture.calls.length, 1);
  });
}

test('a signed-in user can still disconnect their own exchange account', async () => {
  const fixture = await loadRoutes();
  assert.equal(await request(fixture, 'DELETE', '/exchanges/binance', undefined), 401);
  assert.equal(await request(fixture, 'DELETE', '/exchanges/binance', { uid: 'owner', isAdmin: false }), 200);
  assert.equal(fixture.calls[0].name, 'removePersonalBinanceConnection');
  assert.equal(fixture.calls[0].args[0], 'owner');
});
