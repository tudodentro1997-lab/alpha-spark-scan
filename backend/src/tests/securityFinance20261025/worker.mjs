import { parentPort, workerData } from 'node:worker_threads';
import mongoose from 'mongoose';
import { harness } from '../securityPrelaunch20261025/harness.mjs';

if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/andros-security-finance-test-\d+\?directConnection=true$/.test(workerData.uri)) throw new Error('UNSAFE_WORKER_DATABASE');
const connection = await mongoose.createConnection(workerData.uri, { autoIndex: false, autoCreate: false, maxPoolSize: 6 }).asPromise();
try {
  const rt = await harness(connection, {}, ['backend/src/services/creditOperations.js', 'backend/src/services/entitlementService.js']);
  const { saasManager } = await rt.ns('backend/src/services/saasManager.js');
  parentPort.postMessage({ ready: true });
  await new Promise(resolve => parentPort.once('message', resolve));
  const outcomes = [];
  for (let i = 0; i < 10; i++) {
    try { const usage = await saasManager.consumeCredits(workerData.userId, 'analise_simples', workerData.referenceId || workerData.prefix + i); outcomes.push(usage.replayed ? 'replayed' : 'charged'); }
    catch (error) { outcomes.push(error.code || 'ERROR'); }
  }
  parentPort.postMessage({ outcomes });
} finally { await connection.close(); }
