import mongoose from 'mongoose';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { User } from '../src/models/User.js';
import { Radar } from '../src/models/Radar.js';
import { config } from '../src/config/env.js';
import app from '../src/app.js';
import Stripe from 'stripe';

dotenv.config();

async function run() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/alpha-spark-test';
  await mongoose.connect(mongoUri);

  // Setup test users
  await User.deleteMany({ email: /@security-test-debug\.com$/ });
  await Radar.deleteMany({});

  const user = await User.create({
    uid: 'debug-user-uid',
    email: 'user@security-test-debug.com',
    name: 'Debug User',
    plano: 'free',
    isVerified: true,
    tokenVersion: 0
  });

  const token = jwt.sign(
    { userId: user._id, email: user.email, tokenVersion: 0 },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  let server;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      console.log(`Server listening on http://127.0.0.1:${address.port}`);
      resolve();
    });
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  console.log('\n--- 1. Testing Radar Masking ---');
  try {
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
      }
    });

    const res = await fetch(`${baseUrl}/api/radar`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log(`Radar response status: ${res.status}`);
    const body = await res.json();
    console.log('Radar response body:', JSON.stringify(body, null, 2));
    
    // Simular unlock
    user.unlockedSignals = [`radar_${asset._id}`];
    await user.save();

    const res2 = await fetch(`${baseUrl}/api/radar`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log(`Radar unlocked response status: ${res2.status}`);
    const body2 = await res2.json();
    console.log('Radar unlocked body:', JSON.stringify(body2, null, 2));

  } catch (err) {
    console.error('Radar test failed:', err);
  }

  console.log('\n--- 2. Testing Stripe Ownership ---');
  try {
    const originalRetrieve = Stripe.prototype.checkout.sessions.retrieve;
    Stripe.prototype.checkout.sessions.retrieve = async function(id) {
      return {
        id,
        payment_status: 'paid',
        client_reference_id: 'other-user-uid'
      };
    };

    const res = await fetch(`${baseUrl}/api/stripe/verify-session?session_id=cs_test_123`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log(`Stripe response status: ${res.status}`);
    const body = await res.json();
    console.log('Stripe response body:', JSON.stringify(body, null, 2));
    
    Stripe.prototype.checkout.sessions.retrieve = originalRetrieve;
  } catch (err) {
    console.error('Stripe test failed:', err);
  }

  // Cleanup
  await User.deleteMany({ email: /@security-test-debug\.com$/ });
  await Radar.deleteMany({});
  await mongoose.disconnect();
  server.close();
  process.exit(0);
}

run();
