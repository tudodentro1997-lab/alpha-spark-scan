import mongoose from 'mongoose';
import dotenv from 'dotenv';
import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { UserCredit } from '../src/models/UserCredit.js';
import jwt from 'jsonwebtoken';
import { config } from '../src/config/env.js';

dotenv.config();

async function run() {
  console.log('--- STARTING SECURITY DEBUG RUN ---');
  let server;
  let baseUrl;
  let normalUserToken;
  let adminToken;
  let normalUser;
  let adminUser;

  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/alpha-spark-test';
    console.log(`Connecting to Mongo: ${mongoUri}`);
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB.');

    // Override admin email for security testing to avoid duplicate key errors on real users
    const originalAdminEmail = config.adminEmail;
    config.adminEmail = 'admin-security-test@security-test.com';

    // Clear test accounts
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

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        console.log(`Test server listening at: ${baseUrl}`);
        resolve();
      });
    });

    // Run tests manually
    await runTest('CORS test', async () => {
      const res = await fetch(`${baseUrl}/api/market/health`, {
        method: 'GET',
        headers: { 'Origin': 'http://malicious-site.com' }
      });
      const allowOrigin = res.headers.get('access-control-allow-origin');
      const allowCredentials = res.headers.get('access-control-allow-credentials');
      console.log(`CORS Allow-Origin: ${allowOrigin}, Allow-Credentials: ${allowCredentials}`);
      if (allowOrigin === '*') {
        if (allowCredentials !== null) throw new Error('CORS cannot enable credentials with wildcard *');
      } else {
        if (allowOrigin === 'http://malicious-site.com') throw new Error('Malicious origin allowed');
      }
    });

    await runTest('Token via Query String', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me?token=${normalUserToken}`);
      const body = await res.json();
      console.log('Query string response status:', res.status, body);
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      if (body.error !== 'AUTH_REQUIRED') throw new Error(`Expected error 'AUTH_REQUIRED', got ${body.error}`);
    });

    await runTest('Token via Header Bearer', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${normalUserToken}` }
      });
      const body = await res.json();
      console.log('Bearer token response status:', res.status, body);
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
      if (body.success !== true) throw new Error('Expected success true');
      if (body.data.user.email !== 'user@security-test.com') throw new Error('Incorrect email');
    });

    await runTest('Login nonexistent user', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nonexistent@security-test.com', password: 'password123' })
      });
      const body = await res.json();
      console.log('Login nonexistent response status:', res.status, body);
      if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
      if (body.error !== 'Credenciais inválidas.') throw new Error(`Expected 'Credenciais inválidas.', got ${body.error}`);
    });

    await runTest('NoSQL injection check', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: { '$ne': '' }, password: 'password123' })
      });
      const body = await res.json();
      console.log('NoSQL response status:', res.status, body);
      if (res.status !== 400) throw new Error(`Expected 400, got ${res.status}`);
      if (body.error !== 'Payload contém operadores inválidos.') throw new Error('Expected NoSQL error');
    });

    await runTest('Normal user accessing admin route', async () => {
      const res = await fetch(`${baseUrl}/api/admin/archive/list`, {
        headers: { 'Authorization': `Bearer ${normalUserToken}` }
      });
      const body = await res.json();
      console.log('Normal user accessing admin response status:', res.status, body);
      if (res.status !== 403) throw new Error(`Expected 403, got ${res.status}`);
    });

    await runTest('Admin user accessing admin route', async () => {
      const res = await fetch(`${baseUrl}/api/admin/archive/list`, {
        headers: { 'Authorization': `Bearer ${adminToken}` }
      });
      console.log('Admin user accessing admin response status:', res.status);
      if (res.status !== 200 && res.status !== 404) throw new Error(`Expected 200 or 404, got ${res.status}`);
    });

    await runTest('Rate limiter check', async () => {
      let hitRateLimit = false;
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
      if (!hitRateLimit) throw new Error('Rate limit was not triggered');
      console.log('Rate limiter triggered successfully.');
    });

  } catch (err) {
    console.error('CRITICAL RUNNER ERROR:', err);
  } finally {
    console.log('Cleaning up...');
    if (originalAdminEmail) {
      config.adminEmail = originalAdminEmail;
    }
    await User.deleteMany({ email: /@security-test\.com$/ });
    await UserCredit.deleteMany({});
    if (server) {
      server.close();
    }
    await mongoose.disconnect();
    console.log('Finished debug run.');
    process.exit(0);
  }
}

async function runTest(name, fn) {
  console.log(`\n--- Running test: ${name} ---`);
  try {
    await fn();
    console.log(`✅ SUCCESS: ${name}`);
  } catch (err) {
    console.error(`❌ FAILED: ${name}`);
    console.error(err);
  }
}

run();
