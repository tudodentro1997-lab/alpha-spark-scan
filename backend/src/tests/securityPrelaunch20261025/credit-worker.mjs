import { parentPort, workerData } from 'node:worker_threads';
import mongoose from 'mongoose';
import { harness } from './harness.mjs';
if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/andros-security-audit-20261025-\d+$/.test(workerData.uri)) throw new Error('UNSAFE_WORKER_DATABASE');
const connection = await mongoose.createConnection(workerData.uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 2000 }).asPromise();
const rt = await harness(connection);
const rules = await rt.ns('backend/src/config/saasRules.js'); rules.FEATURE_COSTS.audit_fixture_cost3 = 3;
const { saasManager } = await rt.ns('backend/src/services/saasManager.js');
const { UserCredit } = await rt.ns('backend/src/models/UserCredit.js');
const mode = workerData.mode;
const control = new Int32Array(workerData.barrier);
if (mode === 'debit') {
  const original = saasManager.getOrCreateWallet.bind(saasManager);
  saasManager.getOrCreateWallet = async (...args) => {
    const snapshot = await original(...args);
    Atomics.add(control, 0, 1); Atomics.notify(control,0);
    while (Atomics.load(control,1) === 0) await new Promise(resolve => setTimeout(resolve,1));
    return snapshot;
  };
} else if (mode === 'refund-stale') {
  const original = UserCredit.findOne.bind(UserCredit);
  UserCredit.findOne = async (...args) => {
    const snapshot = await original(...args); Atomics.store(control,0,1); Atomics.notify(control,0);
    while (Atomics.load(control,1) === 0) await new Promise(resolve => setTimeout(resolve,1));
    return snapshot;
  };
}
parentPort.postMessage({ ready: true });
parentPort.on('message', async message => {
  if (message !== 'run') return;
  try {
    if (mode === 'debit') {
      const results = await Promise.all(Array.from({ length: 10 }, async (_, i) => {
        try { await saasManager.consumeCredits(workerData.userId, 'audit_fixture_cost3', `worker-${workerData.id}-${i}`); return 'AUTHORIZED'; }
        catch (e) { return e.code || e.name; }
      })); parentPort.postMessage({ done: true, results });
    } else {
      const result = await saasManager.refundCredits(workerData.userId, workerData.usage, 'audit_stale_refund');
      parentPort.postMessage({ done: true, result });
    }
  } catch(e) { parentPort.postMessage({ error: e.message }); }
  finally { await connection.close(); parentPort.close(); }
});
