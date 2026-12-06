import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { translateDecisionReason, translateRegime, translateReasonList } from './scanner/reasonTranslator.js';
import { mapRouteToGroup } from './sharedEvaluator.js';
import { calcClosedMetrics } from './outcomeMetrics.js';
import { registerSimulatedTradeFromSignal } from './simulatedNexusAuditService.js';
import { androsMetrics } from './observability/metrics.js';
import { summarizeInputDataQuality } from './analysis/marketDataContract.js';
import { validateExecutionAuthority } from './analysis/executionDecision.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const JOURNAL_PATH = path.join(DATA_DIR, 'signal_journal.json');
const JOURNAL_ARCHIVE_PATH = path.join(DATA_DIR, 'signal_journal_measurements.jsonl');

const MIN_VALIDATED_SAMPLE = 100;
const OPPORTUNITY_AUDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const MISSED_OPPORTUNITY_R_THRESHOLD = 1.0;
const CORRECTLY_AVOIDED_R_THRESHOLD = -1.0;

const OPPORTUNITY_WINDOW_BY_TIMEFRAME_MS = Object.freeze({
  '1m': 60 * 60 * 1000,
  '5m': 2 * 60 * 60 * 1000,
  '15m': 6 * 60 * 60 * 1000,
  '1h': 24 * 60 * 60 * 1000,
  '4h': 72 * 60 * 60 * 1000,
  '1d': 7 * 24 * 60 * 60 * 1000
});

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(JOURNAL_PATH)) fs.writeFileSync(JOURNAL_PATH, '[]', 'utf8');
}

function readJournal() {
  try {
    ensureDataFile();
    const raw = fs.readFileSync(JOURNAL_PATH, 'utf8');
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao ler journal: ${error.message}`);
    return [];
  }
}

function writeJournal(records) {
  ensureDataFile();
  fs.writeFileSync(JOURNAL_PATH, JSON.stringify(records.slice(-1000), null, 2), 'utf8');
}

function shouldArchiveMeasurementRecord(record = {}) {
  const decisionStatus = String(record.decisionStatus || '').toUpperCase();
  const direction = normalizeDirection(record.direction);
  return direction !== 'NO_TRADE' && decisionStatus !== 'REJECTED';
}

function hasTerminalMeasurementOutcome(record = {}) {
  const outcome = String(record.outcome || '').toUpperCase();
  return Boolean(outcome) && outcome !== 'PENDING';
}

function appendJournalMeasurementSnapshot(record, eventType) {
  if (!record?.id || !shouldArchiveMeasurementRecord(record)) return;
  try {
    ensureDataFile();
    const snapshot = {
      version: 'signal-measurement-v1',
      eventId: stableJournalId('measurement', [record.id, eventType, record.resolvedAt || record.timestamp]),
      eventType,
      recordedAt: Date.now(),
      record
    };
    fs.appendFileSync(JOURNAL_ARCHIVE_PATH, `${JSON.stringify(snapshot)}\n`, 'utf8');
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao arquivar medicao: ${error.message}`);
  }
}

function readJournalMeasurementArchive() {
  try {
    if (!fs.existsSync(JOURNAL_ARCHIVE_PATH)) return [];
    const recordsById = new Map();
    const lines = fs.readFileSync(JOURNAL_ARCHIVE_PATH, 'utf8').split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        if (event?.record?.id) recordsById.set(event.record.id, event.record);
      } catch {
        // A corrupt trailing line must not invalidate the measurement history.
      }
    }
    return [...recordsById.values()];
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao ler arquivo de medicao: ${error.message}`);
    return [];
  }
}

export function mergeJournalMeasurementRecords(currentRecords = [], archivedRecords = []) {
  const recordsById = new Map();
  for (const record of archivedRecords) {
    if (record?.id) recordsById.set(record.id, record);
  }
  for (const record of currentRecords) {
    if (record?.id) recordsById.set(record.id, record);
  }
  return [...recordsById.values()].sort((left, right) => Number(left.timestamp || 0) - Number(right.timestamp || 0));
}

function stableJournalId(prefix, parts = []) {
  const digest = createHash('sha256')
    .update(parts.map(part => String(part ?? '')).join('|'))
    .digest('hex')
    .slice(0, 20);
  return `${prefix}_${digest}`;
}

function timestampMs(value, fallback = Date.now()) {
  if (value instanceof Date) return value.getTime();
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getOpportunityWindowMs(timeframe = '') {
  const normalized = String(timeframe || '').trim().toLowerCase();
  return OPPORTUNITY_WINDOW_BY_TIMEFRAME_MS[normalized] || OPPORTUNITY_WINDOW_BY_TIMEFRAME_MS['15m'];
}

export function buildJournalOpportunityId(analysis = {}, meta = {}) {
  const explicit = meta.opportunityId || analysis?.opportunityId || analysis?.radarHandoff?.opportunityId ||
    analysis?.executionPlan?.opportunityId;
  if (explicit) return String(explicit);

  const marketType = analysis?.marketType || meta.marketType || 'unknown';
  const assetClass = normalizeJournalAssetClass({
    marketType,
    assetClass: analysis?.assetClass || analysis?.asset?.assetClass || meta.assetClass
  });
  const symbol = normalizeJournalSymbol(analysis?.symbol || meta.symbol || 'UNKNOWN', { marketType, assetClass });
  const executionPlan = analysis?.executionPlan || {};
  const direction = normalizeDirection(executionPlan.direction || analysis?.rawSignal || analysis?.signal || meta.direction);
  const routeKey = executionPlan.route?.key || analysis?.nexusAlphaRoute?.key || analysis?.setupType || 'UNCLASSIFIED';
  const setupType = executionPlan.thesis?.setupType || analysis?.setupType || 'UNKNOWN';
  const timeframe = analysis?.executionTF || analysis?.timeframe || meta.timeframe || '15m';
  const detectedAt = timestampMs(
    analysis?.firstDetectedAt || meta.firstDetectedAt || meta.thesisCreatedAt || meta.timestamp
  );
  const bucket = Math.floor(detectedAt / getOpportunityWindowMs(timeframe));
  const keyLevel = positiveNumber(executionPlan.levels?.keyLevel, executionPlan.levels?.entry, analysis?.entryPrice);
  const normalizedKeyLevel = keyLevel > 0 ? Math.round(Math.log(keyLevel) * 100) : 'no-key-level';

  return stableJournalId('opportunity', [
    analysis?.exchange || analysis?.exchangeSource || meta.exchange || 'unknown',
    marketType,
    symbol,
    direction,
    routeKey,
    setupType,
    normalizedKeyLevel,
    timeframe,
    bucket
  ]);
}

export function buildJournalSnapshotId(opportunityId, analysis = {}, meta = {}) {
  const observedAt = timestampMs(meta.timestamp || analysis?.lastObservedAt || analysis?.timestamp);
  const price = getAnalysisAuditPrice(analysis);
  return stableJournalId('snapshot', [opportunityId, observedAt, price || 'no-price', meta.source || 'unknown']);
}

function positiveNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return 0;
}

export function normalizeJournalAssetClass({ marketType = '', assetClass = '' } = {}) {
  const explicit = String(assetClass || '').trim().toLowerCase();
  if (explicit) return explicit === 'stocks' ? 'stock' : explicit === 'commodities' ? 'commodity' : explicit;
  const market = String(marketType || '').trim().toLowerCase();
  if (market === 'forex') return 'forex';
  if (market === 'stock' || market === 'stocks') return 'stock';
  if (market === 'commodity' || market === 'commodities') return 'commodity';
  if (market === 'spot' || market === 'futures' || market === 'crypto') return 'crypto';
  return 'unknown';
}

export function normalizeJournalSymbol(symbol = '', context = {}) {
  const assetClass = normalizeJournalAssetClass(context);
  const raw = String(symbol || '').trim().toUpperCase();
  if (!raw) return 'UNKNOWN';
  if (assetClass !== 'crypto' && assetClass !== 'unknown') {
    return raw.replace(/:USDT$/i, '').replace(/\/USDT$/i, '');
  }
  const cleaned = String(symbol)
    .toUpperCase()
    .replace(':USDT', '')
    .replace('-', '/')
    .replace('_', '/')
    .replace(/USDT$/, '/USDT')
    .replace('//', '/');
  if (!cleaned) return 'UNKNOWN';
  return cleaned.includes('/') ? cleaned : `${cleaned}/USDT`;
}

export function getScoreBucket(score = 0) {
  const s = Number(score) || 0;
  if (s >= 95) return '95-100';
  if (s >= 85) return '85-95';
  if (s >= 75) return '75-85';
  if (s >= 65) return '65-75';
  if (s >= 50) return '50-65';
  return '0-50';
}

function extractReasons(analysis) {
  return (analysis?.scoreBreakdown || [])
    .slice(0, 12)
    .map(item => item.reason || String(item))
    .filter(Boolean);
}

function normalizeDirection(direction = '') {
  const upper = String(direction || '').toUpperCase();
  if (upper.includes('LONG')) return 'LONG';
  if (upper.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function getAnalysisAuditPrice(analysis = {}) {
  const value = Number(
    analysis.analysisPrice ??
    analysis.entryPrice ??
    analysis.price ??
    analysis.tradeStrategy?.plannedEntry ??
    analysis.ticker?.lastPrice ??
    0
  );
  return Number.isFinite(value) && value > 0 ? value : null;
}

function getRecordRiskUnit(record = {}) {
  const entry = Number(record.entry || 0);
  const stop = Number(record.stopLoss || 0);
  const risk = Math.abs(entry - stop);
  return entry > 0 && stop > 0 && risk > 0 ? risk : null;
}

function hasValidTradePlanGeometry(direction, entry, stopLoss, takeProfit1) {
  const normalizedDirection = normalizeDirection(direction);
  const entryPrice = Number(entry || 0);
  const stop = Number(stopLoss || 0);
  const target = Number(takeProfit1 || 0);
  if (!(entryPrice > 0) || !(stop > 0) || !(target > 0)) return false;
  return normalizedDirection === 'LONG'
    ? stop < entryPrice && target > entryPrice
    : normalizedDirection === 'SHORT'
      ? stop > entryPrice && target < entryPrice
      : false;
}

function resolveJournalExecutionReadiness({ analysis = {}, direction, entry, stopLoss, takeProfit1, meta = {} }) {
  const hasGeometry = hasValidTradePlanGeometry(direction, entry, stopLoss, takeProfit1);
  const hasNoBlockers = !Array.isArray(analysis?.executionBlockers) || analysis.executionBlockers.length === 0;
  const explicitlyExecuted = String(meta.executionOutcome || '').toUpperCase() === 'EXECUTED' ||
    String(meta.decisionStatus || '').toUpperCase() === 'EXECUTED';
  const requestedExecutable = analysis?.isExecutable === true;

  const mode = String(meta.executionMode || analysis?.executionMode || analysis?.executionPlan?.executionMode || '').toUpperCase() === 'SCOUT' ? 'SCOUT' : 'FULL';
  const finalDecision = analysis?.finalExecutionDecision;
  const hasFinalDecision = finalDecision?.authority === 'final_execution_decision';
  let authority = { allowed: false, reason: 'FINAL_AUTHORITY_NOT_AVAILABLE' };
  if (hasFinalDecision) {
    try { authority = validateExecutionAuthority(analysis, mode); }
    catch { authority = { allowed: false, reason: 'FINAL_AUTHORITY_CHECK_FAILED' }; }
  }
  const technicalReady = requestedExecutable && hasGeometry && hasNoBlockers && authority.allowed === true;
  const downstreamBlocked = ['REJECTED', 'BLOCKED', 'EXECUTION_BLOCKED'].includes(String(meta.decisionStatus || '').toUpperCase());
  const ready = technicalReady && !downstreamBlocked;
  const reason = downstreamBlocked ? meta.rejectionReason || meta.executionReason || 'DOWNSTREAM_EXECUTION_BLOCKED' : !requestedExecutable || ready
    ? null
    : !hasGeometry
      ? 'INCOMPLETE_TRADE_PLAN'
      : !hasNoBlockers ? 'EXECUTION_BLOCKERS_PRESENT' : authority.reason;

  return { ready, technicalReady, downstreamBlocked, requestedExecutable, explicitlyExecuted, hasGeometry, hasNoBlockers, reason,
    mode, authorityStatus: !hasFinalDecision ? 'UNKNOWN' : authority.allowed === true ? 'AUTHORIZED' : 'NOT_AUTHORIZED',
    authorityReason: authority.reason || null };
}

function journalScoutAuthorization(record = {}) {
  return record.journalEvidence?.version === 'journal-authority-v2' ? record.journalEvidence.scoutAuthorization : 'UNKNOWN';
}

function isUsefulDiagnosticReason(reason) {
  const clean = String(reason || '').trim();
  if (!clean) return false;
  return ![
    'LONG',
    'SHORT',
    'NO_TRADE',
    'WATCHING',
    'NEUTRAL',
    'ENTRY',
    'SETUP',
    'EXECUTABLE',
    'Entrada candidata',
    'Setup em formacao',
    'Executavel pelo Nexus'
  ].includes(clean);
}

function firstUsefulReason(candidates = []) {
  return candidates.flat().find(isUsefulDiagnosticReason) || null;
}

function classifyMissedReason(record = {}) {
  const reason = firstUsefulReason([
    record.executionBlockers?.[0],
    record.features?.marketRegime?.policy?.hardBlockers?.[0],
    record.features?.marketRegime?.policy?.softBlockers?.[0],
    record.rejectionReason,
    record.executionReason,
    record.features?.decision?.noTradeReason,
    record.features?.scoreCalibration?.caps?.map(cap => cap?.reason),
    record.setupQuality
  ]);
  if (reason) return reason;

  const score = Number(record.score || 0);
  const wantsScout = record.executionMode === 'SCOUT' ||
    record.riskAdjustment?.executionModeOverride === 'SCOUT' ||
    record.signalStage === 'WATCHING';
  if (wantsScout && record.scoutReady !== true) return 'SCOUT_NEEDS_TRIGGER_CONTEXT';
  if (Number.isFinite(score) && score > 0 && score < 55) return 'SCORE_BELOW_MICRO_SCOUT_55';
  if (Number.isFinite(score) && score > 0 && score < 62) return 'SCORE_BELOW_SCOUT_62';
  if (Number.isFinite(score) && score < 85) return 'SCORE_BELOW_ALPHA_ENTRY_85';
  return 'MOTIVO_NAO_MAPEADO';
}

function getMissedReason(record = {}) {
  return firstUsefulReason([
    record.missedReason,
    record.opportunityAudit?.missedReason,
    record.opportunityAudit?.lastBlockedBy,
    classifyMissedReason(record)
  ]) || 'MOTIVO_NAO_MAPEADO';
}

function getMissedOpportunityKey(record = {}) {
  if (record.opportunityId) return String(record.opportunityId);
  const entry = Number(record.entry || record.opportunityAudit?.entry || 0);
  const stop = Number(record.stopLoss || record.opportunityAudit?.stopLoss || 0);
  const entryKey = Number.isFinite(entry) && entry > 0 ? entry.toPrecision(10) : 'no-entry';
  const stopKey = Number.isFinite(stop) && stop > 0 ? stop.toPrecision(10) : 'no-stop';
  return [
    normalizeJournalSymbol(record.symbol || '', record),
    normalizeDirection(record.direction),
    record.regimeAction || record.features?.marketRegime?.action || '',
    entryKey,
    stopKey
  ].join('|');
}

function dedupeMissedOpportunities(records = []) {
  const groups = new Map();
  for (const record of records) {
    const key = getMissedOpportunityKey(record);
    const mfeR = Math.max(0, Number(record.opportunityAudit?.mfeR || 0));
    const current = groups.get(key);
    if (!current) {
      groups.set(key, {
        key,
        record,
        records: [record],
        maxMfeR: mfeR
      });
      continue;
    }
    current.records.push(record);
    if (mfeR > current.maxMfeR) {
      current.maxMfeR = mfeR;
      current.record = record;
    }
  }
  return [...groups.values()];
}

function isTerminalExecution(record = {}) {
  const outcome = String(record.executionOutcome || record.outcome || '').toUpperCase();
  return ['EXECUTED', 'TP', 'WIN', 'PROFIT', 'SL', 'LOSS'].includes(outcome);
}

function updateOpportunityAuditForRecord(record = {}, currentPrice, now, analysis = {}, meta = {}) {
  const entry = Number(record.entry || 0);
  const direction = normalizeDirection(record.direction);
  if (!entry || !currentPrice || direction === 'NO_TRADE') return record;

  const riskUnit = getRecordRiskUnit(record);
  const move = direction === 'LONG'
    ? currentPrice - entry
    : entry - currentPrice;
  const movePct = entry > 0 ? (move / entry) * 100 : null;
  const moveR = riskUnit ? move / riskUnit : null;
  const previous = record.opportunityAudit || {};
  const mfeR = Number.isFinite(Number(previous.mfeR))
    ? Math.max(Number(previous.mfeR), Number.isFinite(moveR) ? moveR : Number(previous.mfeR))
    : (Number.isFinite(moveR) ? moveR : null);
  const maeR = Number.isFinite(Number(previous.maeR))
    ? Math.min(Number(previous.maeR), Number.isFinite(moveR) ? moveR : Number(previous.maeR))
    : (Number.isFinite(moveR) ? moveR : null);
  const mfePct = Number.isFinite(Number(previous.mfePct))
    ? Math.max(Number(previous.mfePct), Number.isFinite(movePct) ? movePct : Number(previous.mfePct))
    : (Number.isFinite(movePct) ? movePct : null);
  const maePct = Number.isFinite(Number(previous.maePct))
    ? Math.min(Number(previous.maePct), Number.isFinite(movePct) ? movePct : Number(previous.maePct))
    : (Number.isFinite(movePct) ? movePct : null);
  const movedEnoughToMiss = Number.isFinite(Number(mfeR)) && Number(mfeR) >= MISSED_OPPORTUNITY_R_THRESHOLD;
  const movedEnoughAgainst = Number.isFinite(Number(maeR)) && Number(maeR) <= CORRECTLY_AVOIDED_R_THRESHOLD;
  const executed = isTerminalExecution(record);
  const convertedToExecution = previous.convertedToExecution === true || executed;
  const missedOpportunity = !convertedToExecution && movedEnoughToMiss;
  const correctlyAvoided = !convertedToExecution && !missedOpportunity && movedEnoughAgainst;
  const latestBlocker = firstUsefulReason([
    meta.reasonBlocked,
    analysis?.executionPlan?.scout?.blockers?.[0],
    analysis?.executionPlan?.reasons?.[0],
    analysis?.executionBlockers?.[0],
    analysis?.noTradeReason
  ]);

  return {
    ...record,
    missedOpportunity,
    missedReason: missedOpportunity ? classifyMissedReason(record) : record.missedReason || null,
    opportunityAudit: {
      ...previous,
      version: 'opportunity-audit-v1',
      tracked: true,
      firstSeenAt: previous.firstSeenAt || record.timestamp || now,
      lastAuditAt: now,
      lastAuditPrice: currentPrice,
      entry,
      stopLoss: Number(record.stopLoss || 0) || null,
      riskUnit,
      currentMoveR: Number.isFinite(moveR) ? Number(moveR.toFixed(2)) : null,
      currentMovePct: Number.isFinite(movePct) ? Number(movePct.toFixed(2)) : null,
      mfeR: Number.isFinite(Number(mfeR)) ? Number(Number(mfeR).toFixed(2)) : null,
      maeR: Number.isFinite(Number(maeR)) ? Number(Number(maeR).toFixed(2)) : null,
      mfePct: Number.isFinite(Number(mfePct)) ? Number(Number(mfePct).toFixed(2)) : null,
      maePct: Number.isFinite(Number(maePct)) ? Number(Number(maePct).toFixed(2)) : null,
      missedOpportunity,
      missedReason: missedOpportunity ? classifyMissedReason(record) : previous.missedReason || null,
      correctlyAvoided,
      convertedToExecution,
      lastOpportunityStage: meta.opportunityStage || analysis?.executionPlan?.state || previous.lastOpportunityStage || null,
      lastBlockedBy: latestBlocker || previous.lastBlockedBy || null,
      lastGenericScore: Number(analysis?.genericScore ?? analysis?.confidenceScore ?? analysis?.score100 ?? 0) || null,
      lastRouteScore: Number(analysis?.executionPlan?.routeEvidence?.opportunityScore ?? analysis?.routeScore ?? 0) || null,
      lastRouteKey: analysis?.executionPlan?.route?.key || previous.lastRouteKey || null,
    }
  };
}

function updatePendingOpportunityAudits(records = [], analysis = {}, meta = {}) {
  const now = meta.timestamp || Date.now();
  const currentPrice = getAnalysisAuditPrice(analysis);
  const symbolContext = {
    marketType: analysis?.marketType || meta.marketType,
    assetClass: analysis?.assetClass || analysis?.asset?.assetClass || meta.assetClass
  };
  const symbol = normalizeJournalSymbol(analysis?.symbol || meta.symbol || '', symbolContext);
  const direction = normalizeDirection(analysis?.rawSignal || analysis?.signal || meta.direction);
  const opportunityId = buildJournalOpportunityId(analysis, meta);
  if (!currentPrice || !symbol || direction === 'NO_TRADE') return records;

  const currentIsExecution = String(meta.executionOutcome || '').toUpperCase() === 'EXECUTED' ||
    String(meta.decisionStatus || '').toUpperCase() === 'EXECUTED';

  return records.map(record => {
    const sameOpportunity = record.opportunityId && opportunityId
      ? String(record.opportunityId) === String(opportunityId)
      : true;
    const sameSymbol = normalizeJournalSymbol(record.symbol, record) === symbol;
    const sameDirection = normalizeDirection(record.direction) === direction;
    const age = now - Number(record.timestamp || 0);
    if (!sameOpportunity || !sameSymbol || !sameDirection || age < 60_000 || age > OPPORTUNITY_AUDIT_WINDOW_MS) return record;
    if (currentIsExecution) {
      return {
        ...record,
        missedOpportunity: false,
        opportunityAudit: {
          ...(record.opportunityAudit || {}),
          convertedToExecution: true,
          convertedAt: now,
          lastAuditAt: now,
          lastAuditPrice: currentPrice
        }
      };
    }
    return updateOpportunityAuditForRecord(record, currentPrice, now, analysis, meta);
  });
}

export function buildSignalRecord(analysis, meta = {}) {
  const timestamp = meta.timestamp || Date.now();
  const marketType = analysis?.marketType || meta.marketType || 'unknown';
  const assetClass = normalizeJournalAssetClass({
    marketType,
    assetClass: analysis?.assetClass || analysis?.asset?.assetClass || meta.assetClass
  });
  const symbol = normalizeJournalSymbol(analysis?.symbol || meta.symbol || 'UNKNOWN', { marketType, assetClass });
  const executionPlan = analysis?.executionPlan || {};
  const direction = normalizeDirection(analysis?.rawSignal ?? analysis?.finalExecutionDecision?.direction ?? analysis?.signal ?? 'NO_TRADE');
  const normalizedPlanDirection = normalizeDirection(executionPlan.direction);
  const operationalPlanDirection = normalizedPlanDirection === 'NO_TRADE' ? null : normalizedPlanDirection;
  const analyticalDirection = direction === 'NO_TRADE' ? null : direction;
  const directionSource = analysis?.rawSignal != null ? 'rawSignal'
    : analysis?.finalExecutionDecision?.direction != null ? 'finalExecutionDecision.direction'
      : analysis?.signal != null ? 'signal' : null;
  const score = Number(analysis?.score100 ?? analysis?.confidenceScore ?? 0);
  const genericScore = Number(analysis?.genericScore ?? analysis?.confidenceScore ?? analysis?.score100 ?? 0);
  const routeScore = Number(executionPlan.routeEvidence?.opportunityScore ?? analysis?.routeScore ?? 0);
  const detectionPrice = getAnalysisAuditPrice(analysis);
  const id = `${timestamp}-${symbol.replace('/', '')}-${direction}-${score}`;
  const routeKey = executionPlan.route?.key || analysis?.setupType || 'UNCLASSIFIED';
  const setupType = executionPlan.thesis?.setupType || analysis?.setupType || null;
  const planCreatedAt = executionPlan.createdAt || analysis?.firstDetectedAt || meta.thesisCreatedAt || timestamp;
  const entry = positiveNumber(executionPlan.levels?.entry, analysis?.entryPrice, analysis?.price, analysis?.analysisPrice);
  const stopLoss = positiveNumber(executionPlan.levels?.stopLoss, analysis?.tradeStrategy?.stopLoss);
  const takeProfit1 = positiveNumber(executionPlan.levels?.takeProfit1, analysis?.tradeStrategy?.takeProfit);
  const takeProfit2 = positiveNumber(executionPlan.levels?.takeProfit2, analysis?.tradeStrategy?.takeProfit2);
  const takeProfit3 = positiveNumber(executionPlan.levels?.takeProfit3, analysis?.tradeStrategy?.takeProfit3);
  const executionReadiness = resolveJournalExecutionReadiness({
    analysis,
    direction,
    entry,
    stopLoss,
    takeProfit1,
    meta
  });
  const journalBlockers = [
    ...(analysis?.executionBlockers || []),
    ...(executionReadiness.reason && !analysis?.executionBlockers?.includes(executionReadiness.reason)
      ? [executionReadiness.reason]
      : [])
  ];
  const opportunityId = buildJournalOpportunityId(analysis, { ...meta, timestamp });
  const snapshotId = meta.snapshotId || buildJournalSnapshotId(opportunityId, analysis, { ...meta, timestamp });
  const thesisId = meta.thesisId || analysis?.thesisId || executionPlan.thesis?.id || stableJournalId('thesis', [opportunityId]);
  const planId = meta.planId || executionPlan.id || stableJournalId('plan', [
    thesisId, entry, stopLoss, takeProfit1, takeProfit2, takeProfit3, analysis?.executionTF
  ]);
  const signalId = meta.signalId || stableJournalId('signal', [
    planId, timestamp, meta.decisionStatus, meta.opportunityStage
  ]);
  const riskUnit = entry > 0 && stopLoss > 0 ? Math.abs(entry - stopLoss) : null;
  const reportedOpportunityStage = meta.opportunityStage ||
    (String(meta.executionOutcome || '').toUpperCase() === 'EXECUTED' ? 'EXECUTED'
      : executionReadiness.ready ? (executionReadiness.mode === 'SCOUT' ? 'SCOUT_READY' : 'FULL_READY')
        : analysis?.executionPlan?.scoutReady === true || analysis?.scoutPlan?.ready === true ? 'SCOUT_READY'
          : analysis?.executionPlan?.candidateReady === true || analysis?.executionPlan?.scoutCandidate?.ready === true ? 'SCOUT_CANDIDATE'
            : meta.decisionStatus === 'REJECTED' ? 'BLOCKED_OR_REJECTED'
              : 'MONITORED');
  const scoutReadinessValues = [analysis?.executionPlan?.scoutReady, analysis?.executionPlan?.scout?.ready, analysis?.scoutPlan?.ready];
  const scoutTechnicallyReady = scoutReadinessValues.includes(true) ? true : scoutReadinessValues.includes(false) ? false : null;
  const orderId = meta.orderId || meta.execution?.orderId || analysis?.orderId || null;
  const executionReported = executionReadiness.explicitlyExecuted && Boolean(orderId);
  const effectiveExecutionAuthorization = executionReadiness.downstreamBlocked ? 'BLOCKED' : executionReported ? 'EXECUTION_REPORTED' : 'NOT_EVALUATED';
  const scoutAuthorization = executionReadiness.mode !== 'SCOUT' ? 'UNKNOWN'
    : executionReadiness.authorityStatus === 'NOT_AUTHORIZED' || executionReadiness.downstreamBlocked ? 'NOT_AUTHORIZED'
      : executionReported ? 'EXECUTION_REPORTED' : 'UNKNOWN';
  const opportunityStage = reportedOpportunityStage === 'SCOUT_READY' && scoutAuthorization !== 'AUTHORIZED'
    ? 'SCOUT_CANDIDATE'
    : reportedOpportunityStage === 'FULL_READY' && !executionReadiness.ready ? 'MONITORED' : reportedOpportunityStage;
  const outcomeReported = meta.outcome == null ? null : String(meta.outcome).toUpperCase() !== 'PENDING';

  return {
    id,
    eventId: id,
    auxiliaryOpinion: analysis?.auxiliaryOpinion || null,
    indicatorSnapshotId: analysis?.chartIndicatorSnapshot?.snapshotId || null,
    opportunityId,
    snapshotId,
    thesisId,
    planId,
    signalId,
    orderId,
    timestamp,
    source: meta.source || 'unknown',
    inputDataQuality: analysis?.inputDataQuality ? summarizeInputDataQuality(analysis.inputDataQuality, {
      stage: ['REJECTED', 'BLOCKED'].includes(meta.decisionStatus) ? 'REJECTION'
        : ['PUBLISHED', 'EXECUTABLE'].includes(meta.decisionStatus) ? 'PUBLICATION' : 'JOURNAL_EVENT',
      observedAt: Date.now(), blockers: journalBlockers
    }) : null,
    mode: meta.mode || meta.analysisMode || analysis?.mode || analysis?.requestMode || null,
    symbol,
    marketType,
    assetClass,
    exchangeSource: analysis?.exchangeSource || meta.exchangeSource || meta.exchange || null,
    direction,
    directionEvidence: {
      version: 'journal-direction-evidence-v1',
      analytical: analyticalDirection,
      analyticalSource: directionSource,
      operationalPlan: operationalPlanDirection,
      communicated: null,
      consistency: analyticalDirection && operationalPlanDirection
        ? analyticalDirection === operationalPlanDirection ? 'CONSISTENT' : 'CONFLICT'
        : 'INDETERMINATE'
    },
    observationalDirection: analysis?.movementStageObservation?.direction ?? executionPlan.direction ?? null,
    signalStage: analysis?.signalStage || 'NEUTRAL',
    rawIsExecutable: analysis?.isExecutable === true,
    isExecutable: executionReadiness.ready,
    executionReadiness,
    score,
    scoreSemantics: analysis?.scoreSemantics || {
      version: 'technical-score-semantics-v1',
      type: 'HEURISTIC_TECHNICAL_RANKING',
      calibratedProbability: false
    },
    priceSeen: detectionPrice,
    stage: analysis?.signalStage || meta.opportunityStage || 'WATCHING',
    route: mapRouteToGroup(routeKey, setupType),
    blockers: journalBlockers,
    genericScore,
    routeScore: Number.isFinite(routeScore) ? routeScore : null,
    routeKey,
    routeLabel: executionPlan.route?.label || null,
    setupType,
    scoreBucket: getScoreBucket(score),
    setupQuality: analysis?.setupQuality || null,
    decisionStatus: meta.decisionStatus === 'EXECUTABLE' && !executionReadiness.ready
      ? 'OBSERVED'
      : meta.decisionStatus || 'OBSERVED',
    rejectionReason: meta.rejectionReason || executionReadiness.reason || null,
    executionOutcome: meta.executionOutcome || null,
    executionReason: meta.executionReason || null,
    executionMode: meta.executionMode || analysis?.executionMode || analysis?.executionPlan?.executionMode || analysis?.riskAdjustment?.executionModeOverride || null,
    positionSizeMultiplier: meta.positionSizeMultiplier ?? analysis?.positionSizeMultiplier ?? analysis?.executionPlan?.positionSizeMultiplier ?? analysis?.riskAdjustment?.positionSizeMultiplier ?? null,
    scoutReady: analysis?.executionPlan?.scoutReady === true || analysis?.scoutPlan?.ready === true,
    scoutPlan: analysis?.scoutPlan || analysis?.executionPlan?.scout || null,
    scoutCandidateReady: analysis?.executionPlan?.candidateReady === true || analysis?.executionPlan?.scoutCandidate?.ready === true,
    scoutCandidate: analysis?.executionPlan?.scoutCandidate || null,
    executionTF: analysis?.executionTF || null,
    analysisMode: analysis?.analysisMode || null,
    dominantRegime: analysis?.marketRegime?.dominantRegime || null,
    regimeAction: analysis?.marketRegime?.action || null,
    regimeConfidence: analysis?.marketRegime?.confidence ?? null,
    regimeScore: analysis?.marketRegime?.regimeScore ?? null,
    regimeExecutionScore: analysis?.marketRegime?.executionScore ?? null,
    entry,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskReward: Number(analysis?.tradeStrategy?.riskReward || 0),
    tpSource: analysis?.tradeStrategy?.tpSource || null,
    blockedByGuard: !!analysis?.blockedByGuard,
    executionBlockers: journalBlockers,
    executionWarnings: analysis?.executionWarnings || [],
    riskAdjustment: analysis?.riskAdjustment || null,
    tradePlan: analysis?.tradePlan || null,
    opportunityStage,
    reportedOpportunityStage,
    journalEvidence: {
      version: 'journal-authority-v2',
      candidateIdentified: normalizeDirection(direction) !== 'NO_TRADE' && (scoutTechnicallyReady || executionReadiness.technicalReady ||
        executionPlan.candidateReady === true || executionPlan.scoutCandidate?.ready === true || ['SCOUT_CANDIDATE', 'SCOUT_READY'].includes(reportedOpportunityStage)),
      scoutTechnicallyReady,
      scoutCentralAuthority: executionReadiness.mode === 'SCOUT' ? executionReadiness.authorityStatus : 'UNKNOWN',
      scoutAuthorization,
      technicalPlanApproved: executionReadiness.technicalReady,
      signalApproved: executionReadiness.ready,
      effectiveExecutionAuthorization,
      publicationReported: typeof meta.publicationReported === 'boolean' ? meta.publicationReported
        : String(meta.decisionStatus || '').toUpperCase() === 'PUBLISHED' ? true : null,
      simulatedOrderReported: String(meta.mode || '').toUpperCase() === 'TEST' && executionReported ? true : null,
      outcomeReported
    },
    frozenPlan: {
      version: 'frozen-plan-v1',
      frozenAt: timestamp,
      opportunityId,
      snapshotId,
      thesisId,
      planId,
      direction: operationalPlanDirection,
      setupType,
      routeKey,
      executionTF: analysis?.executionTF || null,
      entry: entry || null,
      stopLoss: stopLoss || null,
      takeProfit1: takeProfit1 || null,
      takeProfit2: takeProfit2 || null,
      takeProfit3: takeProfit3 || null,
      riskReward: Number(analysis?.tradeStrategy?.riskReward || 0) || null,
      tpSource: analysis?.tradeStrategy?.tpSource || null
    },
    missedOpportunity: false,
    missedReason: null,
    opportunityAudit: {
      version: 'opportunity-audit-v1',
      opportunityId,
      tracked: normalizeDirection(direction) !== 'NO_TRADE' && entry > 0,
      firstSeenAt: timestamp,
      firstSeenPrice: detectionPrice,
      lastAuditAt: null,
      lastAuditPrice: null,
      entry,
      stopLoss: stopLoss || null,
      riskUnit,
      mfeR: null,
      maeR: null,
      mfePct: null,
      maePct: null,
      missedOpportunity: false,
      missedReason: null,
      correctlyAvoided: false,
      convertedToExecution: String(meta.executionOutcome || '').toUpperCase() === 'EXECUTED'
    },
    features: {
      scoreFamilies: analysis?.scoreFamilies || {},
      scoreComponents: analysis?.scoreComponents || {},
      scoreCalibration: analysis?.scoreCalibration ? {
        version: analysis.scoreCalibration.version,
        preCapScore: analysis.scoreCalibration.preCapScore,
        finalConfidence: analysis.scoreCalibration.finalConfidence,
        caps: analysis.scoreCalibration.caps || [],
        shadowCandidate: analysis.scoreCalibration.shadowCandidate ? {
          version: analysis.scoreCalibration.shadowCandidate.version,
          operational: false,
          preCapScore: analysis.scoreCalibration.shadowCandidate.preCapScore,
          finalConfidence: analysis.scoreCalibration.shadowCandidate.finalConfidence,
          blocks: analysis.scoreCalibration.shadowCandidate.blocks || {},
          caps: analysis.scoreCalibration.shadowCandidate.caps || [],
          weights: analysis.scoreCalibration.shadowCandidate.weights || {},
          weightsSum: analysis.scoreCalibration.shadowCandidate.weightsSum
        } : null
      } : null,
      reasons: extractReasons(analysis),
      smc: {
        trend: analysis?.smartMoneyData?.trend || null,
        bos: !!analysis?.smartMoneyData?.bosDetected,
        choch: !!analysis?.smartMoneyData?.chochDetected,
        orderBlocks: analysis?.smartMoneyData?.orderBlocks?.length || 0,
        fvgs: analysis?.smartMoneyData?.fvgs?.length || 0,
        liquidityZones: analysis?.smartMoneyData?.liquidityZones?.length || 0,
      },
      htf: analysis?.multiTFConfluence?.htfBias || {},
      volume24h: Number(analysis?.volume24h || 0),
      institutionalFlow: {
        longScore: analysis?.institutionalFlow?.long?.score ?? null,
        shortScore: analysis?.institutionalFlow?.short?.score ?? null,
        volumeMomentum: analysis?.institutionalFlow?.volumeMomentum ?? null,
        orderFlowAvailable: analysis?.institutionalFlow?.orderFlow?.available === true,
      },
      earlyMove: analysis?.earlyMove ? {
        available: analysis.earlyMove.available === true,
        direction: analysis.earlyMove.direction || null,
        score: analysis.earlyMove.score ?? null,
        phase: analysis.earlyMove.phase || null,
        shouldWatch: analysis.earlyMove.shouldWatch === true,
        scoutBias: analysis.earlyMove.scoutBias === true,
        reasons: analysis.earlyMove.reasons || []
      } : null,
      movementLifecycle: analysis?.movementLifecycle ? {
        available: analysis.movementLifecycle.available === true,
        direction: analysis.movementLifecycle.direction || null,
        phase: analysis.movementLifecycle.phase || null,
        scores: analysis.movementLifecycle.scores || {},
        shouldWatch: analysis.movementLifecycle.shouldWatch === true,
        allowsScout: analysis.movementLifecycle.allowsScout === true,
        blocksChase: analysis.movementLifecycle.blocksChase === true,
        nextTrigger: analysis.movementLifecycle.nextTrigger || null,
        reasons: analysis.movementLifecycle.reasons || []
      } : null,
      entryTiming: analysis?.entryTiming ? {
        phase: analysis.entryTiming.phase || null,
        action: analysis.entryTiming.action || null,
        blocked: analysis.entryTiming.blocked === true,
        sizeMultiplierCap: analysis.entryTiming.sizeMultiplierCap ?? null,
        blockers: analysis.entryTiming.blockers || [],
        warnings: analysis.entryTiming.warnings || [],
        reasons: analysis.entryTiming.reasons || [],
        metrics: analysis.entryTiming.metrics || {}
      } : null,
      marketRegime: analysis?.marketRegime ? {
        version: analysis.marketRegime.version,
        dominantRegime: analysis.marketRegime.dominantRegime,
        action: analysis.marketRegime.action,
        confidence: analysis.marketRegime.confidence,
        regimeScore: analysis.marketRegime.regimeScore,
        executionScore: analysis.marketRegime.executionScore,
        direction: analysis.marketRegime.direction,
        scoreVector: analysis.marketRegime.scoreVector || {},
        conflicts: (analysis.marketRegime.conflicts || []).map(conflict => conflict.type || conflict),
        policy: analysis.marketRegime.executionPolicy ? {
          version: analysis.marketRegime.executionPolicy.version,
          suggestedRouter: analysis.marketRegime.executionPolicy.suggestedRouter,
          regimeAllowsExecution: analysis.marketRegime.executionPolicy.regimeAllowsExecution,
          requiredTrigger: analysis.marketRegime.executionPolicy.requiredTrigger,
          blockers: analysis.marketRegime.executionPolicy.blockers || [],
          hardBlockers: analysis.marketRegime.executionPolicy.hardBlockers || [],
          softBlockers: analysis.marketRegime.executionPolicy.softBlockers || [],
          scoreCaps: analysis.marketRegime.executionPolicy.scoreCaps || []
        } : null
      } : null,
      decision: {
        setupType: analysis?.setupType || null,
        rawSetupType: analysis?.rawSetupType || null,
        tradeContext: analysis?.tradeContext || null,
        longScore: analysis?.directionalScores?.long ?? null,
        shortScore: analysis?.directionalScores?.short ?? null,
        edgeDelta: analysis?.directionalScores?.edgeDelta ?? null,
        noTradeReason: analysis?.noTradeReason || null,
      },
    },
    outcome: meta.outcome || 'PENDING',
    pnl: meta.pnl ?? null,
    mfe: meta.mfe ?? null,
    mae: meta.mae ?? null,
    timeToTargetMs: meta.timeToTargetMs ?? null,
    resolvedAt: meta.resolvedAt || null,
  };
}

export function recordSignal(analysis, meta = {}) {
  try {
    const record = buildSignalRecord(analysis, meta);
    
    // Evitar salvar registros NEUTRAL ou NO_TRADE desnecessários
    const direction = String(record.direction || '').toUpperCase();
    if (direction === 'NO_TRADE' || direction === 'NEUTRAL' || direction === 'NO_SIGNAL') {
      const isExecuted = meta.executionOutcome === 'EXECUTED' || 
                         String(meta.opportunityStage).toUpperCase() === 'EXECUTED';
      if (!isExecuted) {
        androsMetrics.recordSignal({ published: false, market: meta.marketType, mode: meta.mode, timeframe: analysis?.timeframe || analysis?.executionTF, reasonCode: direction });
        return null; // Descarta registros sem execução real/auditada
      }
    }

    let records = updatePendingOpportunityAudits(readJournal(), analysis, meta);
    const exists = records.some(item =>
      item.symbol === record.symbol &&
      item.direction === record.direction &&
      item.source === record.source &&
      Math.abs(item.timestamp - record.timestamp) < 60_000
    );
    if (!exists) {
      records.push(record);
      appendJournalMeasurementSnapshot(record, 'SIGNAL_RECORDED');
    }
    writeJournal(records);
    registerSimulatedTradeFromSignal(record).catch(error => {
      logger.warn(`[SIGNAL JOURNAL] Falha ao criar trade simulado de auditoria: ${error.message}`);
    });
    if (record.journalEvidence.publicationReported === true || ['REJECTED', 'BLOCKED', 'EXECUTION_BLOCKED'].includes(record.decisionStatus)) {
      androsMetrics.recordSignal({ published: record.journalEvidence.publicationReported === true, market: record.marketType, mode: record.mode, timeframe: record.timeframe || record.executionTF });
    }
    return record;
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao registrar sinal: ${error.message}`);
    return null;
  }
}

export function auditOpportunityProgress(analysis, meta = {}) {
  try {
    const records = updatePendingOpportunityAudits(readJournal(), analysis, meta);
    writeJournal(records);
    return true;
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao atualizar oportunidade monitorada: ${error.message}`);
    return false;
  }
}

function sameIdentityValue(left, right) {
  if (left == null || right == null) return false;
  return String(left).trim().toLowerCase() === String(right).trim().toLowerCase();
}

export function findTradeOutcomeRecord(records = [], identity = {}) {
  const signalId = identity.signalId || identity.journalSignalId || null;
  const orderIds = [identity.orderId, identity.clientOrderId].filter(Boolean);
  const opportunityId = identity.opportunityId || null;
  const hasStableIdentity = Boolean(signalId || orderIds.length || opportunityId);
  if (!hasStableIdentity) return { index: -1, reason: 'OUTCOME_IDENTITY_MISSING', candidates: 0 };

  const normalizedSymbol = identity.symbol
    ? normalizeJournalSymbol(identity.symbol, identity)
    : null;
  const expectedDirection = identity.direction ? normalizeDirection(identity.direction) : null;
  const expectedMarket = identity.marketType ? String(identity.marketType).toLowerCase() : null;
  const expectedExchange = identity.exchange || identity.exchangeSource || null;
  const expectedTimeframe = identity.executionTF || identity.timeframe || null;

  const matches = records.reduce((acc, record, index) => {
    if (String(record.outcome || '').toUpperCase() !== 'PENDING') return acc;
    const identifierMatch = signalId
      ? sameIdentityValue(record.signalId, signalId)
      : orderIds.length
        ? orderIds.some(candidate => sameIdentityValue(record.orderId, candidate))
        : sameIdentityValue(record.opportunityId, opportunityId) && String(record.decisionStatus || '').toUpperCase() === 'EXECUTED';
    if (!identifierMatch) return acc;
    if (normalizedSymbol && normalizeJournalSymbol(record.symbol, record) !== normalizedSymbol) return acc;
    if (expectedDirection && normalizeDirection(record.direction) !== expectedDirection) return acc;
    if (expectedMarket && String(record.marketType || '').toLowerCase() !== expectedMarket) return acc;
    if (expectedExchange && !sameIdentityValue(record.exchangeSource, expectedExchange)) return acc;
    if (expectedTimeframe && !sameIdentityValue(record.executionTF || record.timeframe, expectedTimeframe)) return acc;
    acc.push(index);
    return acc;
  }, []);

  if (matches.length !== 1) {
    return {
      index: -1,
      reason: matches.length === 0 ? 'OUTCOME_IDENTITY_NOT_FOUND' : 'OUTCOME_IDENTITY_AMBIGUOUS',
      candidates: matches.length
    };
  }
  return { index: matches[0], reason: null, candidates: 1 };
}

export function recordTradeOutcome({
  symbol,
  direction,
  pnl,
  pnlUnit = null,
  pnlBasis = 'UNVERIFIED_COSTS',
  pnlSource = null,
  pnlReliable = false,
  measurementKind = 'UNVERIFIED',
  outcome,
  mfe = null,
  mae = null,
  timeToTargetMs = null,
  marketType = null,
  assetClass = null,
  exchange = null,
  executionTF = null,
  signalId = null,
  journalSignalId = null,
  orderId = null,
  clientOrderId = null,
  opportunityId = null
}) {
  try {
    const records = readJournal();
    const match = findTradeOutcomeRecord(records, {
      symbol,
      direction,
      marketType,
      assetClass,
      exchange,
      executionTF,
      signalId,
      journalSignalId,
      orderId,
      clientOrderId,
      opportunityId
    });
    if (match.index === -1) {
      logger.warn(`[SIGNAL JOURNAL] Outcome ignorado para ${symbol || 'UNKNOWN'}: ${match.reason} (${match.candidates} candidato(s)).`);
      return null;
    }
    const actualIndex = match.index;
    records[actualIndex] = {
      ...records[actualIndex],
      ...(records[actualIndex].journalEvidence?.version === 'journal-authority-v2' ? {
        journalEvidence: { ...records[actualIndex].journalEvidence, outcomeReported: true }
      } : {}),
      outcome: outcome || (Number(pnl) >= 0 ? 'WIN' : 'LOSS'),
      pnl: pnl !== null && pnl !== undefined && pnl !== '' && Number.isFinite(Number(pnl)) ? Number(pnl) : null,
      pnlUnit,
      pnlBasis,
      pnlSource,
      pnlReliable,
      measurementKind,
      measurementVersion: 'outcome-v3',
      mfe,
      mae,
      timeToTargetMs,
      resolvedAt: Date.now(),
      outcomeIdentity: {
        signalId: signalId || journalSignalId || records[actualIndex].signalId || null,
        orderId: orderId || clientOrderId || records[actualIndex].orderId || null,
        opportunityId: opportunityId || records[actualIndex].opportunityId || null,
        marketType: marketType || records[actualIndex].marketType || null,
        exchange: exchange || records[actualIndex].exchangeSource || null,
        executionTF: executionTF || records[actualIndex].executionTF || null,
        matchedBy: signalId || journalSignalId ? 'signalId' : orderId || clientOrderId ? 'orderId' : 'opportunityId'
      },
      missedOpportunity: false,
      opportunityAudit: {
        ...(records[actualIndex].opportunityAudit || {}),
        convertedToExecution: true,
        missedOpportunity: false,
        lastAuditAt: Date.now()
      }
    };
    writeJournal(records);
    appendJournalMeasurementSnapshot(records[actualIndex], 'OUTCOME_RECORDED');
    return records[actualIndex];
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao registrar outcome: ${error.message}`);
    return null;
  }
}

export function getSignalMetrics({ symbol = null, marketType = null, assetClass = null } = {}) {
  const normalized = symbol ? normalizeJournalSymbol(symbol, { marketType, assetClass }) : null;
  const currentJournalRecords = readJournal();
  const archivedRecords = readJournalMeasurementArchive();
  const allRecords = mergeJournalMeasurementRecords(currentJournalRecords, archivedRecords).filter(r =>
    (!normalized || normalizeJournalSymbol(r.symbol, r) === normalized) &&
    (!marketType || String(r.marketType || '').toLowerCase() === String(marketType).toLowerCase()) &&
    (!assetClass || normalizeJournalAssetClass(r) === normalizeJournalAssetClass({ assetClass }))
  );
  const records = allRecords.filter(shouldArchiveMeasurementRecord);
  const bucketNames = ['65-75', '75-85', '85-95', '95-100'];
  const buckets = {};
  const rejected = allRecords.filter(r => r.decisionStatus === 'REJECTED');
  const rejectedByReason = rejected.reduce((acc, r) => {
    const key = r.rejectionReason || r.executionBlockers?.[0] || r.setupQuality || 'UNKNOWN';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  for (const bucket of bucketNames) {
    buckets[bucket] = calcClosedMetrics(records.filter(r => r.scoreBucket === bucket));
  }

  const summary = calcClosedMetrics(records);
  return {
    available: summary.closedSignals >= MIN_VALIDATED_SAMPLE && !summary.mixedMeasurements,
    trusted: false,
    minimumSample: MIN_VALIDATED_SAMPLE,
    message: 'Somente outcomes com unidade, origem e custos liquidos verificados. Coortes separadas; quantidade nao valida edge.',
    summary,
    history: {
      source: archivedRecords.length ? 'CURRENT_JOURNAL_PLUS_APPEND_ONLY_MEASUREMENT_ARCHIVE' : 'CURRENT_JOURNAL_WINDOW_ONLY',
      currentJournalRecords: currentJournalRecords.length,
      archivedUniqueRecords: archivedRecords.length,
      measurementRecords: records.length,
      archivePath: JOURNAL_ARCHIVE_PATH
    },
    rejected: {
      total: rejected.length,
      byReason: rejectedByReason,
      byReasonDisplay: Object.fromEntries(
        Object.entries(rejectedByReason).map(([reason, count]) => [translateDecisionReason(reason), count])
      ),
    },
    buckets,
    regimeMetrics: buildRegimeMetrics(allRecords),
    recent: records.slice(-25).reverse(),
  };
}

function incrementCounter(acc, key, amount = 1) {
  const clean = String(key || '').trim();
  if (!clean) return acc;
  acc[clean] = (acc[clean] || 0) + amount;
  return acc;
}

function topEntries(counter, limit = 8) {
  return Object.entries(counter)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([reason, count]) => ({
      code: reason,
      reason: translateDecisionReason(reason),
      count
    }));
}

function getRecordRegime(record) {
  return String(record.dominantRegime || record.features?.marketRegime?.dominantRegime || 'UNMAPPED').toUpperCase();
}

function isRecordBlocked(record) {
  return record.decisionStatus === 'REJECTED' ||
    record.blockedByGuard === true ||
    record.signalStage === 'GUARD_BLOCKED' ||
    (record.executionBlockers || []).length > 0 ||
    (record.features?.marketRegime?.policy?.hardBlockers || []).length > 0;
}

function buildRegimeMetrics(records = []) {
  const buckets = {};
  for (const record of records) {
    const key = getRecordRegime(record);
    if (!buckets[key]) {
      buckets[key] = {
        regime: key,
        label: translateRegime(key),
        signals: 0,
        scoutCandidates: 0,
        scouts: 0,
        full: 0,
        blocked: 0,
        watch: 0,
        executed: 0,
        missed: 0,
        correctlyAvoided: 0,
        potentialMissedR: 0,
        auditedSignals: 0,
        totalMfeR: 0,
        totalMaeR: 0,
        avgScore: 0,
        topBlocks: {},
        topMissedReasons: {},
        missedGroups: {}
      };
    }
    const bucket = buckets[key];
    const score = Number(record.score || 0);
    bucket.signals += 1;
    bucket.avgScore += Number.isFinite(score) ? score : 0;

    if (record.scoutCandidateReady === true) bucket.scoutCandidates += 1;
    if (journalScoutAuthorization(record) === 'EXECUTION_REPORTED') bucket.scouts += 1;
    if (record.journalEvidence?.version === 'journal-authority-v2' && record.journalEvidence.effectiveExecutionAuthorization === 'EXECUTION_REPORTED' && record.executionReadiness?.mode === 'FULL') bucket.full += 1;
    if (record.executionOutcome === 'EXECUTED') bucket.executed += 1;
    const audit = record.opportunityAudit || {};
    if (Number.isFinite(Number(audit.mfeR))) {
      bucket.auditedSignals += 1;
      bucket.totalMfeR += Number(audit.mfeR || 0);
      if (Number.isFinite(Number(audit.maeR))) bucket.totalMaeR += Number(audit.maeR || 0);
    }
    if (record.missedOpportunity === true || audit.missedOpportunity === true) {
      const missedKey = getMissedOpportunityKey(record);
      const mfeR = Math.max(0, Number(audit.mfeR || 0));
      if (!bucket.missedGroups[missedKey]) {
        bucket.missedGroups[missedKey] = {
          mfeR,
          reason: getMissedReason(record)
        };
        bucket.missed += 1;
        bucket.potentialMissedR += mfeR;
        incrementCounter(bucket.topMissedReasons, getMissedReason(record));
      } else if (mfeR > bucket.missedGroups[missedKey].mfeR) {
        bucket.potentialMissedR += mfeR - bucket.missedGroups[missedKey].mfeR;
        bucket.missedGroups[missedKey].mfeR = mfeR;
      }
    }
    if (audit.correctlyAvoided === true) bucket.correctlyAvoided += 1;
    if (isRecordBlocked(record)) {
      bucket.blocked += 1;
      const reason = firstUsefulReason([
        record.executionBlockers?.[0],
        record.rejectionReason,
        record.features?.marketRegime?.policy?.hardBlockers?.[0],
        record.features?.scoreCalibration?.caps?.[0]?.reason,
        record.setupQuality
      ]) || 'BLOQUEIO_NAO_MAPEADO';
      incrementCounter(bucket.topBlocks, reason);
    }
  }

  return Object.values(buckets)
    .map(bucket => ({
      ...bucket,
      avgScore: bucket.signals ? Math.round(bucket.avgScore / bucket.signals) : 0,
      avgMfeR: bucket.auditedSignals ? Number((bucket.totalMfeR / bucket.auditedSignals).toFixed(2)) : null,
      avgMaeR: bucket.auditedSignals ? Number((bucket.totalMaeR / bucket.auditedSignals).toFixed(2)) : null,
      potentialMissedR: Number(bucket.potentialMissedR.toFixed(2)),
      watch: Math.max(0, bucket.signals - bucket.scouts - bucket.full - bucket.blocked),
      topBlocks: topEntries(bucket.topBlocks, 4),
      topMissedReasons: topEntries(bucket.topMissedReasons, 4),
      missedGroups: undefined
    }))
    .sort((a, b) => b.signals - a.signals);
}

function percentile(values, ratio) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * ratio)));
  return sorted[idx];
}

function buildDiagnosticWindow(records, now, hours) {
  const windowMs = hours * 60 * 60 * 1000;
  const scoped = records.filter(r => now - Number(r.timestamp || 0) <= windowMs);
  const rejectionReasons = {};
  const executionBlockers = {};
  const executionOutcomes = {};
  const regimeHardBlockers = {};
  const scoreCaps = {};
  const regimes = {};
  const missedReasons = {};
  const missedRegimes = {};

  for (const record of scoped) {
    const reason = [
      record.executionBlockers?.[0],
      record.rejectionReason,
      record.features?.decision?.noTradeReason,
      record.setupQuality
    ].find(isUsefulDiagnosticReason) || null;
    incrementCounter(rejectionReasons, reason);

    const recordExecutionBlockers = record.executionBlockers || [];
    for (const blocker of recordExecutionBlockers) incrementCounter(executionBlockers, blocker);
    incrementCounter(executionOutcomes, record.executionOutcome);
    for (const blocker of record.features?.marketRegime?.policy?.hardBlockers || []) {
      if (recordExecutionBlockers.includes(blocker)) incrementCounter(regimeHardBlockers, blocker);
    }
    for (const cap of record.features?.scoreCalibration?.caps || []) incrementCounter(scoreCaps, cap?.reason);
    incrementCounter(regimes, record.dominantRegime || record.features?.marketRegime?.dominantRegime || 'UNMAPPED');
  }

  const published = scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.publicationReported === true);
  const executable = scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.signalApproved === true);
  const rejected = scoped.filter(r => r.decisionStatus === 'REJECTED');
  const missed = scoped.filter(r => r.missedOpportunity === true || r.opportunityAudit?.missedOpportunity === true);
  const uniqueMissed = dedupeMissedOpportunities(missed);
  for (const group of uniqueMissed) {
    incrementCounter(missedReasons, getMissedReason(group.record));
    incrementCounter(missedRegimes, group.record.dominantRegime || group.record.features?.marketRegime?.dominantRegime || 'UNMAPPED');
  }
  const correctlyAvoided = scoped.filter(r => r.opportunityAudit?.correctlyAvoided === true);
  const audited = scoped.filter(r => Number.isFinite(Number(r.opportunityAudit?.mfeR)));
  const scores = scoped.map(r => Number(r.score || 0)).filter(Number.isFinite);
  const mfeRValues = audited.map(r => Number(r.opportunityAudit?.mfeR)).filter(Number.isFinite);
  const maeRValues = audited.map(r => Number(r.opportunityAudit?.maeR)).filter(Number.isFinite);
  const potentialMissedR = uniqueMissed.reduce((sum, group) => sum + Math.max(0, Number(group.maxMfeR || 0)), 0);

  return {
    hours,
    total: scoped.length,
    published: published.length,
    legacyUnverifiedPublished: scoped.filter(r => r.journalEvidence?.version !== 'journal-authority-v2' && ['PUBLISHED', 'EXECUTABLE'].includes(r.decisionStatus)).length,
    executable: executable.length,
    legacyUnverifiedExecutable: scoped.filter(r => r.journalEvidence?.version !== 'journal-authority-v2' && (r.isExecutable === true || r.decisionStatus === 'EXECUTABLE')).length,
    rejected: rejected.length,
    blocked: scoped.filter(isRecordBlocked).length,
    missedOpportunities: uniqueMissed.length,
    missedOpportunityRecords: missed.length,
    duplicateMissedRecords: Math.max(0, missed.length - uniqueMissed.length),
    correctlyAvoided: correctlyAvoided.length,
    auditedOpportunities: audited.length,
    potentialMissedR: Number(potentialMissedR.toFixed(2)),
    avgMfeR: mfeRValues.length ? Number((mfeRValues.reduce((sum, value) => sum + value, 0) / mfeRValues.length).toFixed(2)) : null,
    avgMaeR: maeRValues.length ? Number((maeRValues.reduce((sum, value) => sum + value, 0) / maeRValues.length).toFixed(2)) : null,
    neutral: scoped.filter(r => r.signalStage === 'NEUTRAL').length,
    guardBlocked: scoped.filter(r => r.signalStage === 'GUARD_BLOCKED' || r.blockedByGuard === true).length,
    avgScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0,
    scorePercentiles: {
      p50: percentile(scores, 0.5),
      p75: percentile(scores, 0.75),
      p90: percentile(scores, 0.9),
      p95: percentile(scores, 0.95),
      max: scores.length ? Math.max(...scores) : 0
    },
    topRejectionReasons: topEntries(rejectionReasons),
    topExecutionBlockers: topEntries(executionBlockers),
    topExecutionOutcomes: topEntries(executionOutcomes),
    topMissedReasons: topEntries(missedReasons),
    topMissedRegimes: topEntries(missedRegimes, 5),
    topRegimeHardBlockers: topEntries(regimeHardBlockers),
    topScoreCaps: topEntries(scoreCaps),
    regimes: topEntries(regimes, 6),
    regimeMetrics: buildRegimeMetrics(scoped),
    journalEvents: {
      candidateIdentified: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.candidateIdentified === true).length,
      scoutTechnicallyReady: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.scoutTechnicallyReady === true).length,
      scoutCentralAuthorized: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.scoutCentralAuthority === 'AUTHORIZED').length,
      scoutExecutionReported: scoped.filter(r => journalScoutAuthorization(r) === 'EXECUTION_REPORTED').length,
      technicalSignalApproved: executable.length,
      publicationReported: published.length,
      simulatedOrderReported: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.simulatedOrderReported === true).length,
      observationOutcomeReported: scoped.filter(r => r.observationOutcome != null).length,
      financialOutcomeReported: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.outcomeReported === true).length,
      legacyUnverified: scoped.filter(r => r.journalEvidence?.version !== 'journal-authority-v2').length
    },
    opportunityFlow: {
      detected: scoped.filter(r => normalizeDirection(r.direction) !== 'NO_TRADE' && Number(r.score || 0) >= 50).length,
      monitored: published.length,
      scoutCandidates: scoped.filter(r => r.scoutCandidateReady === true || r.opportunityStage === 'SCOUT_CANDIDATE').length,
      scouts: scoped.filter(r => journalScoutAuthorization(r) === 'EXECUTION_REPORTED').length,
      scoutTechnicallyReady: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.scoutTechnicallyReady === true).length,
      scoutCentralAuthorized: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.scoutCentralAuthority === 'AUTHORIZED').length,
      scoutAuthorizationUnknown: scoped.filter(r => journalScoutAuthorization(r) === 'UNKNOWN' && (r.scoutReady === true || r.journalEvidence?.scoutTechnicallyReady === true || r.executionMode === 'SCOUT' || r.opportunityStage === 'SCOUT_READY')).length,
      full: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.effectiveExecutionAuthorization === 'EXECUTION_REPORTED' && r.executionReadiness?.mode === 'FULL').length,
      fullTechnicallyApproved: scoped.filter(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.signalApproved === true && r.executionReadiness?.mode === 'FULL').length,
      executed: scoped.filter(r => r.executionOutcome === 'EXECUTED').length,
      blocked: scoped.filter(isRecordBlocked).length,
      missed: uniqueMissed.length,
      missedRecords: missed.length,
      correctlyAvoided: correctlyAvoided.length
    },
  };
}

function summarizeOperationalState(recent3h, fullSample) {
  if (recent3h.total === 0) {
    return {
      status: 'NO_SCAN_DATA',
      severity: 'warning',
      title: 'Sem leitura recente do scanner',
      message: 'O journal ainda nao registrou analises recentes suficientes para explicar a ausencia de trades.'
    };
  }
  if (recent3h.executable > 0) {
    const executionOutcome = recent3h.topExecutionOutcomes[0]?.code;
    const executionOutcomeLabel = recent3h.topExecutionOutcomes[0]?.reason;
    if (executionOutcome) {
      return {
        status: executionOutcome,
        severity: executionOutcome === 'EXECUTED' ? 'success' : 'warning',
        title: 'Sinais executaveis detectados',
        message: `${recent3h.executable} sinal(is) ficaram executaveis na janela recente. Motivo dominante: ${executionOutcomeLabel || translateDecisionReason(executionOutcome)}.`
      };
    }
    return {
      status: 'EXECUTABLE_FOUND',
      severity: 'success',
      title: 'Sinais executaveis detectados',
      message: `${recent3h.executable} sinal(is) ficaram executaveis na janela recente. Se nao houve ordem, verificar bot ativo, limite de posicoes, exchange ou executor.`
    };
  }
  if (recent3h.missedOpportunities > 0) {
    const missedReason = String(recent3h.topMissedReasons[0]?.reason || 'motivo ainda nao mapeado').replace(/\.+$/, '');
    const recordsText = recent3h.missedOpportunityRecords > recent3h.missedOpportunities
      ? ` (${recent3h.missedOpportunityRecords} registros no total)`
      : '';
    return {
      status: 'MISSED_OPPORTUNITIES_DETECTED',
      severity: 'warning',
      title: 'Oportunidades perdidas detectadas',
      message: `${recent3h.missedOpportunities} oportunidade(s) unica(s) nao executadas andaram a favor depois${recordsText}. Potencial medido: ${recent3h.potentialMissedR}R. Motivo dominante: ${missedReason}.`
    };
  }
  if (recent3h.published > 0) {
    return {
      status: 'SETUPS_ONLY',
      severity: 'info',
      title: 'Setups publicados, mas sem execucao',
      message: `${recent3h.published} setup(s) chegaram ao painel, mas nenhum passou todos os criterios de execucao do Nexus.`
    };
  }

  const mainBlock = recent3h.topExecutionBlockers[0]?.reason
    || recent3h.topRejectionReasons[0]?.reason
    || fullSample.topExecutionBlockers[0]?.reason
    || 'CONFLUENCIA_INSUFICIENTE';

  return {
    status: 'NO_EXECUTABLE_SIGNAL',
    severity: 'warning',
    title: 'Nenhum sinal executavel na janela recente',
    message: `Principal motivo: ${mainBlock}. O Nexus esta filtrando setups antes da execucao.`
  };
}

function summarizeJournalRecord(record) {
  if (!record) return null;
  return {
    timestamp: record.timestamp,
    source: record.source,
    symbol: record.symbol,
    direction: record.direction,
    signalStage: record.signalStage,
    decisionStatus: record.decisionStatus,
    isExecutable: record.isExecutable === true,
    score: record.score,
    genericScore: record.genericScore ?? record.score,
    routeScore: record.routeScore ?? null,
    routeKey: record.routeKey || null,
    routeLabel: record.routeLabel || null,
    dominantRegime: record.dominantRegime || record.features?.marketRegime?.dominantRegime || null,
    regimeAction: record.regimeAction || record.features?.marketRegime?.action || null,
    regimeLabel: translateRegime(record.dominantRegime || record.features?.marketRegime?.dominantRegime || null),
    regimeExecutionScore: record.regimeExecutionScore ?? record.features?.marketRegime?.executionScore ?? null,
    riskReward: record.riskReward,
    rejectionReason: record.rejectionReason || record.features?.decision?.noTradeReason || null,
    rejectionReasonLabel: translateDecisionReason(record.rejectionReason || record.features?.decision?.noTradeReason || ''),
    executionOutcome: record.executionOutcome || null,
    executionReason: record.executionReason || null,
    executionReasonLabel: translateDecisionReason(record.executionReason || record.executionOutcome || ''),
    executionMode: record.executionMode || null,
    positionSizeMultiplier: record.positionSizeMultiplier ?? null,
    scoutReady: record.scoutReady === true,
    scoutCandidateReady: record.scoutCandidateReady === true,
    opportunityStage: record.opportunityStage || null,
    missedOpportunity: record.missedOpportunity === true || record.opportunityAudit?.missedOpportunity === true,
    missedReason: getMissedReason(record),
    missedReasonLabel: translateDecisionReason(getMissedReason(record)),
    opportunityAudit: record.opportunityAudit ? {
      firstSeenAt: record.opportunityAudit.firstSeenAt || record.timestamp || null,
      firstSeenPrice: record.opportunityAudit.firstSeenPrice ?? record.entry ?? null,
      mfeR: record.opportunityAudit.mfeR ?? null,
      maeR: record.opportunityAudit.maeR ?? null,
      mfePct: record.opportunityAudit.mfePct ?? null,
      maePct: record.opportunityAudit.maePct ?? null,
      correctlyAvoided: record.opportunityAudit.correctlyAvoided === true,
      convertedToExecution: record.opportunityAudit.convertedToExecution === true,
      lastAuditAt: record.opportunityAudit.lastAuditAt || null,
      lastOpportunityStage: record.opportunityAudit.lastOpportunityStage || null,
      lastBlockedBy: record.opportunityAudit.lastBlockedBy || null,
      lastRouteScore: record.opportunityAudit.lastRouteScore ?? null,
      lastGenericScore: record.opportunityAudit.lastGenericScore ?? null
    } : null,
    executionBlockers: record.executionBlockers || [],
    executionBlockersLabel: translateReasonList(record.executionBlockers || []),
    hardBlockers: record.features?.marketRegime?.policy?.hardBlockers || [],
    hardBlockersLabel: translateReasonList(record.features?.marketRegime?.policy?.hardBlockers || []),
    scoreCaps: (record.features?.scoreCalibration?.caps || []).map(cap => cap?.reason).filter(Boolean),
    entryTiming: record.features?.entryTiming ? {
      phase: record.features.entryTiming.phase || null,
      action: record.features.entryTiming.action || null,
      blocked: record.features.entryTiming.blocked === true,
      blockers: record.features.entryTiming.blockers || [],
      blockersLabel: translateReasonList(record.features.entryTiming.blockers || []),
      warnings: record.features.entryTiming.warnings || [],
      warningsLabel: translateReasonList(record.features.entryTiming.warnings || [])
    } : null
  };
}

export function getOperationDiagnostics({ hours = 3, sampleLimit = 5000 } = {}) {
  const now = Date.now();
  const records = readJournal().slice(-Math.max(100, Number(sampleLimit) || 5000));
  const recent = [...records].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
  const recentWindow = buildDiagnosticWindow(records, now, Number(hours) || 3);
  const fullSample = buildDiagnosticWindow(records, now, 24 * 365 * 20);
  const lastPublished = recent.find(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.publicationReported === true) || null;
  const lastExecutable = recent.find(r => r.journalEvidence?.version === 'journal-authority-v2' && r.journalEvidence.signalApproved === true) || null;

  return {
    generatedAt: now,
    sampleSize: records.length,
    windowHours: recentWindow.hours,
    verdict: summarizeOperationalState(recentWindow, fullSample),
    recentWindow,
    fullSample: {
      ...fullSample,
      hours: null,
      label: `ultimos ${records.length} registros`
    },
    lastPublished: summarizeJournalRecord(lastPublished),
    lastExecutable: summarizeJournalRecord(lastExecutable),
    notes: [
      'Publicado significa que o setup apareceu no radar/painel.',
      'Executavel registra prontidao tecnica central, nao permissao final do Risk Guard; ordem reportada nao comprova fill. Registros antigos sem evidencia nao sao contados como autorizados.',
      'Regime hard blocker mostra travas institucionais como range, squeeze watchlist ou reversao sem confirmacao.'
    ]
  };
}

export function getJournalPath() {
  ensureDataFile();
  return JOURNAL_PATH;
}

export function getJournalRecords() {
  return readJournal();
}

export function seedJournalMeasurementArchive() {
  const currentRecords = readJournal();
  const archivedIds = new Set(readJournalMeasurementArchive().map(record => record.id));
  let added = 0;
  for (const record of currentRecords) {
    if (!shouldArchiveMeasurementRecord(record) || archivedIds.has(record.id)) continue;
    appendJournalMeasurementSnapshot(record, 'CURRENT_JOURNAL_BACKFILL');
    added += 1;
  }
  return {
    added,
    currentMeasurementRecords: currentRecords.filter(shouldArchiveMeasurementRecord).length,
    archivedUniqueRecords: readJournalMeasurementArchive().length
  };
}

export function saveJournalRecords(records) {
  writeJournal(records);
}

export function mergeJournalRecordSnapshots(currentRecords = [], updatedRecords = [], baseRecordIds = []) {
  const baseIds = new Set(baseRecordIds);
  const updatesById = new Map(updatedRecords.filter(record => record?.id).map(record => [record.id, record]));
  const currentIds = new Set(currentRecords.filter(record => record?.id).map(record => record.id));
  const merged = currentRecords.map(record => {
    const update = updatesById.get(record.id);
    if (!update) return record;
    if (hasTerminalMeasurementOutcome(record) && (!hasTerminalMeasurementOutcome(update) ||
      Number(record.resolvedAt || 0) > Number(update.resolvedAt || 0))) {
      return { ...record,
        windowEvaluations: update.windowEvaluations ?? record.windowEvaluations,
        observationOutcome: update.observationOutcome ?? record.observationOutcome,
        observationResolvedAt: update.observationResolvedAt ?? record.observationResolvedAt,
        opportunityAudit: { ...update.opportunityAudit, ...record.opportunityAudit }
      };
    }
    return update;
  });

  for (const record of updatedRecords) {
    if (!record?.id || currentIds.has(record.id) || baseIds.has(record.id)) continue;
    merged.push(record);
  }

  return merged.slice(-1000);
}

export function mergeJournalRecords(updatedRecords, { baseRecordIds = [] } = {}) {
  const currentRecords = readJournal();
  const currentById = new Map(currentRecords.filter(record => record?.id).map(record => [record.id, record]));
  const merged = mergeJournalRecordSnapshots(currentRecords, updatedRecords, baseRecordIds);
  for (const record of merged) {
    const previous = currentById.get(record?.id);
    if (shouldArchiveMeasurementRecord(record) && hasTerminalMeasurementOutcome(record) && previous?.outcome !== record.outcome) {
      appendJournalMeasurementSnapshot(record, 'OUTCOME_RECORDED');
    }
    if (record.observationResolvedAt && previous?.observationResolvedAt !== record.observationResolvedAt) {
      appendJournalMeasurementSnapshot(record, 'OBSERVATION_RECORDED');
    }
  }
  writeJournal(merged);
  return merged;
}
