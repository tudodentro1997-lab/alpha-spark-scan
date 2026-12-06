import { createHash } from 'node:crypto';
import { ICOProject } from '../../models/ICOProject.js';
import { ICOSecurityReview } from '../../models/ICOSecurityReview.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const fields = ['requestId', 'projectKey', 'alertId', 'alertObservedAt', 'evidenceHash', 'evidenceText', 'reason'];
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalid(code, status = 400) {
  return Object.assign(new Error(code), { code, status });
}

function evidenceIntegrity(record) {
  const original = { projectKey: record.projectKey, alertId: record.alertId, alertObservedAt: record.alertObservedAt, evidenceHash: record.evidenceHash, reason: record.reason };
  if (record.evidenceText !== undefined) original.evidenceText = record.evidenceText;
  if (hash(JSON.stringify(original)) !== record.fingerprint) throw invalid('EVIDENCE_INTEGRITY_ERROR', 503);
  if (record.evidenceText === undefined || record.evidenceText === null) return 'HASH_ONLY';
  if (typeof record.evidenceText !== 'string' || Buffer.byteLength(record.evidenceText, 'utf8') > 4096
    || Buffer.from(record.evidenceText, 'utf8').toString('utf8') !== record.evidenceText || hash(record.evidenceText) !== record.evidenceHash) {
    throw invalid('EVIDENCE_INTEGRITY_ERROR', 503);
  }
  return 'HASH_MATCH';
}

export async function submitICORefutationReview(input, actorId) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !fields.includes(key))) throw invalid('INVALID_REVIEW');
  if (typeof actorId !== 'string' || !actorId || actorId.length > 200) throw invalid('INVALID_ACTOR', 403);
  const { requestId, projectKey, alertId, alertObservedAt, evidenceHash, evidenceText, reason } = input;
  if (typeof requestId !== 'string' || !requestIdPattern.test(requestId)
    || typeof projectKey !== 'string' || !/^contract:[1-9][0-9]{0,9}:0x[0-9a-f]{40}$/.test(projectKey)
    || typeof alertId !== 'string' || alertId.length > 150
    || typeof alertObservedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(alertObservedAt)
    || !Number.isFinite(Date.parse(alertObservedAt)) || new Date(alertObservedAt).toISOString() !== alertObservedAt || Date.parse(alertObservedAt) > Date.now()
    || typeof evidenceHash !== 'string' || !/^[0-9a-f]{64}$/i.test(evidenceHash)
    || typeof reason !== 'string' || reason.trim().length < 20 || reason.trim().length > 1000 || /[\u0000-\u001f\u007f]/.test(reason)) throw invalid('INVALID_REVIEW');
  const [ , chainId, address ] = projectKey.split(':');
  if (alertId !== `${chainId}:${address}:goplus-critical`) throw invalid('INVALID_REVIEW');
  if (evidenceText !== undefined && (typeof evidenceText !== 'string' || !evidenceText.trim()
    || Buffer.byteLength(evidenceText, 'utf8') > 4096 || Buffer.from(evidenceText, 'utf8').toString('utf8') !== evidenceText
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(evidenceText)
    || hash(evidenceText) !== evidenceHash.toLowerCase())) throw invalid('INVALID_REVIEW');
  const record = { projectKey, alertId, alertObservedAt, evidenceHash: evidenceHash.toLowerCase(), reason: reason.trim() };
  if (evidenceText !== undefined) record.evidenceText = evidenceText;
  const id = hash(`${actorId}\0${requestId.toLowerCase()}`);
  const fingerprint = hash(JSON.stringify(record));
  const previous = await ICOSecurityReview.findById(id).lean();
  if (previous) {
    if (previous.fingerprint !== fingerprint) throw invalid('IDEMPOTENCY_CONFLICT', 409);
    evidenceIntegrity(previous);
    return { requestId, status: previous.status, submittedAt: previous.submittedAt, replayed: true };
  }
  const project = await ICOProject.findOne({ projectKey }, { security: 1, data: 1 }).lean();
  const alert = project?.security?.goPlusData?.riskAlert || project?.data?.security?.goPlusData?.riskAlert;
  const critical = project?.security?.goPlusData?.isScam === true || project?.data?.security?.goPlusData?.isScam === true;
  if (!critical || !alert || alert.id !== alertId || alert.observedAt !== alertObservedAt || alert.source !== 'GoPlus' || alert.confirmed !== true
    || alert.identity?.chainId !== chainId || alert.identity?.contractAddress !== address) throw invalid('ALERT_NOT_CURRENT', 409);
  const payload = { _id: id, actorId, fingerprint, ...record, status: 'PENDING_REVIEW', submittedAt: new Date() };
  try {
    await ICOSecurityReview.create(payload);
  } catch (error) {
    if (error.code !== 11000) throw error;
    const raced = await ICOSecurityReview.findById(id).lean();
    if (!raced || raced.fingerprint !== fingerprint) throw invalid('IDEMPOTENCY_CONFLICT', 409);
    evidenceIntegrity(raced);
    return { requestId, status: raced.status, submittedAt: raced.submittedAt, replayed: true };
  }
  return { requestId, status: payload.status, submittedAt: payload.submittedAt, replayed: false };
}

export async function getICORefutationReview(requestId, actorId) {
  if (typeof requestId !== 'string' || !requestIdPattern.test(requestId)) throw invalid('INVALID_REVIEW');
  if (typeof actorId !== 'string' || !actorId || actorId.length > 200) throw invalid('INVALID_ACTOR', 403);
  const record = await ICOSecurityReview.findById(hash(`${actorId}\0${requestId.toLowerCase()}`)).lean();
  if (!record || record.actorId !== actorId) throw invalid('REVIEW_NOT_FOUND', 404);
  const integrity = evidenceIntegrity(record);
  return { requestId, projectKey: record.projectKey, alertId: record.alertId, alertObservedAt: record.alertObservedAt, evidenceHash: record.evidenceHash, evidenceText: integrity === 'HASH_MATCH' ? record.evidenceText : null, evidenceIntegrity: integrity, reason: record.reason, status: record.status, submittedAt: record.submittedAt };
}
