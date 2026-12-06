import { createHash, randomUUID } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
const key = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(value);
const wc = { w: 'majority', j: true, wtimeoutMS: 10000 };
const notificationId = (eventId, destinationId) => digest(JSON.stringify(['radar-progressive-notification-v1', eventId, destinationId]));
const validStored = row => row?.version === 'radar-progressive-notification-v1' && key(row.eventId) && key(row.destinationId) &&
  row._id === notificationId(row.eventId, row.destinationId) && typeof row.message === 'string' && row.message.length > 0 &&
  row.message.length <= 4000 && digest(row.message) === row.messageHash;

// This service is opt-in and is not connected to the scheduler or Telegram runtime yet.
export function createRadarProgressiveOutbox(connection, { enabled = false } = {}) {
  if (enabled !== true) throw new Error('PROGRESSIVE_OUTBOX_DISABLED');
  if (connection?.readyState !== 1 || !connection.db) throw new Error('PROGRESSIVE_OUTBOX_DATABASE_UNAVAILABLE');
  const collection = connection.db.collection('radar_progressive_notification_outbox_v1');

  async function ensureIndexes() {
    await collection.createIndex({ state: 1, createdAt: 1 }, { name: 'progressive_outbox_pending' });
    await collection.createIndex({ state: 1, startedAt: 1 }, { name: 'progressive_outbox_recovery' });
  }

  async function queue({ eventId, destinationId, message, now = Date.now() } = {}) {
    if (!key(eventId) || !key(destinationId) || typeof message !== 'string' || !message || message.length > 4000 ||
        !Number.isSafeInteger(now) || now <= 0) throw new Error('PROGRESSIVE_OUTBOX_INVALID_INPUT');
    const _id = notificationId(eventId, destinationId);
    const messageHash = digest(message);
    const row = { _id, version: 'radar-progressive-notification-v1', eventId, destinationId, message, messageHash,
      state: 'PENDING', createdAt: now };
    try { await collection.insertOne(row, { writeConcern: wc }); return { inserted: true }; }
    catch (error) {
      if (error?.code !== 11000) throw error;
      const existing = await collection.findOne({ _id });
      if (!validStored(existing) || existing.eventId !== eventId || existing.destinationId !== destinationId || existing.messageHash !== messageHash) {
        throw new Error('PROGRESSIVE_OUTBOX_IMMUTABLE_CONFLICT');
      }
      return { inserted: false, state: existing.state };
    }
  }

  async function dispatch({ sender, now = Date.now(), limit = 20, timeoutMs = 15000 } = {}) {
    if (typeof sender !== 'function' || !Number.isSafeInteger(now) || now <= 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 20 ||
        !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) throw new Error('PROGRESSIVE_OUTBOX_INVALID_DISPATCH');
    const results = [];
    for (let i = 0; i < limit; i++) {
      const token = randomUUID();
      const row = await collection.findOneAndUpdate({ state: 'PENDING' }, { $set: { state: 'SENDING', token, startedAt: now } },
        { sort: { createdAt: 1, _id: 1 }, returnDocument: 'after', writeConcern: wc });
      if (!row) break;
      let status = 'UNCERTAIN', messageId = null, reason = 'DELIVERY_UNCERTAIN', timer;
      if (!validStored(row)) { status = 'FAILED'; reason = 'OUTBOX_INTEGRITY_FAILURE'; }
      else {
        try {
          const receipt = await Promise.race([
            Promise.resolve().then(() => sender({ destinationId: row.destinationId, message: row.message,
              idempotencyKey: row._id, avoidAmbiguousRetry: true })),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), timeoutMs); })
          ]);
          if (receipt?.delivered === true && Number.isSafeInteger(receipt.messageId) && receipt.messageId > 0) {
            status = 'CONFIRMED'; messageId = receipt.messageId; reason = null;
          } else if (receipt?.delivered === false && receipt?.definitive === true && receipt?.uncertain !== true) {
            status = 'FAILED';
            const known = ['DESTINATION_NOT_ELIGIBLE', 'TELEGRAM_NOT_CONFIGURED', 'TELEGRAM_HTTP_400', 'TELEGRAM_HTTP_401', 'TELEGRAM_HTTP_403', 'TELEGRAM_HTTP_404', 'TELEGRAM_RETRY_LIMIT'];
            reason = known.includes(receipt.reason) ? receipt.reason : 'DEFINITIVE_FAILURE';
          }
        } catch { status = 'UNCERTAIN'; }
        finally { clearTimeout(timer); }
      }
      const saved = await collection.updateOne({ _id: row._id, state: 'SENDING', token },
        { $set: { state: status, messageId, reason, finishedAt: Date.now() }, $unset: { token: '' } }, { writeConcern: wc });
      results.push({ destinationId: row.destinationId, status: saved.modifiedCount === 1 ? status : 'UNCERTAIN' });
    }
    return results;
  }

  async function recoverInterrupted({ now = Date.now(), olderThanMs } = {}) {
    if (!Number.isSafeInteger(now) || now <= 0 || !Number.isSafeInteger(olderThanMs) || olderThanMs < 1) throw new Error('PROGRESSIVE_OUTBOX_INVALID_RECOVERY');
    const result = await collection.updateMany({ state: 'SENDING', startedAt: { $lte: now - olderThanMs } },
      { $set: { state: 'UNCERTAIN', reason: 'INTERRUPTED_DELIVERY', finishedAt: now }, $unset: { token: '' } }, { writeConcern: wc });
    return result.modifiedCount;
  }

  async function list({ limit = 100 } = {}) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new Error('PROGRESSIVE_OUTBOX_INVALID_LIMIT');
    return collection.find({}, { projection: { _id: 0, eventId: 1, destinationId: 1, state: 1, reason: 1, messageId: 1, createdAt: 1, finishedAt: 1 } })
      .sort({ createdAt: -1 }).limit(limit).toArray();
  }
  return { ensureIndexes, queue, dispatch, recoverInterrupted, list };
}
