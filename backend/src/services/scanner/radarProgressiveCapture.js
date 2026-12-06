import { createHash } from 'node:crypto';
import { extractAtrEvidence } from './radarAtrEvidence.js';
import { hasLiveInputProvenance } from '../analysis/marketDataContract.js';
import { isOfficialAtrEvidence } from '../analysis/radarAtrOriginal.js';
import { assessDetectionQuote, detectionQuoteMaxAge } from './radarDetectionQuote.js';
import { isExperimentalAtr } from './radarExperimentalAtr.js';

const text = value => typeof value === 'string' && value.trim() && value.length <= 256 ? value.trim() : null;
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const direction = value => ['LONG', 'SHORT'].includes(value) ? value : null;
const hash = value => createHash('sha256').update(value).digest('hex');
const CAPTURE_FIELDS = new Set(['version', 'radarId', 'opportunityId', 'snapshotId', 'symbol', 'exchange', 'market',
  'timeframe', 'detectedAt', 'detectionPrice', 'officialDirection', 'observedDirection', 'planDirection', 'score',
  'setup', 'entry', 'stop', 'target1', 'target2', 'target3', 'invalidation', 'atr', 'atrProvenance', 'emittedAt',
  'emissionPrice', 'engineVersion', 'measurementEligibility']);
const V2_FIELDS = new Set([...CAPTURE_FIELDS, 'priceSource', 'priceAsOf', 'priceTimeframe', 'priceBindingStatus', 'directionAuthority',
  'atrCandidate', 'atrCandidateStatus', 'atrCandidateReason', 'atrCandidatePeriod', 'atrCandidateTimeframe',
  'atrCandidateClosedAt', 'atrCandidateAsOf', 'atrCandidateReceivedAt', 'atrCandidateAnalysisId', 'atrCandidateSource', 'atrCandidateProvider', 'atrCandidateVersion']);
const V3_FIELDS = new Set([...V2_FIELDS, 'atrPeriod', 'atrTimeframe', 'atrSymbol', 'atrExchange', 'atrMarket',
  'atrClosedAt', 'atrReceivedAt', 'atrAnalysisAt', 'atrSeriesHash', 'atrCalculationVersion', 'atrAnalysisId']);
const V4_FIELDS = new Set([...V3_FIELDS, 'quoteStatus', 'quotePrice', 'quoteSymbol', 'quoteExchange', 'quoteMarket',
  'quoteEventAt', 'quoteRequestedAt', 'quoteReceivedAt', 'quoteMaxAgeMs', 'quoteAgeMs', 'quoteSource']);
const V5_FIELDS = new Set([...V4_FIELDS, 'tradeStatus', 'tradePrice', 'tradeId', 'tradeEventAt', 'tradeReceivedAt',
  'tradeAgeMs', 'tradeConnectedAt', 'tradeGapCount', 'evaluationAtr', 'evaluationAtrTimeframe', 'evaluationAtrClosedAt',
  'evaluationAtrReceivedAt', 'evaluationAtrAsOf', 'evaluationAtrSeriesHash', 'evaluationAtrAlgorithm']);
const timeframeMs = { '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };

export function buildRadarOriginalCapture(entry, { chart, quality, officialAtr, sourceQuality, detectionQuote, detectionTrade, experimentalAtr, boundedPartialV1 = false } = {}) {
  const id = text(String(entry?._id || ''));
  const opportunityId = text(entry?.opportunityId);
  if (!id || !opportunityId) throw new Error('RADAR_CAPTURE_IDENTITY_REQUIRED');
  const time = entry.firstDetectedAt instanceof Date ? entry.firstDetectedAt.getTime() : Date.parse(entry.firstDetectedAt);
  if (!Number.isSafeInteger(time) || time <= 0) throw new Error('RADAR_CAPTURE_TIME_REQUIRED');
  const thesis = entry.initialThesis || {};
  const plan = entry.executionPlan || {};
  const levels = plan.levels || {};
  const priceBound = thesis.priceSource === 'CLOSED_ANALYSIS_CANDLE' && text(thesis.snapshotId) &&
    typeof thesis.price === 'number' && Number.isFinite(thesis.price) && thesis.price > 0 && thesis.opportunityId === opportunityId &&
    thesis.snapshotId === entry.lastSnapshotId && thesis.price === entry.firstDetectedPrice && thesis.timeframe === entry.timeframe &&
    Boolean(timeframeMs[thesis.priceTimeframe]) && thesis.priceTimeframe === (entry.progressivePriceTimeframe || entry.timeframe) && thesis.identity?.exchange === entry.exchange &&
    thesis.identity?.marketType === entry.marketType && thesis.identity?.symbol === entry.symbol &&
    Date.parse(thesis.detectedAt) === time && Number.isSafeInteger(thesis.priceAsOf) && thesis.priceAsOf > 0 && thesis.priceAsOf <= time;
  const candidate = extractAtrEvidence({ chart, quality, emissionAt: time,
    identity: { symbol: entry.symbol, exchange: entry.exchange, market: entry.marketType, timeframe: entry.timeframe },
    maxAgeMs: timeframeMs[entry.timeframe] ? timeframeMs[entry.timeframe] + 60000 : undefined });
  const hasCandidate = candidate.status === 'CANDIDATE_DECLARED_PROVENANCE';
  const v3 = officialAtr !== undefined || detectionQuote !== undefined || detectionTrade !== undefined;
  const sourceRow = sourceQuality?.timeframes?.[officialAtr?.timeframe];
  const validOfficialAtr = v3 && isOfficialAtrEvidence(officialAtr) && hasLiveInputProvenance(sourceQuality, time) &&
    sourceQuality.symbol === officialAtr.symbol && sourceQuality.exchange === officialAtr.exchange && sourceQuality.marketType === officialAtr.market &&
    sourceQuality.decisionAt === officialAtr.analysisAt && sourceRow?.lastClosedAt === officialAtr.lastClosedAt && sourceRow?.receivedAt === officialAtr.receivedAt &&
    typeof officialAtr.value === 'number' && Number.isFinite(officialAtr.value) && officialAtr.value > 0 &&
    officialAtr.period === 14 && timeframeMs[officialAtr.timeframe] && officialAtr.symbol === entry.symbol &&
    officialAtr.exchange === entry.exchange && officialAtr.market === entry.marketType &&
    Number.isSafeInteger(officialAtr.lastClosedAt) && Number.isSafeInteger(officialAtr.receivedAt) && Number.isSafeInteger(officialAtr.analysisAt) &&
    officialAtr.lastClosedAt <= officialAtr.receivedAt && officialAtr.receivedAt <= officialAtr.analysisAt && officialAtr.analysisAt <= time &&
    /^[a-f0-9]{64}$/.test(officialAtr.seriesHash || '') && /^sha256:[a-f0-9]{64}$/.test(officialAtr.calculationVersion || '') &&
    /^[a-f0-9]{64}$/.test(officialAtr.analysisId || '');
  const snapshot = {
    version: detectionTrade !== undefined ? (boundedPartialV1 === true ? 'radar-original-detection-v6' : 'radar-original-detection-v5') : detectionQuote !== undefined ? 'radar-original-detection-v4' : v3 ? 'radar-original-detection-v3' : 'radar-original-detection-v2', radarId: id, opportunityId,
    snapshotId: text(entry.lastSnapshotId), symbol: text(entry.symbol), exchange: text(entry.exchange),
    market: text(entry.marketType), timeframe: text(entry.timeframe), detectedAt: time,
    detectionPrice: number(entry.firstDetectedPrice), officialDirection: direction(entry.signal),
    observedDirection: direction(thesis.direction), planDirection: direction(plan.direction),
    score: number(entry.firstDetectedScore), setup: text(entry.firstDetectedSetupType),
    entry: number(levels.entry), stop: number(levels.stopLoss), target1: number(levels.takeProfit1),
    target2: number(levels.takeProfit2), target3: number(levels.takeProfit3),
    invalidation: number(levels.invalidation), atr: validOfficialAtr ? officialAtr.value : null,
    atrProvenance: validOfficialAtr ? 'OFFICIAL_EXEC_ATR14' : 'NOT_VERIFIED',
    emittedAt: null, emissionPrice: null, engineVersion: null,
    measurementEligibility: 'INSUFFICIENT_PROVENANCE',
    priceSource: text(thesis.priceSource), priceAsOf: Number.isSafeInteger(thesis.priceAsOf) ? thesis.priceAsOf : null,
    priceTimeframe: text(thesis.priceTimeframe), priceBindingStatus: priceBound ? 'DECLARED_MATCH' : 'UNVERIFIED',
    directionAuthority: text(thesis.directionAuthority),
    atrCandidate: hasCandidate ? candidate.atr : null, atrCandidateStatus: candidate.status,
    atrCandidateReason: text(candidate.reason), atrCandidatePeriod: hasCandidate ? candidate.period : null,
    atrCandidateTimeframe: hasCandidate ? candidate.timeframe : null, atrCandidateClosedAt: hasCandidate ? candidate.lastClosedAt : null,
    atrCandidateAsOf: hasCandidate ? chart.asOf : null, atrCandidateReceivedAt: hasCandidate ? quality.receivedAt : null,
    atrCandidateAnalysisId: hasCandidate ? text(candidate.snapshotId) : null, atrCandidateSource: hasCandidate ? text(candidate.source) : null,
    atrCandidateProvider: hasCandidate ? text(candidate.provider) : null, atrCandidateVersion: hasCandidate ? text(candidate.indicatorEngineVersion) : null
  };
  if (v3) Object.assign(snapshot, {
    atrPeriod: validOfficialAtr ? 14 : null, atrTimeframe: validOfficialAtr ? officialAtr.timeframe : null,
    atrSymbol: validOfficialAtr ? officialAtr.symbol : null, atrExchange: validOfficialAtr ? officialAtr.exchange : null,
    atrMarket: validOfficialAtr ? officialAtr.market : null, atrClosedAt: validOfficialAtr ? officialAtr.lastClosedAt : null,
    atrReceivedAt: validOfficialAtr ? officialAtr.receivedAt : null, atrAnalysisAt: validOfficialAtr ? officialAtr.analysisAt : null,
    atrSeriesHash: validOfficialAtr ? officialAtr.seriesHash : null, atrCalculationVersion: validOfficialAtr ? officialAtr.calculationVersion : null,
    atrAnalysisId: validOfficialAtr ? officialAtr.analysisId : null
  });
  if (detectionQuote !== undefined || detectionTrade !== undefined) {
    const quote = detectionQuote && { symbol: text(detectionQuote.symbol), exchange: text(detectionQuote.exchange), market: text(detectionQuote.market),
      price: number(detectionQuote.price), eventAt: number(detectionQuote.eventAt), requestedAt: number(detectionQuote.requestedAt), receivedAt: number(detectionQuote.receivedAt) };
    const maxAge = detectionQuoteMaxAge();
    const assessment = assessDetectionQuote(quote, { symbol: snapshot.symbol, exchange: snapshot.exchange, market: snapshot.market }, time, maxAge);
    Object.assign(snapshot, { quoteStatus: assessment.status, quotePrice: quote?.price ?? null, quoteSymbol: quote?.symbol ?? null,
      quoteExchange: quote?.exchange ?? null, quoteMarket: quote?.market ?? null, quoteEventAt: quote?.eventAt ?? null,
      quoteRequestedAt: quote?.requestedAt ?? null, quoteReceivedAt: quote?.receivedAt ?? null, quoteMaxAgeMs: maxAge,
      quoteAgeMs: assessment.ageMs ?? null, quoteSource: quote ? 'BINANCE_TICKER_24H_LAST' : null });
  }
  if (detectionTrade !== undefined) {
    const trade = detectionTrade;
    const valid = trade && trade.exchange === snapshot.exchange && trade.market === snapshot.market && trade.symbol === snapshot.symbol &&
      Number.isSafeInteger(trade.id) && trade.id >= 0 && Number.isFinite(trade.price) && trade.price > 0 &&
      Number.isSafeInteger(trade.eventAt) && trade.eventAt > 0 && Number.isSafeInteger(trade.receivedAt) &&
      Number.isSafeInteger(trade.connectedAt) && trade.connectedAt <= trade.receivedAt && trade.eventAt <= trade.receivedAt &&
      trade.receivedAt <= time && Number.isSafeInteger(trade.gapCount) && trade.gapCount >= 0;
    Object.assign(snapshot, { tradeStatus: !valid ? 'UNAVAILABLE' : time - trade.eventAt <= 15000 ? 'AVAILABLE' : 'STALE',
      tradePrice: valid ? trade.price : null, tradeId: valid ? trade.id : null, tradeEventAt: valid ? trade.eventAt : null,
      tradeReceivedAt: valid ? trade.receivedAt : null, tradeAgeMs: valid ? time - trade.eventAt : null,
      tradeConnectedAt: valid ? trade.connectedAt : null, tradeGapCount: valid ? trade.gapCount : null });
    const atrValid = isExperimentalAtr(experimentalAtr) && experimentalAtr.symbol === snapshot.symbol && experimentalAtr.exchange === snapshot.exchange &&
      experimentalAtr.market === snapshot.market && experimentalAtr.timeframe === snapshot.timeframe && experimentalAtr.asOf <= time;
    Object.assign(snapshot, { evaluationAtr: atrValid ? experimentalAtr.value : null, evaluationAtrTimeframe: atrValid ? experimentalAtr.timeframe : null,
      evaluationAtrClosedAt: atrValid ? experimentalAtr.lastClosedAt : null, evaluationAtrReceivedAt: atrValid ? experimentalAtr.receivedAt : null,
      evaluationAtrAsOf: atrValid ? experimentalAtr.asOf : null, evaluationAtrSeriesHash: atrValid ? experimentalAtr.seriesHash : null,
      evaluationAtrAlgorithm: atrValid ? experimentalAtr.algorithm : null });
  }
  return snapshot;
}

export function validateRadarOriginalCapture(snapshot) {
  const fields = snapshot?.version === 'radar-original-detection-v1' ? CAPTURE_FIELDS
    : snapshot?.version === 'radar-original-detection-v2' ? V2_FIELDS
      : snapshot?.version === 'radar-original-detection-v3' ? V3_FIELDS
        : snapshot?.version === 'radar-original-detection-v4' ? V4_FIELDS
          : ['radar-original-detection-v5', 'radar-original-detection-v6'].includes(snapshot?.version) ? V5_FIELDS : null;
  if (!fields || !text(snapshot.radarId) || !text(snapshot.opportunityId) ||
      snapshot.measurementEligibility !== 'INSUFFICIENT_PROVENANCE' || snapshot.emittedAt !== null ||
      snapshot.emissionPrice !== null || snapshot.engineVersion !== null ||
      Object.keys(snapshot).length !== fields.size || Object.keys(snapshot).some(key => !fields.has(key)) ||
      Object.values(snapshot).some(value => value !== null && (!['string', 'number'].includes(typeof value) ||
        (typeof value === 'number' && !Number.isFinite(value)) || (typeof value === 'string' && value.length > 256))) ||
      !Number.isSafeInteger(snapshot.detectedAt) || snapshot.detectedAt <= 0) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  if (!['radar-original-detection-v3', 'radar-original-detection-v4', 'radar-original-detection-v5', 'radar-original-detection-v6'].includes(snapshot.version) && (snapshot.atr !== null || snapshot.atrProvenance !== 'NOT_VERIFIED')) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  if (['radar-original-detection-v3', 'radar-original-detection-v4', 'radar-original-detection-v5', 'radar-original-detection-v6'].includes(snapshot.version)) {
    const extra = ['atrPeriod', 'atrTimeframe', 'atrSymbol', 'atrExchange', 'atrMarket', 'atrClosedAt', 'atrReceivedAt', 'atrAnalysisAt', 'atrSeriesHash', 'atrCalculationVersion', 'atrAnalysisId'];
    if (snapshot.atr === null) {
      if (snapshot.atrProvenance !== 'NOT_VERIFIED' || extra.some(key => snapshot[key] !== null)) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
    } else if (!(snapshot.atr > 0) || snapshot.atrProvenance !== 'OFFICIAL_EXEC_ATR14' || snapshot.atrPeriod !== 14 ||
      !timeframeMs[snapshot.atrTimeframe] || snapshot.atrSymbol !== snapshot.symbol || snapshot.atrExchange !== snapshot.exchange ||
      snapshot.atrMarket !== snapshot.market || !Number.isSafeInteger(snapshot.atrClosedAt) || snapshot.atrClosedAt <= 0 ||
      !Number.isSafeInteger(snapshot.atrReceivedAt) || !Number.isSafeInteger(snapshot.atrAnalysisAt) ||
      snapshot.atrClosedAt > snapshot.atrReceivedAt || snapshot.atrReceivedAt > snapshot.atrAnalysisAt || snapshot.atrAnalysisAt > snapshot.detectedAt ||
      !/^[a-f0-9]{64}$/.test(snapshot.atrSeriesHash || '') || !/^sha256:[a-f0-9]{64}$/.test(snapshot.atrCalculationVersion || '') ||
      !/^[a-f0-9]{64}$/.test(snapshot.atrAnalysisId || '')) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  }
  if (['radar-original-detection-v4', 'radar-original-detection-v5', 'radar-original-detection-v6'].includes(snapshot.version)) {
    const quote = snapshot.quoteSource === null ? null : { symbol: snapshot.quoteSymbol, exchange: snapshot.quoteExchange, market: snapshot.quoteMarket,
      price: snapshot.quotePrice, eventAt: snapshot.quoteEventAt, requestedAt: snapshot.quoteRequestedAt, receivedAt: snapshot.quoteReceivedAt };
    const result = assessDetectionQuote(quote, { symbol: snapshot.symbol, exchange: snapshot.exchange, market: snapshot.market }, snapshot.detectedAt, snapshot.quoteMaxAgeMs);
    if (![null, 'BINANCE_TICKER_24H_LAST'].includes(snapshot.quoteSource) || result.status !== snapshot.quoteStatus ||
        (result.ageMs ?? null) !== snapshot.quoteAgeMs || (quote === null && [snapshot.quotePrice, snapshot.quoteSymbol, snapshot.quoteExchange,
          snapshot.quoteMarket, snapshot.quoteEventAt, snapshot.quoteRequestedAt, snapshot.quoteReceivedAt].some(value => value !== null))) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  }
  if (['radar-original-detection-v5', 'radar-original-detection-v6'].includes(snapshot.version)) {
    const fields = ['tradePrice', 'tradeId', 'tradeEventAt', 'tradeReceivedAt', 'tradeAgeMs', 'tradeConnectedAt', 'tradeGapCount'];
    if (snapshot.tradeStatus === 'UNAVAILABLE') {
      if (fields.some(key => snapshot[key] !== null)) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
    } else if (!['AVAILABLE', 'STALE'].includes(snapshot.tradeStatus) || !(snapshot.tradePrice > 0) || !Number.isSafeInteger(snapshot.tradeId) || snapshot.tradeId < 0 ||
        !Number.isSafeInteger(snapshot.tradeEventAt) || snapshot.tradeEventAt <= 0 || !Number.isSafeInteger(snapshot.tradeReceivedAt) ||
        !Number.isSafeInteger(snapshot.tradeConnectedAt) || snapshot.tradeConnectedAt > snapshot.tradeReceivedAt || snapshot.tradeEventAt > snapshot.tradeReceivedAt ||
        snapshot.tradeReceivedAt > snapshot.detectedAt || snapshot.tradeAgeMs !== snapshot.detectedAt - snapshot.tradeEventAt ||
        (snapshot.tradeStatus === 'AVAILABLE') !== (snapshot.tradeAgeMs <= 15000) || !Number.isSafeInteger(snapshot.tradeGapCount) || snapshot.tradeGapCount < 0) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
    const atrFields = ['evaluationAtrTimeframe', 'evaluationAtrClosedAt', 'evaluationAtrReceivedAt', 'evaluationAtrAsOf', 'evaluationAtrSeriesHash', 'evaluationAtrAlgorithm'];
    if (snapshot.evaluationAtr === null) {
      if (atrFields.some(key => snapshot[key] !== null)) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
    } else if (!(snapshot.evaluationAtr > 0) || snapshot.evaluationAtrTimeframe !== snapshot.timeframe ||
      !Number.isSafeInteger(snapshot.evaluationAtrClosedAt) || !Number.isSafeInteger(snapshot.evaluationAtrReceivedAt) ||
      !Number.isSafeInteger(snapshot.evaluationAtrAsOf) || snapshot.evaluationAtrClosedAt > snapshot.evaluationAtrReceivedAt ||
      snapshot.evaluationAtrReceivedAt > snapshot.evaluationAtrAsOf || snapshot.evaluationAtrAsOf > snapshot.detectedAt ||
      !/^[a-f0-9]{64}$/.test(snapshot.evaluationAtrSeriesHash || '') || !/^sha256:[a-f0-9]{64}$/.test(snapshot.evaluationAtrAlgorithm || '')) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  }
  if (snapshot.version !== 'radar-original-detection-v1' && snapshot.atrCandidate !== null &&
      (!(snapshot.atrCandidate > 0) || snapshot.atrCandidateStatus !== 'CANDIDATE_DECLARED_PROVENANCE' ||
       snapshot.atrCandidatePeriod !== 14 || snapshot.atrCandidateTimeframe !== snapshot.timeframe ||
       !Number.isSafeInteger(snapshot.atrCandidateClosedAt) || snapshot.atrCandidateClosedAt > snapshot.detectedAt ||
       !Number.isSafeInteger(snapshot.atrCandidateAsOf) || snapshot.atrCandidateAsOf < snapshot.atrCandidateClosedAt || snapshot.atrCandidateAsOf > snapshot.detectedAt ||
       !Number.isSafeInteger(snapshot.atrCandidateReceivedAt) || snapshot.atrCandidateReceivedAt < snapshot.atrCandidateClosedAt || snapshot.atrCandidateReceivedAt > snapshot.detectedAt ||
       !text(snapshot.atrCandidateAnalysisId) || !text(snapshot.atrCandidateSource) || !text(snapshot.atrCandidateProvider) || !text(snapshot.atrCandidateVersion))) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  if (snapshot.version !== 'radar-original-detection-v1' &&
      (!['DECLARED_MATCH', 'UNVERIFIED'].includes(snapshot.priceBindingStatus) ||
       (snapshot.atrCandidate === null && (snapshot.atrCandidateStatus !== 'UNAVAILABLE' ||
        [snapshot.atrCandidatePeriod, snapshot.atrCandidateTimeframe, snapshot.atrCandidateClosedAt, snapshot.atrCandidateAsOf, snapshot.atrCandidateReceivedAt,
          snapshot.atrCandidateAnalysisId, snapshot.atrCandidateSource, snapshot.atrCandidateProvider, snapshot.atrCandidateVersion].some(value => value !== null))))) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  return snapshot;
}

export async function captureRadarOriginal({ entry, snapshot: original, connection, enabled = false } = {}) {
  if (enabled !== true) return { status: 'DISABLED' };
  if (connection?.readyState !== 1 || !connection.db) throw new Error('RADAR_CAPTURE_DATABASE_UNAVAILABLE');
  const snapshot = validateRadarOriginalCapture(original || buildRadarOriginalCapture(entry));
  const payload = JSON.stringify(snapshot);
  if (payload.length > 8192) throw new Error('RADAR_CAPTURE_INVALID_SNAPSHOT');
  const _id = hash(JSON.stringify([snapshot.version, snapshot.radarId]));
  const collection = connection.db.collection('radar_progressive_originals_v1');
  const record = { _id, payload, payloadHash: hash(payload), version: snapshot.version };
  try {
    await collection.insertOne(record, { writeConcern: { w: 'majority', j: true, wtimeoutMS: 10000 } });
    return { status: 'CAPTURED' };
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await collection.findOne({ _id });
    if (!existing || existing.payload !== payload || existing.payloadHash !== hash(existing.payload)) {
      throw new Error('RADAR_CAPTURE_IMMUTABLE_CONFLICT');
    }
    return { status: 'ALREADY_CAPTURED' };
  }
}
