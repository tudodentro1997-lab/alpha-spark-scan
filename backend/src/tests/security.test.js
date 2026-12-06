import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import app from '../app.js';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

dotenv.config();

// Never use the app's MONGO_URI: these tests create and remove fixture records.
const testUri = process.env.SECURITY_TEST_MONGO_URI || '';
const safeTestDatabase = /^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d+\/andros-security-test(?:\?.*)?$/.test(testUri);
describe('Security Hardening & Protection Tests', { skip: !safeTestDatabase }, () => {
  let server;
  let baseUrl;
  let normalUserToken;
  let adminToken;
  let normalUser;
  let adminUser;

  let originalAdminEmail;

  before(async () => {
    // Connect to database
    const mongoUri = testUri;
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    assert.equal(mongoose.connection.name, 'andros-security-test', 'Refuse cleanup outside the disposable test database');

    // Override admin email for security testing to avoid duplicate key errors on real users
    originalAdminEmail = config.adminEmail;
    config.adminEmail = 'admin-security-test@security-test.com';

    // Clear test accounts if existing
    const fixtureUsers = await User.find({ email: /@security-test\.com$/ }).select('_id').lean();
    await UserCredit.deleteMany({ userId: { $in: fixtureUsers.map(user => user._id) } });
    await User.deleteMany({ email: /@security-test\.com$/ });

    // Create test accounts
    normalUser = await User.create({
      uid: 'security-normal-user-uid',
      email: 'user@security-test.com',
      name: 'Normal User',
      plano: 'free',
      isVerified: true
    });

    adminUser = await User.create({
      uid: 'security-admin-uid',
      email: 'admin-security-test@security-test.com',
      name: 'System Admin',
      plano: 'ultra',
      isVerified: true
    });

    // Generate test JWTs
    normalUserToken = jwt.sign(
      { userId: normalUser._id, email: normalUser.email },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    adminToken = jwt.sign(
      { userId: adminUser._id, email: adminUser.email },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    // Start express server on dynamic port
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    // Restore admin email
    if (originalAdminEmail) {
      config.adminEmail = originalAdminEmail;
    }
    // Clean up
    if (mongoose.connection.name === 'andros-security-test') {
      await UserCredit.deleteMany({ userId: { $in: [normalUser?._id, adminUser?._id].filter(Boolean) } });
      await User.deleteMany({ email: /@security-test\.com$/ });
    }
    await mongoose.disconnect();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('CORS não deve expor origin wildcard "*" com credenciais em rotas da API', async () => {
    const res = await fetch(`${baseUrl}/api/market/health`, {
      method: 'GET',
      headers: { 'Origin': 'http://malicious-site.com' }
    });
    const allowOrigin = res.headers.get('access-control-allow-origin');
    const allowCredentials = res.headers.get('access-control-allow-credentials');
    
    // Devem respeitar a allowlist em produção ou bloquear
    if (allowOrigin === '*') {
      assert.strictEqual(allowCredentials, null, 'CORS não pode habilitar credenciais com wildcard *');
    } else {
      assert.ok(allowOrigin !== 'http://malicious-site.com', 'Origem maliciosa não permitida');
    }
  });

  test('Tokens JWT passados via Query String devem ser rejeitados', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me?token=${normalUserToken}`);
    assert.strictEqual(res.status, 401, 'Token via query string deve ser negado');
    const body = await res.json();
    assert.strictEqual(body.error, 'AUTH_REQUIRED');
  });

  test('Tokens JWT no Header Authorization Bearer devem ser aceitos', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        'Authorization': `Bearer ${normalUserToken}`
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.user.email, 'user@security-test.com');
    // Sanitização: não deve conter campos confidenciais
    assert.strictEqual(body.data.user.password, undefined);
    assert.strictEqual(body.data.user.otpCode, undefined);
    assert.strictEqual(body.data.user.refreshToken, undefined);
  });

  test('Login com credenciais inexistentes deve retornar mensagem genérica', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@security-test.com', password: 'password123' })
    });
    assert.strictEqual(res.status, 401);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error, 'Credenciais inválidas.');
  });

  test('Injeção NoSQL nos parâmetros/body com operadores $ deve ser bloqueada', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { '$ne': '' }, password: 'password123' })
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.error, 'Payload contém operadores inválidos.');
  });

  test('Usuário comum não deve acessar rotas exclusivas de admin', async () => {
    const res = await fetch(`${baseUrl}/api/admin/archive/list`, {
      headers: {
        'Authorization': `Bearer ${normalUserToken}`
      }
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error, 'ADMIN_REQUIRED');
  });

  test('Usuário administrador deve acessar rotas exclusivas de admin', async () => {
    const res = await fetch(`${baseUrl}/api/admin/archive/list`, {
      headers: {
        'Authorization': `Bearer ${adminToken}`
      }
    });
    // Deve passar no auth/admin gate, mesmo se retornar vazio ou sem arquivos no momento
    assert.ok(res.status === 200 || res.status === 404);
  });

  test('Rate limiting de autenticação deve ser ativado após várias tentativas', async () => {
    let hitRateLimit = false;
    // Faremos 16 requisições de login (limite é 15 por 15 minutos)
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bruteforce@security-test.com', password: 'wrong' })
      });
      if (res.status === 429) {
        hitRateLimit = true;
        break;
      }
    }
    assert.strictEqual(hitRateLimit, true, 'Deve ativar rate limiting com status 429');
  });

  test('Radar deve retornar dados mascarados para usuários comuns sem unlock e completos após unlock', async () => {
    const { Radar } = await import('../models/Radar.js');
    await Radar.deleteMany({});

    const asset = await Radar.create({
      symbol: 'BTC/USDT',
      base: 'BTC',
      signal: 'LONG',
      qualityLabel: 'COMPLETO',
      watcherState: 'READY_TO_EXECUTE',
      timeframe: '15m',
      score100: 95,
      reason: 'Análise de alta probabilidade baseada no Nexus.',
      executionPlan: {
        direction: 'LONG',
        entry: 60000,
        stop: 59000,
        targets: [62000, 64000]
      },
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // SECURITY: expiresAt é obrigatório no Schema
    });

    // 1. Acesso sem unlock -> deve vir mascarado
    const resMasked = await fetch(`${baseUrl}/api/radar`, {
      headers: { 'Authorization': `Bearer ${normalUserToken}` }
    });
    assert.strictEqual(resMasked.status, 200);
    const bodyMasked = await resMasked.json();
    assert.ok(Array.isArray(bodyMasked));
    assert.strictEqual(bodyMasked.length, 1);
    assert.strictEqual(bodyMasked[0].isLocked, true);
    assert.strictEqual(bodyMasked[0].signal, 'NO_TRADE');
    assert.strictEqual(bodyMasked[0].executionPlan, null);
    assert.strictEqual(bodyMasked[0].reason, '🔒 Conteúdo premium bloqueado. Libere este pré-movimento para ver a análise completa.');

    // 2. Simular unlock na conta do usuário
    normalUser.unlockedSignals = [`radar_${asset._id}`];
    await normalUser.save();

    // 3. Acesso com unlock -> deve vir completo
    const resUnlocked = await fetch(`${baseUrl}/api/radar`, {
      headers: { 'Authorization': `Bearer ${normalUserToken}` }
    });
    assert.strictEqual(resUnlocked.status, 200);
    const bodyUnlocked = await resUnlocked.json();
    assert.strictEqual(bodyUnlocked[0].isLocked, false);
    assert.strictEqual(bodyUnlocked[0].signal, 'LONG');
    assert.strictEqual(bodyUnlocked[0].executionPlan.entry, 60000);
    assert.strictEqual(bodyUnlocked[0].reason, 'Análise de alta probabilidade baseada no Nexus.');
  });

  test('mongoSanitize deve bloquear requisições contendo __proto__, constructor ou prototype ou chaves com ponto', async () => {
    const resProto = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@security-test.com', '__proto__': { 'polluted': true } })
    });
    assert.strictEqual(resProto.status, 400);

    const resDot = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 'user.email': 'test@security-test.com', password: 'password123' })
    });
    assert.strictEqual(resDot.status, 400);
  });

  test('verifySession deve negar acesso se a sessão pertencer a outro usuário', async () => {
    const { stripeService } = await import('../services/stripeService.js');
    const stripeInstance = stripeService.getStripeInstance();
    const originalRetrieve = stripeInstance.checkout.sessions.retrieve;
    
    // Stub do método retrieve na instância interna do Stripe no stripeService
    stripeInstance.checkout.sessions.retrieve = async function(id) {
      return {
        id,
        payment_status: 'paid',
        client_reference_id: 'other-user-uid' // UID diferente do usuário autenticado
      };
    };

    try {
      const res = await fetch(`${baseUrl}/api/stripe/verify-session?session_id=cs_test_123`, {
        headers: { 'Authorization': `Bearer ${normalUserToken}` }
      });
      assert.strictEqual(res.status, 400);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.ok(body.error.includes('Acesso negado'));
    } finally {
      stripeInstance.checkout.sessions.retrieve = originalRetrieve;
    }
  });

  test('Após realizar logout, o token anterior deve ser invalidado ativamente no banco', async () => {
    // 1. Registra tokenVersion inicial
    normalUser.tokenVersion = 10;
    await normalUser.save();

    const freshToken = jwt.sign(
      { userId: normalUser._id, email: normalUser.email, tokenVersion: 10 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    // 2. Valida que o token funciona
    const resMeBefore = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { 'Authorization': `Bearer ${freshToken}` }
    });
    assert.strictEqual(resMeBefore.status, 200);

    // 3. Executa o logout
    const resLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${freshToken}` }
    });
    assert.strictEqual(resLogout.status, 200);

    // 4. Valida que o token foi revogado
    const resMeAfter = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { 'Authorization': `Bearer ${freshToken}` }
    });
    assert.strictEqual(resMeAfter.status, 401);

    // RESET: restaura tokenVersion do usuário global de testes para não contaminar
    normalUser.tokenVersion = 0;
    await normalUser.save();
  });
});
