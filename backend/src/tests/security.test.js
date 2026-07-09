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

describe('Security Hardening & Protection Tests', () => {
  let server;
  let baseUrl;
  let normalUserToken;
  let adminToken;
  let normalUser;
  let adminUser;

  let originalAdminEmail;

  before(async () => {
    // Connect to database
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/alpha-spark-test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }

    // Override admin email for security testing to avoid duplicate key errors on real users
    originalAdminEmail = config.adminEmail;
    config.adminEmail = 'admin-security-test@security-test.com';

    // Clear test accounts if existing
    await User.deleteMany({ email: /@security-test\.com$/ });
    await UserCredit.deleteMany({});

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
    await User.deleteMany({ email: /@security-test\.com$/ });
    await UserCredit.deleteMany({});
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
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
});
