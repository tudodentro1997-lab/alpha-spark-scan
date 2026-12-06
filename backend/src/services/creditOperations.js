import crypto from 'node:crypto';
import { CreditOperation } from '../models/CreditOperation.js';

export const creditHash = value => crypto.createHash('sha256').update(value).digest('hex');
export function creditError(code, statusCode = 409) {
  return Object.assign(new Error('Nao foi possivel concluir esta operacao de creditos.'), { code, statusCode });
}

export async function creditOperation({ userId, kind, key, fingerprint }, work) {
  const id = creditHash(`${kind}:${userId}:${key}`);
  for (let attempt = 0; attempt < 3; attempt++) {
    const session = await CreditOperation.db.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const existing = await CreditOperation.findById(id).session(session).lean();
        if (existing) {
          if (existing.fingerprint !== fingerprint || String(existing.userId) !== String(userId)) throw creditError('IDEMPOTENCY_CONFLICT');
          result = { ...existing.result, operationId: id, replayed: true, operationStatus: existing.status };
          return;
        }
        await CreditOperation.create([{ _id: id, userId, kind, fingerprint }], { session });
        // Only database work belongs here: the driver may retry this callback.
        const value = await work(session, id);
        await CreditOperation.updateOne({ _id: id }, { $set: { result: value } }, { session });
        result = { ...value, operationId: id, replayed: false, operationStatus: 'completed' };
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary', maxCommitTimeMS: 5000 });
      return result;
    } catch (error) {
      if (error.code === 11000 && attempt < 2) continue;
      if ([20, 303].includes(error.code)) throw creditError('CREDIT_STORAGE_UNAVAILABLE', 503);
      throw error;
    } finally { await session.endSession(); }
  }
  throw creditError('CREDIT_OPERATION_CONFLICT');
}
