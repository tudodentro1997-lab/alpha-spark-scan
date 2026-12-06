import { Radar } from '../../models/Radar.js';
import mongoose from 'mongoose';
import { Trade } from '../../models/Trade.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';
import { authorizeTriggeredExecution } from '../analysis/executionDecision.js';
import { exchange } from '../exchange.js';
import { isObservationOnly } from '../exchange/observationExecutionLock.js';
import { binanceExecutor } from '../binanceExecutor.js';
import { Settings } from '../../models/Settings.js';
import { riskGuard } from '../riskGuard.js';
import { buildHybridTriggerDecision, detectRegimeMicroTrigger } from './hybridTrigger.js';
import { buildExecutionWatcherDecision } from './executionWatcher.js';
import { translateDecisionReason } from './reasonTranslator.js';
import { applyRegimeExecutionPlanToSignal } from './regimeExecutionPlanBuilder.js';
import { promoteReversalFormationForRadar } from './radarPromotions.js';
import {
  hasActionableRadarThesis,
  isStaleUnqualifiedRadarEntry,
  selectWatcherQueue
} from './radarQueuePolicy.js';
import {
  buildOpportunityQualityFields,
  evaluateQualityExecutionGate,
  rankOpportunityQuality
} from './opportunityQualityRanker.js';
import { auditOpportunityProgress, recordSignal } from '../signalJournal.js';
import { buildAutoSignalExecutionContract } from '../autoSignalFeedService.js';
import { recordNexusRadarDetection } from '../nexusRadarHistoryService.js';
import { buildOpportunityId, buildRadarIdentity, buildRadarSnapshotId, buildInitialRadarThesis, normalizeRadarExchange, recoverDuplicateRadarCreate, hasConflictingRadarDirection } from './radarIdentity.js';
import { attachRadarObservation, buildOfficialRadarDecision } from './radarDecisionBoundary.js';
import { createRadarObservationChartForAnalysis, normalizeRadarDetailList } from '../analysis/radarObservationChart.js';
import { collectCryptoDeepData } from './scannerDeepDataCollector.js';
import { refreshRadarShadowSnapshot } from './radarShadowSnapshot.js';
import { persistRadarMovement, persistFreshRadarMovement } from './radarMovementObservation.js';
import { persistRadarStageObservation } from './radarStageObservation.js';
import { observeRadarTrigger } from './radarTriggerObservation.js';
import { createRadarObservationQueue } from './radarObservationQueue.js';
import { buildRadarOriginalCapture, captureRadarOriginal } from './radarProgressiveCapture.js';
import { radarShadowTradeStream } from './radarShadowTradeStream.js';
import { captureExperimentalAtr } from './radarExperimentalAtr.js';
import {
  applyFrozen15mThesisToAnalysis,
  applyFrozen15mThesisToExecutionPlan,
  buildFrozen15mExecutionSignal,
  buildFrozen15mThesis,
  getLatestClosedCandleCloseTime,
  getFrozen15mThesis,
  hasFrozen15mThesis
} from './frozen15mThesis.js';
import {
  FUTURES_ANALYSIS_TIMEFRAME,
  FUTURES_TRIGGER_TIMEFRAME,
  isFutures15m5mShadowOnlyEnabled,
  isFuturesMarket
} from './futuresExecutionPolicy.js';
import {
  buildPullbackReentryShadowSnapshot,
  recordPullbackReentryShadowSnapshot
} from './pullbackReentryShadow.js';

const DEFAULT_MAX_RADAR_SLOTS = 25;
const DEFAULT_MAX_TRIGGER_ASSETS = 10;
const DEFAULT_ALPHA_ENTRY_SCORE = 85;
const DEFAULT_RADAR_MIN_SCORE = 50;
const DEFAULT_SCOUT_CANDIDATE_MIN_SCORE = 50;
const DEFAULT_SCOUT_MIN_SCORE = 62;
const DEFAULT_MICRO_SCOUT_MIN_SCORE = 55;
const DEFAULT_SCOUT_SIZE_MULTIPLIER = 0.3;
const DEFAULT_MICRO_SCOUT_SIZE_MULTIPLIER = 0.15;
const DEFAULT_RADAR_TTL_MS = 4 * 60 * 60 * 1000;
const WATCHER_PHASE = 'watcher';
const TRIGGER_PHASE = 'trigger';
const DEFAULT_SCORE_DROP_GRACE_CHECKS = 5;
const DEFAULT_SCORE_DROP_GRACE_MS = 90 * 60 * 1000;
const RADAR_EXCHANGE_BACKOFF_MS = 20 * 1000;
const PULLBACK_REENTRY_SHADOW_ENABLED = String(process.env.NEXUS_PULLBACK_REENTRY_SHADOW_ENABLED || 'true').toLowerCase() !== 'false';
const PROTECTED_RADAR_STATES = new Set([
  'WAIT_BREAK',
  'WAIT_PATTERN_CONFIRMATION',
  'WAIT_RETEST',
  'WAIT_ACCEPTANCE',
  'WAIT_VOLUME',
  'SCOUT_CANDIDATE',
  'SCOUT_READY',
  'READY_TO_EXECUTE'
]);

const radarPhaseLocks = new Map();
const radarExchangeBackoffUntil = new Map();
const radarObservationQueue = createRadarObservationQueue({ onError: () => logger.warn('[RADAR] Fila de observacao indisponivel ou ocupada.') });

function persistProgressiveOriginal(entry) {
  if (process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED !== 'true' || !entry?.progressiveOriginalCapture || entry.progressiveCapturePersisted) return;
  void captureRadarOriginal({ snapshot: entry.progressiveOriginalCapture, connection: Radar.db, enabled: true })
    .then(() => Radar.updateOne({ _id: entry._id, 'progressiveOriginalCapture.radarId': String(entry._id) },
      { $set: { progressiveCapturePersisted: true } }))
    .catch(() => logger.warn('[RADAR] Captura progressiva pendente; sinal original nao foi alterado.'));
}

function recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed, analysis, executionPlan }) {
  if (phase !== TRIGGER_PHASE) return;
  const requestedAt = scannerDataQuality?.timings?.['5m']?.requestedAt;
  radarObservationQueue.schedule(`trigger:${entry._id}`, requestedAt, () => observeRadarTrigger({ entry, symbol, marketType,
    phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed, analysis, executionPlan, model: Radar }));
}

function recordRadarMovementObservation({ entry, symbol, marketType, klines15m, scannerDataQuality }) {
  const requestedAt = scannerDataQuality?.timings?.['15m']?.requestedAt;
  radarObservationQueue.schedule(`movement:${entry._id}`, requestedAt, () => {
    const options = { entry, candles: klines15m, symbol, marketType, model: Radar, requestStartedAt: requestedAt };
    return process.env.ANDROS_RADAR_MOVEMENT_INCREMENTAL_ENABLED === 'true'
      ? persistFreshRadarMovement(options) : persistRadarMovement(options);
  });
}

function recordRadarStageObservation(entry, analysis) {
  if (process.env.ANDROS_MOVEMENT_STAGE_OBSERVER_ENABLED !== 'true') return;
  const requestedAt = analysis?.inputDataQuality?.analysisStartedAt;
  radarObservationQueue.schedule(`stage:${entry._id}`, requestedAt, () =>
    persistRadarStageObservation({ entry, analysis, model: Radar }));
}

function normalizeMarketType(value = 'futures') {
  return String(value || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
}

function normalizeMarketFilter(value) {
  if (!value) return null;
  const normalized = String(value).toLowerCase();
  if (normalized === 'spot') return 'spot';
  if (normalized === 'futures' || normalized === 'future') return 'futures';
  return null;
}

function marketLabel(marketType = 'futures') {
  return normalizeMarketType(marketType) === 'spot' ? 'Spot' : 'Futures';
}

function getRadarBackoffKey(phase, marketType) {
  return `${phase}:${normalizeMarketType(marketType)}`;
}

function isTemporaryExchangeBackoffError(err) {
  const message = String(err?.message || '');
  return /CIRCUIT_BREAKER_OPEN|rate limit|too many requests|timeout|fetch failed|ECONNRESET|ETIMEDOUT/i.test(message);
}

function getRadarBackoffRemainingMs(phase, marketType) {
  const until = radarExchangeBackoffUntil.get(getRadarBackoffKey(phase, marketType)) || 0;
  return Math.max(0, until - Date.now());
}

function pauseRadarExchange(phase, marketType, err) {
  const key = getRadarBackoffKey(phase, marketType);
  const until = Date.now() + RADAR_EXCHANGE_BACKOFF_MS;
  radarExchangeBackoffUntil.set(key, until);
  logger.warn(`[RADAR] Pausando ${phase} ${marketLabel(marketType)} por ${Math.round(RADAR_EXCHANGE_BACKOFF_MS / 1000)}s: ${err.message}`);
}

function buildRadarHandoffResult(tracked, status, reason, details = {}) {
  return {
    tracked: tracked === true,
    status,
    reason,
    trackedAt: tracked ? new Date().toISOString() : null,
    ...details
  };
}

function auditPullbackReentryShadow({ analysis, previousPlan, currentPlan, opportunityId, symbol, marketType }) {
  if (!PULLBACK_REENTRY_SHADOW_ENABLED) return false;
  const snapshot = buildPullbackReentryShadowSnapshot({
    analysis,
    previousPlan,
    currentPlan,
    opportunityId,
    symbol,
    marketType
  });
  return recordPullbackReentryShadowSnapshot(snapshot);
}

/**
 * RadarService: monitora ativos quentes que ainda nao atingiram score de execucao.
 * Varre em ciclos rapidos para nao perder o timing do rompimento.
 */
export class RadarService {
  /**
   * Adiciona ou atualiza um ativo no Radar.
   */
  async addToRadar(analysis, { progressiveQuote, progressiveCandles } = {}) {
    const promotedCandidate = promoteEarlyMoveForRadar(promoteReversalFormationForRadar(analysis));
    const radarAnalysis = attachRadarObservation(analysis, promotedCandidate);
    const symbol = radarAnalysis.symbol || radarAnalysis.asset?.symbol;
    const base = radarAnalysis.asset?.base || symbol?.split('/')[0];
    const officialDecision = buildOfficialRadarDecision(analysis);
    const signal = officialDecision.direction;
    const trackingDirection = signal !== 'NO_TRADE'
      ? signal
      : normalizeRadarSignal(radarAnalysis.radarObservation?.direction);
    const score100 = officialDecision.score100;
    const scoreObj = radarAnalysis.scoreObj || {};
    const aiResult = radarAnalysis.aiResult || {};
    const volume24h = getRadarVolume24h(radarAnalysis);
    const change24h = getRadarChange24h(radarAnalysis);
    const alphaEntryScore = getAlphaEntryScore();
    const radarMinScore = getAdaptiveRadarMinScore(radarAnalysis, alphaEntryScore);

    if (!symbol) return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_SYMBOL_MISSING');
    if (trackingDirection !== 'LONG' && trackingDirection !== 'SHORT') {
      return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_DIRECTION_MISSING', { symbol });
    }

    try {
      const marketType = normalizeMarketType(radarAnalysis.marketType || radarAnalysis.asset?.marketType || 'futures');
      const fullSymbol = exchange.normalizeSymbol(symbol, marketType);
      const exchangeId = normalizeRadarExchange(radarAnalysis.exchange || radarAnalysis.asset?.exchange || 'binance');
      const identity = buildRadarIdentity({ exchange: exchangeId, symbol: fullSymbol, marketType });
      if (!exchange.hasMarket(fullSymbol, 'binance', marketType)) {
        logger.info(`[RADAR] ${fullSymbol} ignorado: nao existe na Binance ${marketLabel(marketType)}.`);
        return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_MARKET_UNAVAILABLE', {
          symbol: fullSymbol,
          marketType
        });
      }

      // 1. Verificar se ja existe no radar
      const existing = await Radar.findOne(identity);
      if (existing) persistProgressiveOriginal(existing);
      if (existing && hasConflictingRadarDirection(existing, trackingDirection)) {
        logger.warn(`[RADAR] ${fullSymbol} possui tese direcional anterior incompatível; atualização recusada.`);
        return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_DIRECTION_CONFLICT', {
          radarId: existing._id, symbol: fullSymbol, marketType
        });
      }
      const previousPlan = existing?.executionPlan || existing?.data?.executionPlan || null;
      let executionPlan = buildExecutionWatcherDecision(radarAnalysis, previousPlan, {
        alphaEntryScore,
        radarMinScore,
        scoutCandidateMinScore: getScoutCandidateMinScore(),
        scoutMinScore: getScoutMinScore(),
        microScoutMinScore: getMicroScoutMinScore(),
        scoutSizeMultiplier: getScoutSizeMultiplier(),
        microScoutSizeMultiplier: getMicroScoutSizeMultiplier(),
        allowObservationalPromotion: false
      });
      const radarScore = getRadarTrackingScore(radarAnalysis, executionPlan);
      const qualitySnapshot = buildQualitySnapshot(radarAnalysis, executionPlan, fullSymbol, marketType);
      if (radarScore < radarMinScore && qualitySnapshot.quality.score < 52) {
        return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_SCORE_AND_QUALITY_BELOW_MINIMUM', {
          symbol: fullSymbol,
          marketType,
          radarScore,
          radarMinScore,
          qualityScore: qualitySnapshot.quality.score
        });
      }
      executionPlan = applyQualityToPlan(executionPlan, qualitySnapshot.quality);
      const handoff = buildRegimeHandoff(radarAnalysis, executionPlan);
      const observedPrice = getRadarObservedPrice(radarAnalysis);
      const radarObservationChart = createRadarObservationChartForAnalysis(analysis, {
        symbol: fullSymbol,
        marketType,
        exchange: exchangeId,
        timeframe: radarAnalysis.decisionTimeframe || radarAnalysis.executionTF || radarAnalysis.timeframe || executionPlan.timeframe,
        direction: radarAnalysis.radarObservation?.direction || trackingDirection,
        observedPrice,
        observedAt: radarAnalysis.timestamp,
        score: radarAnalysis.radarObservation?.score ?? radarScore,
        qualityScore: qualitySnapshot.quality.score,
        change24h: getRadarChange24h(radarAnalysis),
        volume24h,
        openInterest: radarAnalysis.derivativesSnapshot?.openInterestUsd ?? radarAnalysis.derivativesSnapshot?.openInterest,
        timeframeConsensus: radarAnalysis.timeframeConsensus,
        setupType: radarAnalysis.tradeContext?.tradeType || radarAnalysis.setupType || executionPlan.tradeContext?.tradeType,
        stateLabel: translateDecisionReason(executionPlan.stateLabel || executionPlan.state || 'WATCHING'),
        nextAction: executionPlan.nextAction || radarAnalysis.nextRequiredTrigger,
        reasons: [
          ...normalizeRadarDetailList(executionPlan.displayReasons),
          ...normalizeRadarDetailList(radarAnalysis.radarObservation?.reasons)
        ],
        blockers: [
          ...normalizeRadarDetailList(executionPlan.blockers),
          ...normalizeRadarDetailList(executionPlan.reasons),
          ...normalizeRadarDetailList(radarAnalysis.executionBlockers)
        ],
        invalidationPrice: executionPlan.levels?.invalidation ?? executionPlan.levels?.keyLevel ?? null,
        regime: translateDecisionReason(radarAnalysis.marketRegime?.dominantRegime || radarAnalysis.marketRegime?.label || '')
      });
      const detectedAt = existing?.firstDetectedAt || new Date();
      const progressiveTrade = !existing && process.env.ANDROS_RADAR_SHADOW_ISOLATED === 'true' && process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true'
        ? radarShadowTradeStream.latest(fullSymbol, marketType, detectedAt.getTime()) : null;
      const progressiveAtr = !existing && process.env.ANDROS_RADAR_SHADOW_ISOLATED === 'true' && process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true'
        ? captureExperimentalAtr({ candles: progressiveCandles, symbol: fullSymbol, exchange: exchangeId, market: marketType, asOf: detectedAt.getTime() }) : null;
      const useFrozen15mThesis = isFuturesMarket(marketType);
      const frozen15mThesis = useFrozen15mThesis && signal !== 'NO_TRADE' && (getFrozen15mThesis(existing) || buildFrozen15mThesis({
        analysis: radarAnalysis,
        executionPlan,
        detectedAt
      }));
      const opportunityId = existing?.opportunityId || buildOpportunityId({ ...identity, direction: trackingDirection, route: executionPlan.route?.key, setupType: radarAnalysis.setupType, keyLevel: executionPlan.levels?.keyLevel, detectedAt });
      const snapshotId = buildRadarSnapshotId({ opportunityId, observedAt: new Date(), price: observedPrice });
      const trackedAnalysis = {
        ...radarAnalysis,
        opportunityId,
        firstDetectedAt: detectedAt,
        marketType,
        genericScore: score100,
        score100,
        radarTrackingScore: radarScore,
        opportunityQuality: qualitySnapshot.quality,
        executionPlan
      };
      auditPullbackReentryShadow({
        analysis: trackedAnalysis,
        previousPlan,
        currentPlan: executionPlan,
        opportunityId,
        symbol: fullSymbol,
        marketType
      });
      const needsFirstJournalRecord = !existing?.data?.opportunityAuditStartedAt;
      const nextPhase = executionPlan.readyToExecute || executionPlan.scoutReady ? 'TRIGGER' : 'WATCHER';
      if (existing) {
        await Radar.updateOne({ _id: existing._id }, {
          status: 'MONITORING',
          score100: radarScore,
          ...qualitySnapshot.fields,
          genericScore: score100,
          routeScore: Number(executionPlan.routeEvidence?.opportunityScore || radarScore),
          alphaScore: scoreObj.rawScore,
          volume24h,
          change24h,
          marketType,
          timeframe: radarAnalysis.decisionTimeframe || radarAnalysis.timeframe || executionPlan.timeframe || existing.timeframe || '15m',
          signal,
          officialScore: score100,
          observationScore: Number(radarAnalysis.radarObservation?.score || 0),
          radarObservation: radarAnalysis.radarObservation || null,
          decisionAuthority: radarAnalysis.decisionAuthority || null,
          phase: nextPhase,
          scoreWeakChecks: 0,
          scoreWeakSince: null,
          lastWeakReason: '',
          watcherState: executionPlan.state,
          nextAction: executionPlan.nextAction,
          keyLevel: executionPlan.levels?.keyLevel ?? null,
          invalidation: executionPlan.levels?.invalidation ?? null,
          executionMode: executionPlan.executionMode,
          positionSizeMultiplier: executionPlan.positionSizeMultiplier,
          scoutCandidate: executionPlan.scoutCandidate,
          ...handoff,
          firstDetectedAt: existing.firstDetectedAt || detectedAt,
          firstDetectedPrice: existing.firstDetectedPrice ?? observedPrice,
          firstDetectedScore: existing.firstDetectedScore || radarScore,
          firstDetectedSignal: existing.firstDetectedSignal || signal,
          firstDetectedRoute: existing.firstDetectedRoute || executionPlan.route?.key || '',
          firstDetectedSetupType: existing.firstDetectedSetupType || radarAnalysis.setupType || '',
          lastObservedPrice: observedPrice,
          lastSnapshotId: snapshotId,
          snapshotCount: Number(existing.snapshotCount || 0) + 1,
          executionPlan,
          frozen15mThesis,
          triggerReason: executionPlan.readyToExecute || executionPlan.scoutReady ? 'Aguardando Trigger Engine confirmar microestrutura.' : executionPlan.nextAction,
          lastCheckedAt: new Date(),
          expiresAt: getRadarExpiresAt(),
          reason: executionPlan.summary || aiResult.reason || existing.reason,
          data: buildQualityData(refreshRadarShadowSnapshot(existing.data, trackedAnalysis), executionPlan, handoff, qualitySnapshot.quality, { marketType, scoreObj, aiResult, radarMinScore, alphaEntryScore, radarPromotion: radarAnalysis.radarPromotion || null, radarObservation: radarAnalysis.radarObservation || null, decisionAuthority: radarAnalysis.decisionAuthority || null, frozen15mThesis, opportunityAuditStartedAt: existing.data?.opportunityAuditStartedAt || detectedAt }),
        });
        if (needsFirstJournalRecord) {
          recordSignal(trackedAnalysis, { source: 'radar_first_detection', decisionStatus: 'PUBLISHED', opportunityStage: executionPlan.state, opportunityId, snapshotId });
        }
        return buildRadarHandoffResult(true, 'UPDATED', 'RADAR_TRACKED', {
          radarId: existing._id,
          opportunityId,
          snapshotId,
          symbol: fullSymbol,
          marketType,
          phase: nextPhase,
          watcherState: executionPlan.state
        });
      }

      // 2. Se nao existe, verificar limite de slots do Radar
      const maxRadarSlots = getMaxRadarSlots();
      const count = await Radar.countDocuments({ status: 'MONITORING', marketType });
      const expiresAt = getRadarExpiresAt();

      if (count >= maxRadarSlots) {
        const weakest = await findRecyclableRadarSlot(maxRadarSlots, marketType);
        if (weakest && qualitySnapshot.quality.score > getStoredQualityScore(weakest)) {
          await Radar.deleteOne({ _id: weakest._id });
          logger.info(`[RADAR] Slot reciclado: ${fullSymbol} (qualidade ${qualitySnapshot.quality.score}) substituiu ${weakest.symbol} (qualidade ${getStoredQualityScore(weakest)}).`);
        } else {
          return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_CAPACITY_FULL', {
            symbol: fullSymbol,
            marketType,
            maxRadarSlots
          });
        }
      }

      // 3. Adicionar nova moeda. Usamos fallback de update para corrida entre ciclos
      // simultaneos tentando publicar o mesmo simbolo no mesmo instante.
      const newRadarEntry = {
        exchange: exchangeId,
        symbol: fullSymbol,
        base,
        marketType,
        timeframe: radarAnalysis.decisionTimeframe || radarAnalysis.timeframe || executionPlan.timeframe || '15m',
        signal,
        officialScore: score100,
        observationScore: Number(radarAnalysis.radarObservation?.score || 0),
        radarObservation: radarAnalysis.radarObservation || null,
        decisionAuthority: radarAnalysis.decisionAuthority || null,
        reason: executionPlan.summary || aiResult.reason || 'Aguardando confluencia matematica',
        score100: radarScore,
        ...qualitySnapshot.fields,
        genericScore: score100,
        routeScore: Number(executionPlan.routeEvidence?.opportunityScore || radarScore),
        alphaScore: scoreObj.rawScore,
        volume24h,
        change24h,
        phase: nextPhase,
        watcherState: executionPlan.state,
        nextAction: executionPlan.nextAction,
        keyLevel: executionPlan.levels?.keyLevel ?? null,
        invalidation: executionPlan.levels?.invalidation ?? null,
        executionMode: executionPlan.executionMode,
        positionSizeMultiplier: executionPlan.positionSizeMultiplier,
        scoutCandidate: executionPlan.scoutCandidate,
        ...handoff,
        firstDetectedAt: detectedAt,
        firstDetectedPrice: observedPrice,
        firstDetectedScore: radarScore,
        firstDetectedSignal: signal,
        firstDetectedRoute: executionPlan.route?.key || '',
        firstDetectedSetupType: radarAnalysis.setupType || '',
        initialThesis: buildInitialRadarThesis({ opportunityId, snapshotId, detectedAt, price: observedPrice,
          direction: trackingDirection, officialDirection: signal, analysis: radarAnalysis, identity,
          timeframe: radarAnalysis.decisionTimeframe || radarAnalysis.timeframe || executionPlan.timeframe || '15m',
          plan: executionPlan }),
        lastObservedPrice: observedPrice,
        opportunityId,
        lastSnapshotId: snapshotId,
        snapshotCount: 1,
        executionPlan,
        frozen15mThesis,
        scoreWeakChecks: 0,
        scoreWeakSince: null,
        lastWeakReason: '',
        triggerReason: executionPlan.readyToExecute || executionPlan.scoutReady ? 'Aguardando Trigger Engine confirmar microestrutura.' : executionPlan.nextAction,
        expiresAt,
        status: 'MONITORING',
        data: buildQualityData(refreshRadarShadowSnapshot({}, trackedAnalysis), executionPlan, handoff, qualitySnapshot.quality, { marketType, scoreObj, aiResult, radarMinScore, alphaEntryScore, radarPromotion: radarAnalysis.radarPromotion || null, radarObservation: radarAnalysis.radarObservation || null, decisionAuthority: radarAnalysis.decisionAuthority || null, nexusAgentsShadow: radarAnalysis.nexusAgentsShadow || null, frozen15mThesis, opportunityAuditStartedAt: detectedAt }),
      };

      if (process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true') {
        newRadarEntry.progressiveCapturePersisted = false;
        try {
          newRadarEntry._id = new mongoose.Types.ObjectId();
          newRadarEntry.progressivePriceTimeframe = radarAnalysis.executionTF;
          newRadarEntry.progressiveOriginalCapture = buildRadarOriginalCapture(newRadarEntry, {
            chart: radarAnalysis.chartIndicatorSnapshot,
            quality: radarAnalysis.inputDataQuality?.timeframes?.[newRadarEntry.timeframe],
            officialAtr: radarAnalysis.radarAtrOriginal || null,
            ...(process.env.ANDROS_RADAR_SHADOW_ISOLATED === 'true' ? { detectionQuote: progressiveQuote || null, detectionTrade: progressiveTrade, experimentalAtr: progressiveAtr, boundedPartialV1: true } : {}),
            sourceQuality: radarAnalysis.inputDataQuality
          });
        } catch {
          logger.warn('[RADAR] Evidencia progressiva inicial indisponivel; sinal original nao foi alterado.');
        }
      }
      let createdRadarEntry;
      try {
        createdRadarEntry = await Radar.create(newRadarEntry);
      } catch (createErr) {
        const winner = await recoverDuplicateRadarCreate(createErr, identity, Radar);
        persistProgressiveOriginal(winner);
        if (hasConflictingRadarDirection(winner, trackingDirection)) {
          return buildRadarHandoffResult(false, 'REJECTED', 'RADAR_DIRECTION_CONFLICT', {
            radarId: winner._id, symbol: fullSymbol, marketType
          });
        }
        logger.info(`[RADAR] ${fullSymbol} ja foi adicionado por outro ciclo; deteccao original preservada.`);
        return buildRadarHandoffResult(true, 'UPDATED', 'RADAR_ALREADY_TRACKED', {
          radarId: winner._id,
          opportunityId: winner.opportunityId || null,
          snapshotId: winner.lastSnapshotId || null,
          symbol: fullSymbol,
          marketType,
          phase: winner.phase,
          watcherState: winner.watcherState
        });
      }

      persistProgressiveOriginal(createdRadarEntry);

      await recordNexusRadarDetection({
        radarEntry: createdRadarEntry,
        analysis: radarAnalysis,
        executionPlan,
        radarObservationChart,
        // Only creation has the original detection evidence.
        captureInitialEvidence: true
      });

      recordSignal(trackedAnalysis, { source: 'radar_first_detection', decisionStatus: 'PUBLISHED', opportunityStage: executionPlan.state, opportunityId, snapshotId });
      logger.info(`[RADAR] Ativo ${fullSymbol} adicionado ao Radar (slot ocupado).`);
      return buildRadarHandoffResult(true, 'CREATED', 'RADAR_TRACKED', {
        radarId: createdRadarEntry._id,
        opportunityId,
        snapshotId,
        symbol: fullSymbol,
        marketType,
        phase: nextPhase,
        watcherState: executionPlan.state
      });
    } catch (err) {
      logger.error(`[RADAR] Erro na gestao de slots do Radar para ${symbol}: ${err.message}`, {
        symbol,
        normalizedSignal: signal,
        score100,
        stack: err.stack,
      });
      return buildRadarHandoffResult(false, 'ERROR', err.code || 'RADAR_HANDOFF_ERROR', {
        symbol,
        error: err.message
      });
    }
  }

  /**
   * Ciclo de varredura rapida do Radar.
   */
  async scanRadar(options = {}) {
    const phase = options.phase === TRIGGER_PHASE ? TRIGGER_PHASE : WATCHER_PHASE;
    const marketFilter = normalizeMarketFilter(options.marketType || options.market);
    if (radarPhaseLocks.get(phase)) {
      logger.info(`[RADAR] Ciclo ${phase} ignorado: ${phase} ainda em execucao.`);
      return { skipped: true, reason: 'RADAR_PHASE_BUSY', phase };
    }

    radarPhaseLocks.set(phase, true);

    try {
      const queryFilter = marketFilter
        ? { status: 'MONITORING', marketType: marketFilter }
        : { status: 'MONITORING' };
      if (marketFilter) {
        const backoffMs = getRadarBackoffRemainingMs(phase, marketFilter);
        if (backoffMs > 0) {
          logger.info(`[RADAR] Ciclo ${phase} ${marketFilter.toUpperCase()} adiado por backoff da exchange (${Math.ceil(backoffMs / 1000)}s).`);
          return { skipped: true, reason: 'EXCHANGE_BACKOFF', phase, market: marketFilter, backoffMs };
        }
      }
      await expireStaleRadarEntries(queryFilter);
      if (phase === WATCHER_PHASE) {
        await pruneExcessRadarSlots(queryFilter);
      }
      const configuredMaxAssets = Number(options.maxAssets);
      const maxWatcherAssets = phase === WATCHER_PHASE && Number.isFinite(configuredMaxAssets) && configuredMaxAssets > 0
        ? Math.min(getMaxRadarSlots(), Math.round(configuredMaxAssets))
        : getMaxRadarSlots();
      const maxTriggerAssets = phase === TRIGGER_PHASE && Number.isFinite(configuredMaxAssets) && configuredMaxAssets > 0
        ? Math.min(getMaxTriggerAssets(), Math.round(configuredMaxAssets))
        : getMaxTriggerAssets();
      const activeRadar = phase === TRIGGER_PHASE
        ? await getPriorityTriggerRadarEntries(queryFilter, maxTriggerAssets)
        : await getWatcherRadarEntries(queryFilter, maxWatcherAssets);
      const radarFunnel = {
        selected: activeRadar.length,
        dataAttempted: 0,
        dataCompleted: 0,
        requiredDataFailures: 0,
        analyzed: 0,
        noClosedTriggerCandle: 0,
        duplicateTriggerCandle: 0,
        triggerChecked: 0,
        triggerReady: 0,
        qualityBlocked: 0,
        contractBlocked: 0,
        sentToExecutor: 0,
        executed: 0,
        executorRejected: 0,
        errors: 0
      };
      if (activeRadar.length === 0) return { skipped: false, phase, monitored: 0, funnel: radarFunnel };

      logger.info(`[RADAR] Iniciando ${phase === TRIGGER_PHASE ? 'Trigger Engine' : 'Setup Watcher'} de ${activeRadar.length} ativos${marketFilter ? ` (${marketFilter.toUpperCase()})` : ''}...`);

    for (const entry of activeRadar) {
      let entryMarketType = marketFilter || normalizeMarketType(entry.marketType || entry.data?.marketType || 'futures');
      try {
        const marketType = entryMarketType;
        const symbol = exchange.normalizeSymbol(entry.symbol, marketType);
        if (!exchange.hasMarket(symbol, 'binance', marketType)) {
          await Radar.updateOne({ _id: entry._id }, {
            status: 'CANCELLED',
            reason: `Ativo indisponivel na Binance ${marketLabel(marketType)}`,
            watcherState: 'INVALIDATED',
            nextAction: `Removido do Radar: ativo nao existe na Binance ${marketLabel(marketType)}`,
            lastCheckedAt: new Date(),
          });
          logger.info(`[RADAR] ${symbol} removido: ativo nao existe na Binance ${marketLabel(marketType)}.`);
          continue;
        }

        // 1. Buscar dados frescos
        radarFunnel.dataAttempted++;
        const {
          ticker,
          k5m: klines5m,
          k15m: klines15m,
          k1h: klines1h,
          k4h: klines4h,
          k1d: klines1d,
          k1w: klines1w,
          derivatives,
          scannerDataQuality
        } = await collectCryptoDeepData({
          exchangeService: exchange,
          symbol,
          source: 'binance',
          marketType,
          require1h: true
        });
        radarFunnel.dataCompleted++;
        recordRadarMovementObservation({ entry, symbol, marketType, klines15m, scannerDataQuality });
        await Radar.updateOne({ _id: entry._id }, {
          volume24h: Number(ticker.quoteVolume || 0),
          change24h: Number(ticker.percentage || 0),
        });
        const klines1m = [];
        const triggerCandleCloseTime = phase === TRIGGER_PHASE ? getLatestClosedCandleCloseTime(klines5m) : null;
        if (phase === TRIGGER_PHASE && !triggerCandleCloseTime) {
          radarFunnel.noClosedTriggerCandle++;
          continue;
        }
        if (phase === TRIGGER_PHASE && Number(entry.lastTriggerCandleCloseTime) === triggerCandleCloseTime) {
          radarFunnel.duplicateTriggerCandle++;
          continue;
        }
        if (phase === TRIGGER_PHASE) radarFunnel.triggerChecked++;

        // 2. Re-analisar com dados basicos, simulando o payload do scanner
        const analysisData = {
          ticker: {
            lastPrice: ticker.last,
            priceChangePercent: ticker.percentage,
            quoteVolume: ticker.quoteVolume,
            volumeProvenance: ticker.volumeProvenance
          },
          klines5m,
          klines15m,
          klines1h,
          klines4h,
          klines1d,
          klines1w,
          derivatives,
          scannerDataQuality
        };

        const useFrozen15mThesis = isFuturesMarket(marketType);
        const targetTimeframe = useFrozen15mThesis
          ? (phase === TRIGGER_PHASE ? FUTURES_TRIGGER_TIMEFRAME : FUTURES_ANALYSIS_TIMEFRAME)
          : (phase === TRIGGER_PHASE ? '5m' : 'multi');
        let result = await analyzeAsset(symbol, analysisData, 'binance', marketType, targetTimeframe, {
          skipAI: true,
          source: phase === TRIGGER_PHASE ? 'radar_trigger' : 'radar_watcher',
          useMtfConfluence: true
        });
        radarFunnel.analyzed++;
        result.marketType = marketType;
        result.opportunityId = entry.opportunityId || null;
        result.firstDetectedAt = entry.firstDetectedAt || null;
        result = attachRadarObservation(
          result,
          promoteEarlyMoveForRadar(promoteReversalFormationForRadar(result), entry)
        );
        entry.data = refreshRadarShadowSnapshot(entry.data, result);
        recordRadarStageObservation(entry, result);
        let frozen15mThesis = useFrozen15mThesis ? getFrozen15mThesis(entry) : null;
        if (useFrozen15mThesis && phase === TRIGGER_PHASE && !hasFrozen15mThesis(frozen15mThesis)) {
          await Radar.updateOne({ _id: entry._id }, {
            phase: 'WATCHER',
            watcherState: 'WATCHING',
            triggerReason: 'FROZEN_15M_THESIS_REQUIRED',
            nextAction: 'Aguardar o watcher registrar uma tese fechada de 15m antes do gatilho 5m.',
            lastCheckedAt: new Date()
          });
          continue;
        }
        if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
          result = applyFrozen15mThesisToAnalysis(result, frozen15mThesis);
        }
        let executionPlan = buildExecutionWatcherDecision(result, entry.executionPlan || entry.data?.executionPlan || null, {
          phase,
          alphaEntryScore: getAlphaEntryScore(),
          radarMinScore: getAdaptiveRadarMinScore(result, getAlphaEntryScore(), entry),
          scoutCandidateMinScore: getScoutCandidateMinScore(),
          scoutMinScore: getScoutMinScore(),
          microScoutMinScore: getMicroScoutMinScore(),
          scoutSizeMultiplier: getScoutSizeMultiplier(),
          microScoutSizeMultiplier: getMicroScoutSizeMultiplier(),
          allowObservationalPromotion: false
        });
        if (
          useFrozen15mThesis &&
          !hasFrozen15mThesis(frozen15mThesis) &&
          phase === WATCHER_PHASE &&
          buildOfficialRadarDecision(result).direction !== 'NO_TRADE'
        ) {
          frozen15mThesis = buildFrozen15mThesis({ analysis: result, executionPlan, detectedAt: entry.firstDetectedAt || new Date() });
          await Radar.updateOne({ _id: entry._id }, { frozen15mThesis });
          result = applyFrozen15mThesisToAnalysis(result, frozen15mThesis);
        }
        if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
          executionPlan = applyFrozen15mThesisToExecutionPlan(executionPlan, frozen15mThesis, getRadarObservedPrice(result));
        }
        result.executionPlan = executionPlan;
        const radarScore = getRadarTrackingScore(result, executionPlan, entry.score100);
        const qualitySnapshot = buildQualitySnapshot(result, executionPlan, symbol, marketType);
        executionPlan = applyQualityToPlan(executionPlan, qualitySnapshot.quality);
        if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
          executionPlan = applyFrozen15mThesisToExecutionPlan(executionPlan, frozen15mThesis, getRadarObservedPrice(result));
        }
        result.opportunityQuality = qualitySnapshot.quality;
        result.executionPlan = executionPlan;
        const handoff = buildRegimeHandoff(result, executionPlan);
        const trackedResult = {
          ...result,
          genericScore: Number(result.score100 ?? result.confidenceScore ?? 0),
          radarTrackingScore: radarScore,
          marketType,
          opportunityQuality: qualitySnapshot.quality,
          executionPlan
        };
        auditPullbackReentryShadow({
          analysis: trackedResult,
          previousPlan: entry.executionPlan || entry.data?.executionPlan || null,
          currentPlan: executionPlan,
          opportunityId: entry.opportunityId,
          symbol,
          marketType
        });
        auditOpportunityProgress(trackedResult, {
          source: `radar_${phase}_progress`,
          symbol,
          opportunityStage: executionPlan.state,
          timestamp: Date.now()
        });

        if (executionPlan.state === 'INVALIDATED') {
          await Radar.updateOne({ _id: entry._id }, {
            status: 'CANCELLED',
            score100: radarScore,
            ...qualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            watcherState: executionPlan.state,
            nextAction: executionPlan.nextAction,
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionMode: executionPlan.executionMode,
            positionSizeMultiplier: executionPlan.positionSizeMultiplier,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            executionPlan,
            lastCheckedAt: new Date(),
            reason: executionPlan.summary,
            triggerReason: 'THESIS_INVALIDATED',
            data: buildQualityData(entry.data || {}, executionPlan, handoff, qualitySnapshot.quality)
          });
          logger.info(`[RADAR] ${entry.symbol} cancelado: ${executionPlan.summary}`);
          continue;
        }

        const triggerSignal = executionPlan.direction !== 'NO_TRADE'
          ? executionPlan.direction
          : normalizeRadarSignal(result.rawSignal || result.signal || entry.signal);
        const microTrigger = detectRegimeMicroTrigger(klines5m, triggerSignal, {
          result,
          executionPlan
        });
        const hybridDecision = buildHybridTriggerDecision(result, entry, {
          phase,
          microTrigger,
          marketType,
          alphaEntryScore: getAlphaEntryScore(),
          executionPlan
      });
        result.hybridTrigger = hybridDecision;
        if (phase === TRIGGER_PHASE && !hybridDecision.allowed) {
          recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: false, analysis: result, executionPlan });
        }
        if (phase === TRIGGER_PHASE) {
          await Radar.updateOne({ _id: entry._id }, { lastTriggerCandleCloseTime: triggerCandleCloseTime });
        }

      // 3. Verificar se virou executavel
      if (hybridDecision.allowed) {
        radarFunnel.triggerReady++;
        const executionPlanPatch = useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)
          ? buildFrozen15mExecutionSignal({ analysis: result, thesis: frozen15mThesis, executionPlan, hybridTrigger: hybridDecision })
          : applyRegimeExecutionPlanToSignal({
              analysis: result,
              executionPlan,
              hybridTrigger: hybridDecision,
              preferredSignal: hybridDecision.signal,
              klines5m,
              klines1m
            });
        result = {
          ...executionPlanPatch.signal,
          executionMode: hybridDecision.executionMode,
          positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
          scoutPlan: executionPlan.scout || null,
          regimeExecutionPlan: executionPlanPatch.plan
        };
        const triggerQualitySnapshot = buildQualitySnapshot(result, executionPlanPatch.plan || executionPlan, symbol, marketType);
        result.opportunityQuality = triggerQualitySnapshot.quality;
        const triggerQualityGate = evaluateQualityExecutionGate(
          triggerQualitySnapshot.quality,
          hybridDecision.executionMode
        );
        if (!triggerQualityGate.allowed) {
          recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: false, analysis: result, executionPlan: executionPlanPatch.plan || executionPlan });
          radarFunnel.qualityBlocked++;
          recordSignal(result, {
            source: 'radar_trigger_quality_gate',
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: 'OPPORTUNITY_QUALITY_GATE',
            executionOutcome: 'QUALITY_GATE_BLOCKED',
            executionReason: triggerQualitySnapshot.quality.action
          });
          await Radar.updateOne({ _id: entry._id }, {
            score100: radarScore,
            ...triggerQualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            marketType,
            signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
            phase: 'TRIGGER',
            triggerScore: hybridDecision.triggerScore,
            triggerReason: 'OPPORTUNITY_QUALITY_GATE',
            executionMode: 'WATCH',
            positionSizeMultiplier: 0,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            watcherState: triggerQualitySnapshot.quality.recommendedState || 'WAIT_ACCEPTANCE',
            nextAction: triggerQualitySnapshot.quality.action,
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionPlan: applyQualityToPlan(executionPlanPatch.plan || executionPlan, triggerQualitySnapshot.quality),
            lastCheckedAt: new Date(),
            lastTriggeredAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: triggerQualitySnapshot.quality.action,
            data: buildQualityData(entry.data || {}, applyQualityToPlan(executionPlanPatch.plan || executionPlan, triggerQualitySnapshot.quality), handoff, triggerQualitySnapshot.quality, { marketType })
          });
          logger.info(`[RADAR] ${symbol} bloqueado pelo Quality Gate: ${triggerQualitySnapshot.quality.action}`);
          continue;
        }
        recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: true, analysis: result, executionPlan: executionPlanPatch.plan || executionPlan });
        logger.info(`[RADAR] Gatilho ${phase} confirmado em ${symbol}. Modo=${hybridDecision.executionMode} Score=${hybridDecision.score} Trigger=${hybridDecision.triggerScore}.`);

          if (marketType === 'spot') {
            recordSignal(result, {
              source: 'radar_spot_trigger_ready',
              decisionStatus: 'EXECUTION_BLOCKED',
              rejectionReason: 'PUBLIC_SPOT_EXECUTION_NOT_ENABLED',
              executionOutcome: 'SPOT_READY_NOT_EXECUTED',
              executionReason: 'Gatilho confirmado no Spot. Execucao publica real ainda precisa do executor spot por usuario.'
            });
            await Radar.updateOne({ _id: entry._id }, {
              score100: radarScore,
              ...triggerQualitySnapshot.fields,
              alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
              marketType,
              signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
              phase: 'TRIGGER',
              triggerScore: hybridDecision.triggerScore,
              triggerReason: 'SPOT_READY_NOT_EXECUTED',
              executionMode: hybridDecision.executionMode,
              positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
              scoutCandidate: executionPlan.scoutCandidate,
              ...handoff,
              watcherState: executionPlan.state,
              nextAction: 'Gatilho Spot confirmado. Execucao real publica aguardando executor spot por usuario.',
              keyLevel: executionPlan.levels?.keyLevel ?? null,
              invalidation: executionPlan.levels?.invalidation ?? null,
              executionPlan,
              lastCheckedAt: new Date(),
              lastTriggeredAt: new Date(),
              expiresAt: getRadarExpiresAt(),
              reason: 'Gatilho confirmado no Spot. Ainda nao abriu ordem real porque a execucao publica precisa do Risk Guard isolado por usuario.',
              data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality, { marketType })
            });
            continue;
          }

          const botStatus = await Settings.findOne({ key: 'bot_active' });
          const isBotActive = !isObservationOnly() && botStatus?.value === true;

          if (isBotActive) {
            const riskConfig = riskGuard.getConfig();
            const maxSimultaneous = parseInt(riskConfig.maxConcurrentTrades || '3');
            let activeCount = 0;
            try {
              activeCount = await Trade.countDocuments({
                mode: 'REAL',
                status: { $in: ['PENDING', 'OPEN'] },
                isManual: { $ne: true }
              });
            } catch (e) {
              logger.warn(`[RADAR] Erro ao checar posicoes: ${e.message}`);
            }

            if (activeCount < maxSimultaneous) {
              result = authorizeTriggeredExecution(result, hybridDecision, executionPlan);
              const autoSignalContract = buildAutoSignalExecutionContract(result, {
                market: marketType,
                generatedAt: new Date().toISOString()
              });
              if (!autoSignalContract.allowed) {
                radarFunnel.contractBlocked++;
                recordSignal(result, {
                  source: 'radar_trigger_execution_blocked',
                  decisionStatus: 'EXECUTION_BLOCKED',
                  rejectionReason: autoSignalContract.reason,
                  executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
                  executionReason: 'Execucao bloqueada: o gatilho nao passou pelo contrato dos Sinais Automaticos.'
                });
                await Radar.updateOne({ _id: entry._id }, {
                  score100: radarScore,
                  ...triggerQualitySnapshot.fields,
                  alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                  phase: 'TRIGGER',
                  triggerScore: hybridDecision.triggerScore,
                  triggerReason: autoSignalContract.reason,
                  executionMode: 'WATCH',
                  positionSizeMultiplier: 0,
                  scoutCandidate: executionPlan.scoutCandidate,
                  ...handoff,
                  watcherState: 'WAIT_ACCEPTANCE',
                  nextAction: 'Aguardar: o gatilho ainda nao passou pelo contrato dos Sinais Automaticos.',
                  keyLevel: executionPlan.levels?.keyLevel ?? null,
                  invalidation: executionPlan.levels?.invalidation ?? null,
                  executionPlan,
                  lastCheckedAt: new Date(),
                  lastTriggeredAt: new Date(),
                  expiresAt: getRadarExpiresAt(),
                  reason: 'Bloqueado antes da execucao: sem contrato valido de Sinal Automatico.',
                  data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
                });
                logger.warn(`[RADAR] Execucao bloqueada para ${symbol}: nao passou pelo contrato dos Sinais Automaticos (${autoSignalContract.reason}).`);
                continue;
              }

              const executionSignal = autoSignalContract.signal;
              if (isFuturesMarket(marketType) && isFutures15m5mShadowOnlyEnabled()) {
                recordSignal(executionSignal, {
                  source: 'radar_trigger_15m_5m_shadow_live',
                  decisionStatus: 'SHADOW_TRIGGER_CONFIRMED',
                  executionOutcome: 'SHADOW_5M_TRIGGER_CONFIRMED',
                  executionReason: 'Shadow live: gatilho 5m confirmado para tese 15m congelada; nenhuma ordem enviada.'
                });
                await Radar.updateOne({ _id: entry._id }, {
                  watcherState: 'SHADOW_TRIGGER_CONFIRMED',
                  triggerReason: 'NEXUS_FUTURES_15M_5M_SHADOW_ONLY',
                  nextAction: 'Shadow registrado; nenhuma ordem real foi enviada.',
                  lastCheckedAt: new Date(),
                  expiresAt: getRadarExpiresAt()
                });
                continue;
              }
              logger.info(`[RADAR] Executando trade automatica via Sinais Automaticos para ${symbol} (Modo: ${hybridDecision.executionMode}, Score: ${result.score100 ?? result.confidenceScore})`);
              radarFunnel.sentToExecutor++;
              const execution = await binanceExecutor.executeTrade(executionSignal);

              if (execution?.success) {
                radarFunnel.executed++;
                recordSignal(executionSignal, {
                  source: 'radar_trigger_executed',
                  decisionStatus: 'EXECUTED',
                  executionOutcome: 'EXECUTED',
                  orderId: execution.orderId,
                  exchangeSource: execution.exchange || executionSignal.exchangeSource || null,
                  marketType: execution.marketType || executionSignal.marketType || null,
                  executionReason: execution.mode ? `Ordem aceita (${execution.mode}).` : 'Ordem aceita.',
                  executionMode: hybridDecision.executionMode,
                  positionSizeMultiplier: hybridDecision.positionSizeMultiplier
                });
                await Radar.updateOne({ _id: entry._id }, {
                  status: 'EXECUTED',
                  score100: radarScore,
                  ...triggerQualitySnapshot.fields,
                  alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                  phase: 'TRIGGER',
                  triggerScore: hybridDecision.triggerScore,
                  triggerReason: hybridDecision.reason,
                  executionMode: hybridDecision.executionMode,
                  positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
                  scoutCandidate: executionPlan.scoutCandidate,
                  ...handoff,
                  watcherState: executionPlan.state,
                  nextAction: executionPlan.nextAction,
                  keyLevel: executionPlan.levels?.keyLevel ?? null,
                  invalidation: executionPlan.levels?.invalidation ?? null,
                  executionPlan,
                  lastCheckedAt: new Date(),
                  lastTriggeredAt: new Date(),
                  reason: 'Executado pelo Nexus apos gatilho hibrido confirmado.',
                  data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
                });
              } else {
                radarFunnel.executorRejected++;
                logger.warn(`[RADAR] Execucao nao abriu ordem para ${symbol}: ${execution?.reason || execution?.error || 'UNKNOWN'}`);
                await Radar.updateOne({ _id: entry._id }, {
                  score100: radarScore,
                  ...triggerQualitySnapshot.fields,
                  alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                  signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
                  phase: phase === TRIGGER_PHASE ? 'TRIGGER' : 'WATCHER',
                  triggerScore: hybridDecision.triggerScore,
                  triggerReason: execution?.reason || execution?.error || hybridDecision.reason,
                  executionMode: hybridDecision.executionMode,
                  positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
                  scoutCandidate: executionPlan.scoutCandidate,
                  ...handoff,
                  watcherState: executionPlan.state,
                  nextAction: executionPlan.nextAction,
                  keyLevel: executionPlan.levels?.keyLevel ?? null,
                  invalidation: executionPlan.levels?.invalidation ?? null,
                  executionPlan,
                  lastCheckedAt: new Date(),
                  expiresAt: getRadarExpiresAt(),
                  reason: execution?.reason || execution?.error || result.aiResult?.reason || 'Execucao bloqueada pelo executor.',
                  data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
                });
              }
            } else {
              logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o limite de ${maxSimultaneous} trades esta cheio.`);
              await Radar.updateOne({ _id: entry._id }, {
                score100: radarScore,
                ...triggerQualitySnapshot.fields,
                alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                phase: 'TRIGGER',
                triggerScore: hybridDecision.triggerScore,
                triggerReason: 'MAX_CONCURRENT_TRADES_REACHED',
                executionMode: hybridDecision.executionMode,
                positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
                scoutCandidate: executionPlan.scoutCandidate,
                ...handoff,
                watcherState: executionPlan.state,
                nextAction: executionPlan.nextAction,
                keyLevel: executionPlan.levels?.keyLevel ?? null,
                invalidation: executionPlan.levels?.invalidation ?? null,
                executionPlan,
                lastCheckedAt: new Date(),
                lastTriggeredAt: new Date(),
                expiresAt: getRadarExpiresAt(),
                reason: `Gatilho confirmado, mas limite de ${maxSimultaneous} trades cheio.`,
                data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
              });
            }
          } else {
            logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o Nexus esta desligado.`);
            await Radar.updateOne({ _id: entry._id }, {
              score100: radarScore,
              ...triggerQualitySnapshot.fields,
              alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
              phase: 'TRIGGER',
              triggerScore: hybridDecision.triggerScore,
              triggerReason: 'BOT_INACTIVE',
              executionMode: hybridDecision.executionMode,
              positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
              scoutCandidate: executionPlan.scoutCandidate,
              ...handoff,
              watcherState: executionPlan.state,
              nextAction: executionPlan.nextAction,
              keyLevel: executionPlan.levels?.keyLevel ?? null,
              invalidation: executionPlan.levels?.invalidation ?? null,
              executionPlan,
              lastCheckedAt: new Date(),
              lastTriggeredAt: new Date(),
              expiresAt: getRadarExpiresAt(),
              reason: 'Gatilho confirmado, mas Nexus esta desligado.',
              data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
            });
          }
        } else {
          const updatedScore = radarScore;
          const radarMinScore = getAdaptiveRadarMinScore(result, getAlphaEntryScore(), entry);

          if (updatedScore < radarMinScore) {
            const weakSince = entry.scoreWeakSince || new Date();
            const weakChecks = Number(entry.scoreWeakChecks || 0) + 1;
            const weakAgeMs = Date.now() - new Date(weakSince).getTime();
            const weakPlan = buildScoreRecoveryPlan(executionPlan, {
              updatedScore,
              radarMinScore,
              weakChecks,
              weakSince
            });
            const scoreDropGrace = getAdaptiveScoreDropGrace(weakPlan, result, entry);
            const weakHandoff = buildRegimeHandoff(result, weakPlan);

            if (weakChecks >= scoreDropGrace.checks && weakAgeMs >= scoreDropGrace.ms) {
              await Radar.updateOne({ _id: entry._id }, {
                status: 'EXPIRED',
                score100: updatedScore,
                ...qualitySnapshot.fields,
                alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                phase: 'WATCHER',
                scoreWeakChecks: weakChecks,
                scoreWeakSince: weakSince,
                lastWeakReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED',
                watcherState: weakPlan.state,
                nextAction: weakPlan.nextAction,
                keyLevel: weakPlan.levels?.keyLevel ?? null,
                invalidation: weakPlan.levels?.invalidation ?? null,
                executionMode: 'WATCH',
                positionSizeMultiplier: 0,
                scoutCandidate: weakPlan.scoutCandidate,
                ...weakHandoff,
                executionPlan: weakPlan,
                lastCheckedAt: new Date(),
                reason: weakPlan.summary,
                triggerReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED',
                data: buildQualityData(entry.data || {}, weakPlan, weakHandoff, qualitySnapshot.quality, { scoreWeakChecks: weakChecks })
              });
              logger.info(`[RADAR] ${entry.symbol} expirado: score ficou abaixo do minimo ${radarMinScore} por ${weakChecks} checks.`);
              continue;
            }

            await Radar.updateOne({ _id: entry._id }, {
              score100: updatedScore,
              ...qualitySnapshot.fields,
              alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
              signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal || entry.signal),
              phase: 'WATCHER',
              scoreWeakChecks: weakChecks,
              scoreWeakSince: weakSince,
              lastWeakReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE',
              watcherState: weakPlan.state,
              nextAction: weakPlan.nextAction,
              keyLevel: weakPlan.levels?.keyLevel ?? null,
              invalidation: weakPlan.levels?.invalidation ?? null,
              executionMode: 'WATCH',
              positionSizeMultiplier: 0,
              scoutCandidate: weakPlan.scoutCandidate,
              ...weakHandoff,
              executionPlan: weakPlan,
              triggerScore: hybridDecision.triggerScore,
              triggerReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE',
              lastCheckedAt: new Date(),
              expiresAt: getRadarExpiresAt(),
              reason: weakPlan.summary,
              data: buildQualityData(entry.data || {}, weakPlan, weakHandoff, qualitySnapshot.quality, { scoreWeakChecks: weakChecks })
            });
            logger.info(`[RADAR] ${entry.symbol} mantido em observacao: score ${updatedScore} abaixo do minimo ${radarMinScore} (${weakChecks}/${scoreDropGrace.checks}).`);
            continue;
          }

          await Radar.updateOne({ _id: entry._id }, {
            score100: updatedScore,
            ...qualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
            phase: executionPlan.readyToExecute || executionPlan.scoutReady || phase === TRIGGER_PHASE ? 'TRIGGER' : 'WATCHER',
            scoreWeakChecks: 0,
            scoreWeakSince: null,
            lastWeakReason: '',
            triggerScore: hybridDecision.triggerScore,
            triggerReason: hybridDecision.reason,
            watcherState: executionPlan.state,
            nextAction: executionPlan.nextAction,
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionMode: executionPlan.executionMode,
            positionSizeMultiplier: executionPlan.positionSizeMultiplier,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            executionPlan,
            lastCheckedAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: executionPlan.summary || (phase === TRIGGER_PHASE
              ? hybridDecision.reason
              : result.aiResult?.reason || result.noTradeReason || entry.reason),
            data: buildQualityData(entry.data || {}, executionPlan, handoff, qualitySnapshot.quality)
          });
        }
      } catch (err) {
        if (err?.code === 'SCANNER_REQUIRED_DATA_UNAVAILABLE') {
          radarFunnel.requiredDataFailures++;
        } else {
          radarFunnel.errors++;
        }
        if (isTemporaryExchangeBackoffError(err)) {
          pauseRadarExchange(phase, entryMarketType, err);
          break;
        }
        logger.error(`[RADAR] Erro ao monitorar ${entry.symbol}: ${err.message}`, {
          symbol: entry.symbol,
          stack: err.stack,
        });
      }
    }
    logger.info(`[RADAR-FUNNEL] ${phase}/${marketFilter || 'all'}: ${JSON.stringify(radarFunnel)}`);
    return { skipped: false, phase, monitored: activeRadar.length, funnel: radarFunnel };
    } finally {
      radarPhaseLocks.delete(phase);
    }
  }

  /**
   * Processa uma única entrada do radar (reutilizável por cron e websocket).
   */
  async processRadarEntry(entry, phase) {
    try {
      const marketType = normalizeMarketType(entry.marketType || entry.data?.marketType || 'futures');
      const symbol = exchange.normalizeSymbol(entry.symbol, marketType);
      if (!exchange.hasMarket(symbol, 'binance', marketType)) {
        await Radar.updateOne({ _id: entry._id }, {
          status: 'CANCELLED',
          reason: `Ativo indisponivel na Binance ${marketLabel(marketType)}`,
          watcherState: 'INVALIDATED',
          nextAction: `Removido do Radar: ativo nao existe na Binance ${marketLabel(marketType)}`,
          lastCheckedAt: new Date(),
        });
        logger.info(`[RADAR] ${symbol} removido: ativo nao existe na Binance ${marketLabel(marketType)}.`);
        return;
      }

      // 1. Buscar dados frescos
      const {
        ticker,
        k5m: klines5m,
        k15m: klines15m,
        k1h: klines1h,
        k4h: klines4h,
        k1d: klines1d,
        k1w: klines1w,
        derivatives,
        scannerDataQuality
      } = await collectCryptoDeepData({
        exchangeService: exchange,
        symbol,
        source: 'binance',
        marketType,
        require1h: true
      });
      recordRadarMovementObservation({ entry, symbol, marketType, klines15m, scannerDataQuality });
      await Radar.updateOne({ _id: entry._id }, {
        volume24h: Number(ticker.quoteVolume || 0),
        change24h: Number(ticker.percentage || 0),
      });
      const klines1m = [];
      const triggerCandleCloseTime = phase === TRIGGER_PHASE ? getLatestClosedCandleCloseTime(klines5m) : null;
      if (phase === TRIGGER_PHASE && (!triggerCandleCloseTime || Number(entry.lastTriggerCandleCloseTime) === triggerCandleCloseTime)) return;

      // 2. Re-analisar com dados basicos, simulando o payload do scanner
      const analysisData = {
        ticker: {
          lastPrice: ticker.last,
          priceChangePercent: ticker.percentage,
          quoteVolume: ticker.quoteVolume,
          volumeProvenance: ticker.volumeProvenance
        },
        klines5m,
        klines15m,
        klines1h,
        klines4h,
        klines1d,
        klines1w,
        derivatives,
        scannerDataQuality
      };

      const useFrozen15mThesis = isFuturesMarket(marketType);
      const targetTimeframe = useFrozen15mThesis
        ? (phase === TRIGGER_PHASE ? FUTURES_TRIGGER_TIMEFRAME : FUTURES_ANALYSIS_TIMEFRAME)
        : (phase === TRIGGER_PHASE ? '5m' : 'multi');
      let result = await analyzeAsset(symbol, analysisData, 'binance', marketType, targetTimeframe, {
        skipAI: true,
        source: phase === TRIGGER_PHASE ? 'radar_trigger' : 'radar_watcher',
        useMtfConfluence: true
      });
      result.marketType = marketType;
      result.opportunityId = entry.opportunityId || null;
      result.firstDetectedAt = entry.firstDetectedAt || null;
      result = attachRadarObservation(
        result,
        promoteEarlyMoveForRadar(promoteReversalFormationForRadar(result), entry)
      );
      entry.data = refreshRadarShadowSnapshot(entry.data, result);
      recordRadarStageObservation(entry, result);
      let frozen15mThesis = useFrozen15mThesis ? getFrozen15mThesis(entry) : null;
      if (useFrozen15mThesis && phase === TRIGGER_PHASE && !hasFrozen15mThesis(frozen15mThesis)) {
        await Radar.updateOne({ _id: entry._id }, {
          phase: 'WATCHER',
          watcherState: 'WATCHING',
          triggerReason: 'FROZEN_15M_THESIS_REQUIRED',
          nextAction: 'Aguardar o watcher registrar uma tese fechada de 15m antes do gatilho 5m.',
          lastCheckedAt: new Date()
        });
        return;
      }
      if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
        result = applyFrozen15mThesisToAnalysis(result, frozen15mThesis);
      }
      let executionPlan = buildExecutionWatcherDecision(result, entry.executionPlan || entry.data?.executionPlan || null, {
        phase,
        alphaEntryScore: getAlphaEntryScore(),
        radarMinScore: getAdaptiveRadarMinScore(result, getAlphaEntryScore(), entry),
        scoutCandidateMinScore: getScoutCandidateMinScore(),
        scoutMinScore: getScoutMinScore(),
        microScoutMinScore: getMicroScoutMinScore(),
        scoutSizeMultiplier: getScoutSizeMultiplier(),
        microScoutSizeMultiplier: getMicroScoutSizeMultiplier(),
        allowObservationalPromotion: false
      });
      if (
        useFrozen15mThesis &&
        !hasFrozen15mThesis(frozen15mThesis) &&
        phase === WATCHER_PHASE &&
        buildOfficialRadarDecision(result).direction !== 'NO_TRADE'
      ) {
        frozen15mThesis = buildFrozen15mThesis({ analysis: result, executionPlan, detectedAt: entry.firstDetectedAt || new Date() });
        await Radar.updateOne({ _id: entry._id }, { frozen15mThesis });
        result = applyFrozen15mThesisToAnalysis(result, frozen15mThesis);
      }
      if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
        executionPlan = applyFrozen15mThesisToExecutionPlan(executionPlan, frozen15mThesis, getRadarObservedPrice(result));
      }
      result.executionPlan = executionPlan;
      const radarScore = getRadarTrackingScore(result, executionPlan, entry.score100);
      const qualitySnapshot = buildQualitySnapshot(result, executionPlan, symbol, marketType);
      executionPlan = applyQualityToPlan(executionPlan, qualitySnapshot.quality);
      if (useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)) {
        executionPlan = applyFrozen15mThesisToExecutionPlan(executionPlan, frozen15mThesis, getRadarObservedPrice(result));
      }
      result.opportunityQuality = qualitySnapshot.quality;
      result.executionPlan = executionPlan;
      const handoff = buildRegimeHandoff(result, executionPlan);
      const trackedResult = {
        ...result,
        genericScore: Number(result.score100 ?? result.confidenceScore ?? 0),
        radarTrackingScore: radarScore,
        marketType,
        opportunityQuality: qualitySnapshot.quality,
        executionPlan
      };
      auditPullbackReentryShadow({
        analysis: trackedResult,
        previousPlan: entry.executionPlan || entry.data?.executionPlan || null,
        currentPlan: executionPlan,
        opportunityId: entry.opportunityId,
        symbol,
        marketType
      });
      auditOpportunityProgress(trackedResult, {
        source: `radar_${phase}_progress`,
        symbol,
        opportunityStage: executionPlan.state,
        timestamp: Date.now()
      });

      if (executionPlan.state === 'INVALIDATED') {
        await Radar.updateOne({ _id: entry._id }, {
          status: 'CANCELLED',
          score100: radarScore,
          ...qualitySnapshot.fields,
          alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
          watcherState: executionPlan.state,
          nextAction: executionPlan.nextAction,
          keyLevel: executionPlan.levels?.keyLevel ?? null,
          invalidation: executionPlan.levels?.invalidation ?? null,
          executionMode: executionPlan.executionMode,
          positionSizeMultiplier: executionPlan.positionSizeMultiplier,
          scoutCandidate: executionPlan.scoutCandidate,
          ...handoff,
          executionPlan,
          lastCheckedAt: new Date(),
          reason: executionPlan.summary,
          triggerReason: 'THESIS_INVALIDATED',
          data: buildQualityData(entry.data || {}, executionPlan, handoff, qualitySnapshot.quality)
        });
        logger.info(`[RADAR] ${entry.symbol} cancelado: ${executionPlan.summary}`);
        return;
      }

      const triggerSignal = executionPlan.direction !== 'NO_TRADE'
        ? executionPlan.direction
        : normalizeRadarSignal(result.rawSignal || result.signal || entry.signal);
      const microTrigger = detectRegimeMicroTrigger(klines5m, triggerSignal, {
        result,
        executionPlan
      });
      const hybridDecision = buildHybridTriggerDecision(result, entry, {
        phase,
        microTrigger,
        marketType,
        alphaEntryScore: getAlphaEntryScore(),
        executionPlan
      });
      result.hybridTrigger = hybridDecision;
      if (phase === TRIGGER_PHASE && !hybridDecision.allowed) {
        recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: false, analysis: result, executionPlan });
      }
      if (phase === TRIGGER_PHASE) {
        await Radar.updateOne({ _id: entry._id }, { lastTriggerCandleCloseTime: triggerCandleCloseTime });
      }

      // 3. Verificar se virou executavel
      if (hybridDecision.allowed) {
        const executionPlanPatch = useFrozen15mThesis && hasFrozen15mThesis(frozen15mThesis)
          ? buildFrozen15mExecutionSignal({ analysis: result, thesis: frozen15mThesis, executionPlan, hybridTrigger: hybridDecision })
          : applyRegimeExecutionPlanToSignal({
              analysis: result,
              executionPlan,
              hybridTrigger: hybridDecision,
              preferredSignal: hybridDecision.signal,
              klines5m,
              klines1m
            });
        result = {
          ...executionPlanPatch.signal,
          executionMode: hybridDecision.executionMode,
          positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
          scoutPlan: executionPlan.scout || null,
          regimeExecutionPlan: executionPlanPatch.plan
        };
        const triggerQualitySnapshot = buildQualitySnapshot(result, executionPlanPatch.plan || executionPlan, symbol, marketType);
        result.opportunityQuality = triggerQualitySnapshot.quality;
        const triggerQualityGate = evaluateQualityExecutionGate(
          triggerQualitySnapshot.quality,
          hybridDecision.executionMode
        );
        if (!triggerQualityGate.allowed) {
          recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: false, analysis: result, executionPlan: executionPlanPatch.plan || executionPlan });
          recordSignal(result, {
            source: 'radar_trigger_quality_gate',
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: 'OPPORTUNITY_QUALITY_GATE',
            executionOutcome: 'QUALITY_GATE_BLOCKED',
            executionReason: triggerQualitySnapshot.quality.action
          });
          const gatedPlan = applyQualityToPlan(executionPlanPatch.plan || executionPlan, triggerQualitySnapshot.quality);
          await Radar.updateOne({ _id: entry._id }, {
            score100: radarScore,
            ...triggerQualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            marketType,
            signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
            phase: 'TRIGGER',
            triggerScore: hybridDecision.triggerScore,
            triggerReason: 'OPPORTUNITY_QUALITY_GATE',
            executionMode: 'WATCH',
            positionSizeMultiplier: 0,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            watcherState: triggerQualitySnapshot.quality.recommendedState || 'WAIT_ACCEPTANCE',
            nextAction: triggerQualitySnapshot.quality.action,
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionPlan: gatedPlan,
            lastCheckedAt: new Date(),
            lastTriggeredAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: triggerQualitySnapshot.quality.action,
            data: buildQualityData(entry.data || {}, gatedPlan, handoff, triggerQualitySnapshot.quality, { marketType })
          });
          logger.info(`[RADAR] ${symbol} bloqueado pelo Quality Gate: ${triggerQualitySnapshot.quality.action}`);
          return;
        }
        recordRadarTriggerObservation({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed: true, analysis: result, executionPlan: executionPlanPatch.plan || executionPlan });
        logger.info(`[RADAR] Gatilho ${phase} confirmado em ${symbol}. Modo=${hybridDecision.executionMode} Score=${hybridDecision.score} Trigger=${hybridDecision.triggerScore}.`);

        if (marketType === 'spot') {
          recordSignal(result, {
            source: 'radar_spot_trigger_ready',
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: 'PUBLIC_SPOT_EXECUTION_NOT_ENABLED',
            executionOutcome: 'SPOT_READY_NOT_EXECUTED',
            executionReason: 'Gatilho confirmado no Spot. Execucao publica real ainda precisa do executor spot por usuario.'
          });
          await Radar.updateOne({ _id: entry._id }, {
            score100: radarScore,
            ...triggerQualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            marketType,
            signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
            phase: 'TRIGGER',
            triggerScore: hybridDecision.triggerScore,
            triggerReason: 'SPOT_READY_NOT_EXECUTED',
            executionMode: hybridDecision.executionMode,
            positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            watcherState: executionPlan.state,
            nextAction: 'Gatilho Spot confirmado. Execucao real publica aguardando executor spot por usuario.',
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionPlan,
            lastCheckedAt: new Date(),
            lastTriggeredAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: 'Gatilho confirmado no Spot. Ainda nao abriu ordem real porque a execucao publica precisa do Risk Guard isolado por usuario.',
            data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality, { marketType })
          });
          return;
        }

        const botStatus = await Settings.findOne({ key: 'bot_active' });
        const isBotActive = !isObservationOnly() && botStatus?.value === true;

        if (isBotActive) {
          const riskConfig = riskGuard.getConfig();
          const maxSimultaneous = parseInt(riskConfig.maxConcurrentTrades || '3');
          let activeCount = 0;
          try {
            activeCount = await Trade.countDocuments({
              mode: 'REAL',
              status: { $in: ['PENDING', 'OPEN'] },
              isManual: { $ne: true }
            });
          } catch (e) {
            logger.warn(`[RADAR] Erro ao checar posicoes: ${e.message}`);
          }

          if (activeCount < maxSimultaneous) {
            result = authorizeTriggeredExecution(result, hybridDecision, executionPlan);
            const autoSignalContract = buildAutoSignalExecutionContract(result, {
              market: marketType,
              generatedAt: new Date().toISOString()
            });
            if (!autoSignalContract.allowed) {
              recordSignal(result, {
                source: 'radar_trigger_execution_blocked',
                decisionStatus: 'EXECUTION_BLOCKED',
                rejectionReason: autoSignalContract.reason,
                executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
                executionReason: 'Execucao bloqueada: o gatilho nao passou pelo contrato dos Sinais Automaticos.'
              });
              await Radar.updateOne({ _id: entry._id }, {
                score100: radarScore,
                ...triggerQualitySnapshot.fields,
                alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                phase: 'TRIGGER',
                triggerScore: hybridDecision.triggerScore,
                triggerReason: autoSignalContract.reason,
                executionMode: 'WATCH',
                positionSizeMultiplier: 0,
                scoutCandidate: executionPlan.scoutCandidate,
                ...handoff,
                watcherState: 'WAIT_ACCEPTANCE',
                nextAction: 'Aguardar: o gatilho ainda nao passou pelo contrato dos Sinais Automaticos.',
                keyLevel: executionPlan.levels?.keyLevel ?? null,
                invalidation: executionPlan.levels?.invalidation ?? null,
                executionPlan,
                lastCheckedAt: new Date(),
                lastTriggeredAt: new Date(),
                expiresAt: getRadarExpiresAt(),
                reason: 'Bloqueado antes da execucao: sem contrato valido de Sinal Automatico.',
                data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
              });
              logger.warn(`[RADAR] Execucao bloqueada para ${symbol}: nao passou pelo contrato dos Sinais Automaticos (${autoSignalContract.reason}).`);
              return;
            }

            const executionSignal = autoSignalContract.signal;
            if (isFuturesMarket(marketType) && isFutures15m5mShadowOnlyEnabled()) {
              recordSignal(executionSignal, {
                source: 'radar_trigger_15m_5m_shadow_live',
                decisionStatus: 'SHADOW_TRIGGER_CONFIRMED',
                executionOutcome: 'SHADOW_5M_TRIGGER_CONFIRMED',
                executionReason: 'Shadow live: gatilho 5m confirmado para tese 15m congelada; nenhuma ordem enviada.'
              });
              await Radar.updateOne({ _id: entry._id }, {
                watcherState: 'SHADOW_TRIGGER_CONFIRMED',
                triggerReason: 'NEXUS_FUTURES_15M_5M_SHADOW_ONLY',
                nextAction: 'Shadow registrado; nenhuma ordem real foi enviada.',
                lastCheckedAt: new Date(),
                expiresAt: getRadarExpiresAt()
              });
              return;
            }
            logger.info(`[RADAR] Executando trade automatica via Sinais Automaticos para ${symbol} (Modo: ${hybridDecision.executionMode}, Score: ${result.score100 ?? result.confidenceScore})`);
            const execution = await binanceExecutor.executeTrade(executionSignal);

            if (execution?.success) {
              recordSignal(executionSignal, {
                source: 'radar_trigger_executed',
                decisionStatus: 'EXECUTED',
                executionOutcome: 'EXECUTED',
                orderId: execution.orderId,
                exchangeSource: execution.exchange || executionSignal.exchangeSource || null,
                marketType: execution.marketType || executionSignal.marketType || null,
                executionReason: execution.mode ? `Ordem aceita (${execution.mode}).` : 'Ordem aceita.',
                executionMode: hybridDecision.executionMode,
                positionSizeMultiplier: hybridDecision.positionSizeMultiplier
              });
              await Radar.updateOne({ _id: entry._id }, {
                status: 'EXECUTED',
                score100: radarScore,
                ...triggerQualitySnapshot.fields,
                alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                phase: 'TRIGGER',
                triggerScore: hybridDecision.triggerScore,
                triggerReason: hybridDecision.reason,
                executionMode: hybridDecision.executionMode,
                positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
                scoutCandidate: executionPlan.scoutCandidate,
                ...handoff,
                watcherState: executionPlan.state,
                nextAction: executionPlan.nextAction,
                keyLevel: executionPlan.levels?.keyLevel ?? null,
                invalidation: executionPlan.levels?.invalidation ?? null,
                executionPlan,
                lastCheckedAt: new Date(),
                lastTriggeredAt: new Date(),
                reason: 'Executado pelo Nexus apos gatilho hibrido confirmado.',
                data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
              });
            } else {
              logger.warn(`[RADAR] Execucao nao abriu ordem para ${symbol}: ${execution?.reason || execution?.error || 'UNKNOWN'}`);
              await Radar.updateOne({ _id: entry._id }, {
                score100: radarScore,
                ...triggerQualitySnapshot.fields,
                alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
                phase: phase === TRIGGER_PHASE ? 'TRIGGER' : 'WATCHER',
                triggerScore: hybridDecision.triggerScore,
                triggerReason: execution?.reason || execution?.error || hybridDecision.reason,
                executionMode: hybridDecision.executionMode,
                positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
                scoutCandidate: executionPlan.scoutCandidate,
                ...handoff,
                watcherState: executionPlan.state,
                nextAction: executionPlan.nextAction,
                keyLevel: executionPlan.levels?.keyLevel ?? null,
                invalidation: executionPlan.levels?.invalidation ?? null,
                executionPlan,
                lastCheckedAt: new Date(),
                expiresAt: getRadarExpiresAt(),
                reason: execution?.reason || execution?.error || result.aiResult?.reason || 'Execucao bloqueada pelo executor.',
                data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
              });
            }
          } else {
            logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o limite de ${maxSimultaneous} trades esta cheio.`);
            await Radar.updateOne({ _id: entry._id }, {
              score100: radarScore,
              ...triggerQualitySnapshot.fields,
              alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
              phase: 'TRIGGER',
              triggerScore: hybridDecision.triggerScore,
              triggerReason: 'MAX_CONCURRENT_TRADES_REACHED',
              executionMode: hybridDecision.executionMode,
              positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
              scoutCandidate: executionPlan.scoutCandidate,
              ...handoff,
              watcherState: executionPlan.state,
              nextAction: executionPlan.nextAction,
              keyLevel: executionPlan.levels?.keyLevel ?? null,
              invalidation: executionPlan.levels?.invalidation ?? null,
              executionPlan,
              lastCheckedAt: new Date(),
              lastTriggeredAt: new Date(),
              expiresAt: getRadarExpiresAt(),
              reason: `Gatilho confirmado, mas limite de ${maxSimultaneous} trades cheio.`,
              data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
            });
          }
        } else {
          logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o Nexus esta desligado.`);
          await Radar.updateOne({ _id: entry._id }, {
            score100: radarScore,
            ...triggerQualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            phase: 'TRIGGER',
            triggerScore: hybridDecision.triggerScore,
            triggerReason: 'BOT_INACTIVE',
            executionMode: hybridDecision.executionMode,
            positionSizeMultiplier: hybridDecision.positionSizeMultiplier,
            scoutCandidate: executionPlan.scoutCandidate,
            ...handoff,
            watcherState: executionPlan.state,
            nextAction: executionPlan.nextAction,
            keyLevel: executionPlan.levels?.keyLevel ?? null,
            invalidation: executionPlan.levels?.invalidation ?? null,
            executionPlan,
            lastCheckedAt: new Date(),
            lastTriggeredAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: 'Gatilho confirmado, mas Nexus esta desligado.',
            data: buildQualityData(entry.data || {}, executionPlan, handoff, triggerQualitySnapshot.quality)
          });
        }
      } else {
        const updatedScore = radarScore;
        const radarMinScore = getAdaptiveRadarMinScore(result, getAlphaEntryScore(), entry);

        if (updatedScore < radarMinScore) {
          const weakSince = entry.scoreWeakSince || new Date();
          const weakChecks = Number(entry.scoreWeakChecks || 0) + 1;
          const weakAgeMs = Date.now() - new Date(weakSince).getTime();
          const weakPlan = buildScoreRecoveryPlan(executionPlan, {
            updatedScore,
            radarMinScore,
            weakChecks,
            weakSince
          });
          const scoreDropGrace = getAdaptiveScoreDropGrace(weakPlan, result, entry);
          const weakHandoff = buildRegimeHandoff(result, weakPlan);

          if (weakChecks >= scoreDropGrace.checks && weakAgeMs >= scoreDropGrace.ms) {
            await Radar.updateOne({ _id: entry._id }, {
              status: 'EXPIRED',
              score100: updatedScore,
              ...qualitySnapshot.fields,
              alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
              phase: 'WATCHER',
              scoreWeakChecks: weakChecks,
              scoreWeakSince: weakSince,
              lastWeakReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED',
              watcherState: weakPlan.state,
              nextAction: weakPlan.nextAction,
              keyLevel: weakPlan.levels?.keyLevel ?? null,
              invalidation: weakPlan.levels?.invalidation ?? null,
              executionMode: 'WATCH',
              positionSizeMultiplier: 0,
              scoutCandidate: weakPlan.scoutCandidate,
              ...weakHandoff,
              executionPlan: weakPlan,
              lastCheckedAt: new Date(),
              reason: weakPlan.summary,
              triggerReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE_EXPIRED',
              data: buildQualityData(entry.data || {}, weakPlan, weakHandoff, qualitySnapshot.quality, { scoreWeakChecks: weakChecks })
            });
            logger.info(`[RADAR] ${entry.symbol} expirado: score ficou abaixo do minimo ${radarMinScore} por ${weakChecks} checks.`);
            return;
          }

          await Radar.updateOne({ _id: entry._id }, {
            score100: updatedScore,
            ...qualitySnapshot.fields,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal || entry.signal),
            phase: 'WATCHER',
            scoreWeakChecks: weakChecks,
            scoreWeakSince: weakSince,
            lastWeakReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE',
            watcherState: weakPlan.state,
            nextAction: weakPlan.nextAction,
            keyLevel: weakPlan.levels?.keyLevel ?? null,
            invalidation: weakPlan.levels?.invalidation ?? null,
            executionMode: 'WATCH',
            positionSizeMultiplier: 0,
            scoutCandidate: weakPlan.scoutCandidate,
            ...weakHandoff,
            executionPlan: weakPlan,
            triggerScore: hybridDecision.triggerScore,
            triggerReason: 'SCORE_BELOW_RADAR_MINIMUM_GRACE',
            lastCheckedAt: new Date(),
            expiresAt: getRadarExpiresAt(),
            reason: weakPlan.summary,
            data: buildQualityData(entry.data || {}, weakPlan, weakHandoff, qualitySnapshot.quality, { scoreWeakChecks: weakChecks })
          });
          logger.info(`[RADAR] ${entry.symbol} mantido em observacao: score ${updatedScore} abaixo do minimo ${radarMinScore} (${weakChecks}/${scoreDropGrace.checks}).`);
          return;
        }

        await Radar.updateOne({ _id: entry._id }, {
          score100: updatedScore,
          ...qualitySnapshot.fields,
          alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
          signal: executionPlan.direction !== 'NO_TRADE' ? executionPlan.direction : normalizeRadarSignal(result.rawSignal || result.signal),
          phase: executionPlan.readyToExecute || executionPlan.scoutReady || phase === TRIGGER_PHASE ? 'TRIGGER' : 'WATCHER',
          scoreWeakChecks: 0,
          scoreWeakSince: null,
          lastWeakReason: '',
          triggerScore: hybridDecision.triggerScore,
          triggerReason: hybridDecision.reason,
          watcherState: executionPlan.state,
          nextAction: executionPlan.nextAction,
          keyLevel: executionPlan.levels?.keyLevel ?? null,
          invalidation: executionPlan.levels?.invalidation ?? null,
          executionMode: executionPlan.executionMode,
          positionSizeMultiplier: executionPlan.positionSizeMultiplier,
          scoutCandidate: executionPlan.scoutCandidate,
          ...handoff,
          executionPlan,
          lastCheckedAt: new Date(),
          expiresAt: getRadarExpiresAt(),
          reason: executionPlan.summary || (phase === TRIGGER_PHASE
            ? hybridDecision.reason
            : result.aiResult?.reason || result.noTradeReason || entry.reason),
          data: buildQualityData(entry.data || {}, executionPlan, handoff, qualitySnapshot.quality)
        });
      }
    } catch (err) {
      logger.error(`[RADAR] Erro ao processar entrada do radar para ${entry.symbol}: ${err.message}`, {
        symbol: entry.symbol,
        stack: err.stack,
      });
    }
  }

  async removeAsset(symbol, { exchange: exchangeId = 'binance', marketType = 'futures' } = {}) {
    await Radar.deleteOne(buildRadarIdentity({ exchange: exchangeId, symbol, marketType }));
    logger.info(`[RADAR] Ativo ${symbol} removido pelo usuario.`);
  }

  async getActive() {
    return await Radar.find({ status: 'MONITORING', expiresAt: { $gt: new Date() } }).sort({ qualityScore: -1, score100: -1, createdAt: -1 });
  }
}

export const radarService = new RadarService();

function normalizeRadarSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function getRadarVolume24h(analysis = {}) {
  const value = Number(analysis.asset?.volume24h ?? analysis.ticker?.quoteVolume ?? analysis.volume24h ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function getRadarChange24h(analysis = {}) {
  const value = Number(analysis.asset?.change24h ?? analysis.ticker?.priceChangePercent ?? analysis.change24h ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function promoteEarlyMoveForRadar(analysis = {}, existingEntry = null) {
  const currentSignal = normalizeRadarSignal(analysis.rawSignal || analysis.signal);
  const earlyMove = analysis.earlyMove || {};
  const movementLifecycle = analysis.movementLifecycle || {};
  const earlyDirection = normalizeRadarSignal(earlyMove.direction);
  const earlyScore = Number(earlyMove.score || 0);
  const lifecycleDirection = normalizeRadarSignal(movementLifecycle.direction);
  const lifecycleScores = movementLifecycle.scores || {};
  const lifecycleScore = Math.max(
    Number(lifecycleScores.ignitionScore || 0),
    Number(lifecycleScores.continuationEntryScore || 0),
    Number(lifecycleScores.reversalFormationScore || 0),
    Number(lifecycleScores.compressionScore || 0) * 0.85
  );
  const shouldWatch = earlyMove.shouldWatch === true || earlyMove.scoutBias === true;
  const lifecycleShouldWatch = movementLifecycle.shouldWatch === true || movementLifecycle.allowsScout === true;
  const earlyCandidate = shouldWatch && earlyScore >= 72 && (earlyDirection === 'LONG' || earlyDirection === 'SHORT');
  const lifecycleCandidate = lifecycleShouldWatch &&
    lifecycleScore >= 62 &&
    (lifecycleDirection === 'LONG' || lifecycleDirection === 'SHORT') &&
    movementLifecycle.blocksChase !== true;
  if (!earlyCandidate && !lifecycleCandidate) {
    return analysis;
  }

  const route = getAnalysisRouteKey(analysis, analysis.executionPlan || existingEntry?.executionPlan || existingEntry?.data?.executionPlan);
  const lifecyclePhase = String(movementLifecycle.phase || '').toUpperCase();
  if (route === 'REVERSAL' && lifecyclePhase !== 'REVERSAL_WATCH') return analysis;
  if (route === 'RANGE' && Math.max(earlyScore, lifecycleScore) < 82) return analysis;
  const useLifecycle = lifecycleCandidate && lifecycleScore >= earlyScore;
  const promotionDirection = useLifecycle ? lifecycleDirection : earlyDirection;
  const promotionScore = useLifecycle ? lifecycleScore : earlyScore;
  const promotionReason = useLifecycle ? 'MOVEMENT_LIFECYCLE_RADAR_PROMOTION' : 'EARLY_MOVE_RADAR_PROMOTION';
  const promotionReasons = useLifecycle ? (movementLifecycle.reasons || []) : (earlyMove.reasons || []);

  const baseScore = Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0;
  const directionalScore = Number(analysis.directionalScores?.selected || analysis.scoreComponents?.directionalEdge || 0) || 0;
  const routeFloor = route === 'SQUEEZE' ? 52 : route === 'BREAKOUT' ? 54 : 52;
  const routeCap = route === 'TREND' ? 58 : route === 'SQUEEZE' ? 56 : 60;
  const promotedScore = Math.max(
    baseScore,
    routeFloor,
    Math.min(routeCap, Math.max(Math.round(promotionScore * 0.68), Math.round(directionalScore)))
  );

  if (currentSignal !== 'NO_TRADE' && baseScore >= promotedScore) return analysis;

  const existingWarnings = Array.isArray(analysis.executionWarnings) ? analysis.executionWarnings : [];
  const setupType = analysis.setupType && analysis.setupType !== 'NO_TRADE'
    ? analysis.setupType
    : lifecyclePhase === 'REVERSAL_WATCH'
      ? promotionDirection === 'LONG'
        ? 'LONG_REVERSAL'
        : 'SHORT_REVERSAL'
      : promotionDirection === 'LONG'
        ? 'LONG_CONTINUATION'
        : 'SHORT_CONTINUATION';
  const tradeContext = analysis.tradeContext?.tradeType && analysis.tradeContext.tradeType !== 'NO_TRADE'
    ? analysis.tradeContext
    : {
        version: 'radar-early-move-v1',
        signal: promotionDirection,
        tradeType: setupType,
        label: lifecyclePhase === 'REVERSAL_WATCH'
          ? promotionDirection === 'LONG'
            ? 'Virada de alta em formacao'
            : 'Virada de baixa em formacao'
          : promotionDirection === 'LONG'
            ? 'Continuidade de alta nascendo'
            : 'Continuidade de queda nascendo',
        marketContext: lifecyclePhase === 'REVERSAL_WATCH' ? 'REVERSAL' : route === 'SQUEEZE' ? 'SQUEEZE' : 'TREND',
        managementProfile: 'scout',
        invalidatesIf: [],
        normalNoise: [],
        confidence: Math.round(promotionScore)
      };
  const currentTiming = Number(analysis.executionQuality?.timingScore || analysis.scoreComponents?.executionTiming || 0) || 0;
  const promotedTiming = route === 'SQUEEZE' ? 45 : 48;
  const executionQuality = {
    ...(analysis.executionQuality || {}),
    timingScore: Math.max(currentTiming, promotedTiming),
    warnings: [
      ...new Set([
        ...((analysis.executionQuality?.warnings || []).filter(Boolean)),
        promotionReason
      ])
    ]
  };
  const scoreComponents = {
    ...(analysis.scoreComponents || {}),
    executionTiming: Math.max(Number(analysis.scoreComponents?.executionTiming || 0) || 0, executionQuality.timingScore),
    finalConfidence: promotedScore
  };

  return {
    ...analysis,
    rawSignal: promotionDirection,
    signal: promotionDirection === 'LONG' ? 'Long' : 'Short',
    confidenceScore: promotedScore,
    score100: promotedScore,
    signalStage: ['ENTRY', 'EXECUTABLE', 'SETUP', 'WATCHING'].includes(String(analysis.signalStage || '').toUpperCase())
      ? analysis.signalStage
      : 'WATCHING',
    isExecutable: false,
    setupType,
    rawSetupType: analysis.rawSetupType || 'CONTINUATION',
    tradeContext,
    executionQuality,
    scoreComponents,
    entryTiming: analysis.entryTiming?.available === true
      ? analysis.entryTiming
      : {
          version: 'radar-early-move-v1',
          available: true,
          phase: 'EARLY_CONTINUATION_SCOUT',
          action: 'SCOUT_ALLOWED',
          blocked: false,
          blockers: [],
          warnings: [promotionReason],
          reasons: promotionReasons,
          sizeMultiplierCap: 0.15
        },
    executionWarnings: [
      ...new Set([
        ...existingWarnings,
        promotionReason,
        useLifecycle
          ? 'Ciclo do movimento: Radar vai observar a tese viva sem perseguir movimento esticado.'
          : 'Movimento nascendo: Radar vai observar para scout pequeno se aparecer gatilho real.'
      ])
    ],
    radarPromotion: {
      type: useLifecycle ? 'MOVEMENT_LIFECYCLE' : 'EARLY_MOVE',
      route,
      direction: promotionDirection,
      originalSignal: currentSignal,
      originalScore: baseScore,
      promotedScore,
      earlyScore,
      lifecycleScore,
      lifecyclePhase: movementLifecycle.phase || null,
      reasons: promotionReasons
    }
  };
}

function getAnalysisRouteKey(analysis = {}, executionPlan = null) {
  const tradeType = String(analysis.tradeContext?.tradeType || executionPlan?.tradeContext?.tradeType || '').toUpperCase();
  if (/CONTINUATION|PULLBACK|REJECTION/.test(tradeType)) return 'TREND';
  if (/REVERSAL/.test(tradeType)) return 'REVERSAL';
  if (/BREAKOUT|BREAKDOWN/.test(tradeType)) return 'BREAKOUT';
  if (/SQUEEZE/.test(tradeType)) return 'SQUEEZE';
  if (/RANGE/.test(tradeType)) return 'RANGE';

  const value = [
    analysis.marketRegime?.dominantRegime,
    analysis.marketRegime?.action,
    analysis.marketRegime?.executionPolicy?.suggestedRouter,
    executionPlan?.thesis?.dominantRegime,
    executionPlan?.route?.key,
    executionPlan?.route?.router,
    analysis.setupType,
    analysis.rawSetupType
  ].filter(Boolean).join(' ').toUpperCase();

  if (/TREND|CONTINUATION|PULLBACK/.test(value)) return 'TREND';
  if (/REVERSAL|REVERSION/.test(value)) return 'REVERSAL';
  if (/BREAKOUT|BREAKDOWN/.test(value)) return 'BREAKOUT';
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(value)) return 'SQUEEZE';
  if (/RANGE|SIDEWAYS/.test(value)) return 'RANGE';
  return 'UNKNOWN';
}

function getAdaptiveRadarMinScore(analysis = {}, alphaEntryScore, existingEntry = null) {
  const base = getRadarMinScore(alphaEntryScore);
  const route = getAnalysisRouteKey(analysis, analysis.executionPlan || existingEntry?.executionPlan || existingEntry?.data?.executionPlan);
  const candidateContext = analysis.prefilterScoutCandidate === true ||
    analysis.earlyMove?.shouldWatch === true ||
    analysis.earlyMove?.scoutBias === true ||
    analysis.movementLifecycle?.shouldWatch === true ||
    analysis.movementLifecycle?.allowsScout === true ||
    analysis.nexusAgentsShadow?.final?.radarMode === 'PRE_MOVEMENT' ||
    analysis.nexusAgentsShadow?.final?.sendToRadar === true ||
    analysis.executionPlan?.candidateReady === true ||
    analysis.executionPlan?.scoutCandidate?.ready === true ||
    existingEntry?.scoutCandidate?.ready === true;

  if (route === 'SQUEEZE') return Math.min(base, 42);
  if (route === 'TREND') return Math.min(base, candidateContext ? 45 : 48);
  if (route === 'BREAKOUT') return Math.min(base, candidateContext ? 46 : 48);
  if (route === 'REVERSAL') {
    const isFormingReversal = analysis.marketRegime?.action === 'WATCH_REVERSAL_FORMING' ||
      analysis.prefilterReversalCandidate === true ||
      /REVERSAL_FORMING/.test(String(analysis.radarPromotion?.type || ''));
    return isFormingReversal ? Math.min(base, 55) : Math.max(base, 55);
  }
  return base;
}

function buildRegimeHandoff(analysis = {}, executionPlan = {}) {
  const marketRegime = analysis.marketRegime || {};
  const policy = marketRegime.executionPolicy || {};
  return {
    dominantRegime: marketRegime.dominantRegime || executionPlan?.thesis?.dominantRegime || '',
    regimeAction: marketRegime.action || executionPlan?.thesis?.regimeAction || '',
    suggestedRouter: policy.suggestedRouter || executionPlan?.route?.router || '',
    routeLabel: executionPlan?.route?.label || ''
  };
}

function getRadarObservedPrice(analysis = {}) {
  const price = Number(
    analysis.analysisPrice ??
    analysis.price ??
    analysis.entryPrice ??
    analysis.ticker?.lastPrice ??
    0
  );
  return Number.isFinite(price) && price > 0 ? price : null;
}

function getRadarTrackingScore(analysis = {}, executionPlan = {}, fallback = 0) {
  const genericScore = Number(analysis.score100 ?? analysis.confidenceScore ?? fallback) || 0;
  const observationScore = Number(analysis.radarObservation?.score || 0) || 0;
  const routeScore = Number(executionPlan?.routeEvidence?.opportunityScore || executionPlan?.score || 0) || 0;
  return Math.max(genericScore, observationScore, routeScore);
}

function buildQualitySnapshot(analysis = {}, executionPlan = {}, symbol = '', marketType = 'futures') {
  const opportunityQuality = rankOpportunityQuality({
    analysis,
    executionPlan,
    symbol: symbol || analysis.symbol || analysis.asset?.symbol,
    marketType
  });
  return {
    quality: opportunityQuality,
    fields: buildOpportunityQualityFields(opportunityQuality)
  };
}

function getStoredQualityScore(entry = {}) {
  const qualityScore = Number(
    entry.qualityScore ??
    entry.opportunityQuality?.score ??
    entry.data?.opportunityQuality?.score ??
    entry.score100 ??
    0
  );
  return Number.isFinite(qualityScore) ? qualityScore : 0;
}

function getStoredQualityStage(entry = {}) {
  return String(
    entry.qualityStage ||
    entry.opportunityQuality?.stage ||
    entry.data?.opportunityQuality?.stage ||
    ''
  ).toUpperCase();
}

function buildQualityData(data = {}, executionPlan = {}, handoff = {}, opportunityQuality = null, extra = {}) {
  return {
    ...(data || {}),
    ...extra,
    executionPlan,
    regimeHandoff: handoff,
    opportunityQuality
  };
}

function applyQualityToPlan(executionPlan = {}, opportunityQuality = {}) {
  if (!opportunityQuality || opportunityQuality.executionAllowed) return executionPlan;
  const scoutGate = evaluateQualityExecutionGate(opportunityQuality, 'SCOUT');
  const planIsScout = executionPlan.scoutReady === true || executionPlan.executionMode === 'SCOUT';
  if (planIsScout && scoutGate.allowed) {
    return {
      ...executionPlan,
      readyToExecute: false,
      scoutReady: true,
      state: executionPlan.state || 'SCOUT_READY',
      stateLabel: translateDecisionReason(executionPlan.state || 'SCOUT_READY'),
      executionMode: 'SCOUT',
      positionSizeMultiplier: Number(executionPlan.positionSizeMultiplier || executionPlan.scout?.sizeMultiplier || DEFAULT_SCOUT_SIZE_MULTIPLIER),
      checks: {
        ...(executionPlan.checks || {}),
        opportunityQualityGate: true,
        opportunityQualityGateMode: 'SCOUT',
        opportunityQualityStage: opportunityQuality.stage,
        opportunityQualityScore: opportunityQuality.score
      }
    };
  }
  return {
    ...executionPlan,
    readyToExecute: false,
    scoutReady: false,
    state: opportunityQuality.recommendedState || executionPlan.state || 'WATCHING',
    stateLabel: translateDecisionReason(opportunityQuality.recommendedState || executionPlan.state || 'WATCHING'),
    executionMode: opportunityQuality.recommendedExecutionMode || 'WATCH',
    positionSizeMultiplier: 0,
    nextAction: opportunityQuality.action || executionPlan.nextAction,
    summary: opportunityQuality.action || executionPlan.summary,
    checks: {
      ...(executionPlan.checks || {}),
      opportunityQualityGate: false,
      opportunityQualityStage: opportunityQuality.stage,
      opportunityQualityScore: opportunityQuality.score
    },
    reasons: [
      ...new Set([
        ...(executionPlan.reasons || []),
        'OPPORTUNITY_QUALITY_GATE'
      ])
    ]
  };
}

function getAlphaEntryScore() {
  const value = Number(riskGuard.getConfig()?.MIN_SCORE_ENTRY);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_ALPHA_ENTRY_SCORE;
}

function getRadarMinScore(alphaEntryScore) {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.RADAR_MIN_SCORE ?? config.MIN_RADAR_SCORE);
  if (Number.isFinite(configured) && configured > 0) return configured;

  if (Number(alphaEntryScore) <= DEFAULT_RADAR_MIN_SCORE) return Math.max(1, Number(alphaEntryScore) - 1);
  return DEFAULT_RADAR_MIN_SCORE;
}

function getScoutCandidateMinScore() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.SCOUT_CANDIDATE_MIN_SCORE ?? config.NEXUS_SCOUT_CANDIDATE_MIN_SCORE);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_SCOUT_CANDIDATE_MIN_SCORE;
}

function getScoutMinScore() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.SCOUT_MIN_SCORE ?? config.NEXUS_SCOUT_MIN_SCORE);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_SCOUT_MIN_SCORE;
}

function getMicroScoutMinScore() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.MICRO_SCOUT_MIN_SCORE ?? config.NEXUS_MICRO_SCOUT_MIN_SCORE);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_MICRO_SCOUT_MIN_SCORE;
}

function getScoutSizeMultiplier() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.SCOUT_SIZE_MULTIPLIER ?? config.NEXUS_SCOUT_SIZE_MULTIPLIER);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_SCOUT_SIZE_MULTIPLIER;
  return Math.min(0.5, Math.max(0.1, configured));
}

function getMicroScoutSizeMultiplier() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.MICRO_SCOUT_SIZE_MULTIPLIER ?? config.NEXUS_MICRO_SCOUT_SIZE_MULTIPLIER);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_MICRO_SCOUT_SIZE_MULTIPLIER;
  return Math.min(0.25, Math.max(0.1, configured));
}

function getMaxRadarSlots() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.RADAR_MAX_SLOTS ?? config.MAX_RADAR_SLOTS);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_MAX_RADAR_SLOTS;
  return Math.max(1, Math.min(50, Math.round(configured)));
}

async function expireStaleRadarEntries(queryFilter) {
  const now = new Date();
  await Radar.updateMany(
    { ...queryFilter, expiresAt: { $lte: now } },
    {
      status: 'EXPIRED',
      reason: 'Tempo maximo no Radar expirou.',
      watcherState: 'EXPIRED',
      nextAction: 'Removido do Radar: oportunidade ficou antiga.',
      lastCheckedAt: now,
      triggerReason: 'RADAR_TTL_EXPIRED'
    }
  );
}

async function pruneExcessRadarSlots(queryFilter) {
  const maxRadarSlots = getMaxRadarSlots();
  const entries = await Radar.find(queryFilter)
    .select('_id symbol score100 qualityScore qualityStage opportunityQuality watcherState executionMode executionPlan scoutCandidate data phase updatedAt createdAt')
    .sort({ qualityScore: -1, score100: -1, updatedAt: -1, createdAt: -1 });

  if (entries.length <= maxRadarSlots) return;

  const priority = entries
    .filter(isPriorityTriggerEntry)
    .sort((a, b) => getTriggerPriorityScore(b) - getTriggerPriorityScore(a));
  const regular = entries
    .filter(entry => !isPriorityTriggerEntry(entry))
    .sort((a, b) => getStoredQualityScore(b) - getStoredQualityScore(a));
  const keep = [
    ...priority.slice(0, maxRadarSlots),
    ...regular.slice(0, Math.max(0, maxRadarSlots - Math.min(priority.length, maxRadarSlots)))
  ].slice(0, maxRadarSlots);
  const keepIds = new Set(keep.map(entry => String(entry._id)));
  const removeIds = entries
    .filter(entry => !keepIds.has(String(entry._id)))
    .map(entry => entry._id);

  if (removeIds.length === 0) return;

  await Radar.updateMany(
    { _id: { $in: removeIds }, status: 'MONITORING' },
    {
      status: 'EXPIRED',
      reason: `Radar acima do limite de ${maxRadarSlots} slots. Removido para manter trigger rapido.`,
      watcherState: 'EXPIRED',
      nextAction: 'Removido do Radar: prioridade operacional menor que os slots ativos.',
      lastCheckedAt: new Date(),
      triggerReason: 'RADAR_SLOT_PRUNED'
    }
  );
  logger.info(`[RADAR] ${removeIds.length} slots excedentes expirados para manter o Radar em ate ${maxRadarSlots} ativos.`);
}

async function getWatcherRadarEntries(queryFilter, maxWatcherAssets = getMaxRadarSlots()) {
  const maxRadarSlots = getMaxRadarSlots();
  const candidates = await Radar.find(queryFilter)
    .sort({ qualityScore: -1, score100: -1, updatedAt: -1, createdAt: -1 })
    .limit(Math.max(maxRadarSlots * 2, maxRadarSlots));

  return selectWatcherQueue(candidates, Math.min(maxRadarSlots, maxWatcherAssets), {
    isPriority: isPriorityTriggerEntry,
    isWaitPullback: isWaitPullbackEntry,
    priorityScore: getTriggerPriorityScore,
    qualityScore: getStoredQualityScore
  });
}

async function getPriorityTriggerRadarEntries(queryFilter, maxTriggerAssets) {
  const maxRadarSlots = getMaxRadarSlots();
  const candidates = await Radar.find(queryFilter)
    .sort({ qualityScore: -1, score100: -1, createdAt: -1 })
    .limit(Math.max(maxRadarSlots, maxTriggerAssets));

  const priority = candidates
    .filter(isPriorityTriggerEntry)
    .sort((a, b) => getTriggerPriorityScore(b) - getTriggerPriorityScore(a));
  const regular = candidates
    .filter(entry => !isPriorityTriggerEntry(entry))
    .sort((a, b) => getStoredQualityScore(b) - getStoredQualityScore(a));

  const selected = [];
  const seen = new Set();
  const add = entry => {
    const id = String(entry._id || entry.symbol);
    if (seen.has(id)) return;
    seen.add(id);
    selected.push(entry);
  };

  for (const entry of priority) {
    if (selected.length >= maxTriggerAssets) break;
    add(entry);
  }
  for (const entry of regular) {
    if (selected.length >= maxTriggerAssets) break;
    add(entry);
  }

  return selected;
}

function isPriorityTriggerEntry(entry = {}) {
  const data = entry.data || {};
  const plan = entry.executionPlan || data.executionPlan || {};
  const aiResult = data.aiResult || {};
  const entryTimingPhase = String(
    plan.entryTiming?.phase ||
    aiResult.entryTiming?.phase ||
    ''
  ).toUpperCase();
  const entryTimingTag = String(plan.entryTimingPresentation?.tag || plan.entryTiming?.presentation?.tag || aiResult.entryTiming?.presentation?.tag || '').toUpperCase();
  const planState = String(plan.state || '').toUpperCase();
  const watcherState = String(entry.watcherState || '').toUpperCase();
  const executionMode = String(entry.executionMode || plan.executionMode || '').toUpperCase();
  const qualityStage = getStoredQualityStage(entry);
  const reasonsText = [
    entry.triggerReason,
    entry.nextAction,
    entry.reason,
    ...(Array.isArray(plan.reasons) ? plan.reasons : []),
    ...(Array.isArray(aiResult.executionWarnings) ? aiResult.executionWarnings : []),
    aiResult.earlyMove?.phase,
    aiResult.discoveryLane,
    aiResult.source
  ].filter(Boolean).join(' ').toUpperCase();
  if (isWaitPullbackEntry(entry)) return false;

  return watcherState === 'SCOUT_READY' ||
    watcherState === 'READY_TO_EXECUTE' ||
    qualityStage === 'SINAL_FORTE' ||
    qualityStage === 'SETUP_BOM' ||
    planState === 'SCOUT_READY' ||
    planState === 'READY_TO_EXECUTE' ||
    executionMode === 'SCOUT' ||
    executionMode === 'FULL' ||
    plan.scoutReady === true ||
    plan.readyToExecute === true ||
    plan.scoutCandidate?.ready === true ||
    entry.scoutCandidate?.ready === true ||
    entryTimingPhase === 'IDEAL_PULLBACK_ENTRY' ||
    entryTimingTag === 'PULLBACK_READY' ||
    entryTimingPhase === 'EARLY_CONTINUATION_SCOUT' ||
    entryTimingTag === 'EARLY_CONTINUATION_SCOUT' ||
    /SQUEEZE_EXPANSION_STARTED|SQUEEZE_EXPANSION|EXPANSAO|FAST_DISCOVERY|SCANNER_FAST_DISCOVERY/.test(reasonsText);
}

function isWaitPullbackEntry(entry = {}) {
  const data = entry.data || {};
  const plan = entry.executionPlan || data.executionPlan || {};
  const aiResult = data.aiResult || {};
  const phase = String(plan.entryTiming?.phase || aiResult.entryTiming?.phase || '').toUpperCase();
  const action = String(plan.entryTiming?.action || aiResult.entryTiming?.action || '').toUpperCase();
  const tag = String(plan.entryTimingPresentation?.tag || plan.entryTiming?.presentation?.tag || aiResult.entryTiming?.presentation?.tag || '').toUpperCase();
  return action === 'WAIT_PULLBACK' ||
    /WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(`${phase} ${tag}`);
}

function getTriggerPriorityScore(entry = {}) {
  const data = entry.data || {};
  const plan = entry.executionPlan || data.executionPlan || {};
  const aiResult = data.aiResult || {};
  const entryTimingPhase = String(plan.entryTiming?.phase || aiResult.entryTiming?.phase || '').toUpperCase();
  const entryTimingAction = String(plan.entryTiming?.action || aiResult.entryTiming?.action || '').toUpperCase();
  const entryTimingTag = String(plan.entryTimingPresentation?.tag || plan.entryTiming?.presentation?.tag || aiResult.entryTiming?.presentation?.tag || '').toUpperCase();
  const text = [
    entry.watcherState,
    entry.executionMode,
    plan.state,
    plan.executionMode,
    aiResult.discoveryLane,
    aiResult.source,
    aiResult.earlyMove?.phase,
    ...(Array.isArray(plan.reasons) ? plan.reasons : [])
  ].filter(Boolean).join(' ').toUpperCase();
  const qualityStage = getStoredQualityStage(entry);
  let priority = Math.max(Number(entry.score100 || 0), getStoredQualityScore(entry));
  if (qualityStage === 'SINAL_FORTE') priority += 950;
  if (qualityStage === 'SETUP_BOM') priority += 650;
  if (qualityStage === 'AGUARDAR_ENTRADA') priority += 250;
  if (plan.readyToExecute === true || /READY_TO_EXECUTE|FULL/.test(text)) priority += 1000;
  if (plan.scoutReady === true || /SCOUT_READY|SCOUT/.test(text)) priority += 900;
  if (entryTimingPhase === 'IDEAL_PULLBACK_ENTRY' || entryTimingTag === 'PULLBACK_READY') priority += 920;
  if (entryTimingPhase === 'EARLY_CONTINUATION_SCOUT') priority += 780;
  if (entryTimingTag === 'EARLY_CONTINUATION_SCOUT') priority += 780;
  if (/SQUEEZE_EXPANSION_STARTED|SQUEEZE_EXPANSION|EXPANSAO/.test(text)) priority += 760;
  if (/FAST_DISCOVERY|SCANNER_FAST_DISCOVERY/.test(text)) priority += 650;
  if (plan.scoutCandidate?.ready === true || entry.scoutCandidate?.ready === true) priority += 500;
  if (entryTimingAction === 'WAIT_PULLBACK' || /WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(`${entryTimingPhase} ${entryTimingTag}`)) {
    priority -= 1000;
  }
  return priority;
}

function getMaxTriggerAssets() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.RADAR_TRIGGER_MAX_ASSETS ?? config.MAX_TRIGGER_ASSETS);
  const maxRadarSlots = getMaxRadarSlots();
  const value = Number.isFinite(configured) && configured > 0
    ? Math.round(configured)
    : DEFAULT_MAX_TRIGGER_ASSETS;
  return Math.max(1, Math.min(maxRadarSlots, value));
}

function getRadarTtlMs() {
  const config = riskGuard.getConfig() || {};
  const minutes = Number(config.RADAR_TTL_MINUTES ?? config.NEXUS_RADAR_TTL_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) return DEFAULT_RADAR_TTL_MS;
  return Math.max(30, Math.min(12 * 60, minutes)) * 60 * 1000;
}

function getRadarExpiresAt() {
  return new Date(Date.now() + getRadarTtlMs());
}

function getScoreDropGraceChecks() {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.RADAR_SCORE_DROP_GRACE_CHECKS ?? config.SCORE_DROP_GRACE_CHECKS);
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_SCORE_DROP_GRACE_CHECKS;
  return Math.max(1, Math.min(20, Math.round(configured)));
}

function getScoreDropGraceMs() {
  const config = riskGuard.getConfig() || {};
  const minutes = Number(config.RADAR_SCORE_DROP_GRACE_MINUTES ?? config.SCORE_DROP_GRACE_MINUTES);
  if (!Number.isFinite(minutes) || minutes <= 0) return DEFAULT_SCORE_DROP_GRACE_MS;
  return Math.max(15, Math.min(6 * 60, minutes)) * 60 * 1000;
}

function getAdaptiveScoreDropGrace(executionPlan = {}, analysis = {}, entry = {}) {
  const baseChecks = getScoreDropGraceChecks();
  const baseMs = getScoreDropGraceMs();
  const route = getAnalysisRouteKey(analysis, executionPlan);
  const state = String(executionPlan?.state || entry?.watcherState || '').toUpperCase();
  const candidateReady = executionPlan?.candidateReady === true ||
    executionPlan?.scoutCandidate?.ready === true ||
    entry?.scoutCandidate?.ready === true;
  const scoutReady = executionPlan?.scoutReady === true ||
    executionPlan?.executionMode === 'SCOUT' ||
    entry?.executionMode === 'SCOUT';

  if (route === 'SQUEEZE') {
    return {
      checks: Math.max(baseChecks, 12),
      ms: Math.max(baseMs, 4 * 60 * 60 * 1000)
    };
  }
  if (['TREND', 'BREAKOUT'].includes(route) || candidateReady || scoutReady || state === 'SCOUT_CANDIDATE') {
    return {
      checks: Math.max(baseChecks, 8),
      ms: Math.max(baseMs, 2 * 60 * 60 * 1000)
    };
  }
  return { checks: baseChecks, ms: baseMs };
}

async function findRecyclableRadarSlot(maxRadarSlots, marketType = null) {
  const filter = marketType
    ? { status: 'MONITORING', marketType: normalizeMarketType(marketType) }
    : { status: 'MONITORING' };
  const active = await Radar.find(filter)
    .sort({ qualityScore: 1, score100: 1, createdAt: 1 })
    .limit(Math.max(maxRadarSlots, 20));
  const weakestFirst = active
    .sort((a, b) => getStoredQualityScore(a) - getStoredQualityScore(b));
  return weakestFirst.find(entry => isStaleUnqualifiedRadarEntry(entry)) ||
    weakestFirst.find(entry => !isProtectedRadarEntry(entry)) ||
    null;
}

function isProtectedRadarEntry(entry = {}) {
  const state = String(entry.watcherState || entry.executionPlan?.state || '').toUpperCase();
  const mode = String(entry.executionMode || entry.executionPlan?.executionMode || '').toUpperCase();
  const phase = String(entry.phase || '').toUpperCase();
  const score = Number(entry.score100 || 0);
  const qualityScore = getStoredQualityScore(entry);
  const qualityStage = getStoredQualityStage(entry);
  const candidateReady = entry.scoutCandidate?.ready === true ||
    entry.executionPlan?.candidateReady === true ||
    entry.executionPlan?.scoutCandidate?.ready === true;
  if (qualityStage === 'SINAL_FORTE' || qualityStage === 'SETUP_BOM') return true;
  if (PROTECTED_RADAR_STATES.has(state)) return true;
  if (mode === 'SCOUT' || mode === 'FULL') return true;
  const hasActionableThesis = hasActionableRadarThesis(entry);
  if (phase === 'TRIGGER' && hasActionableThesis && Math.max(score, qualityScore) >= getScoutMinScore()) return true;
  if (candidateReady && hasActionableThesis && Math.max(score, qualityScore) >= getMicroScoutMinScore()) return true;
  return false;
}

function buildScoreRecoveryPlan(executionPlan = {}, context = {}) {
  const updatedScore = Number(context.updatedScore || 0);
  const radarMinScore = Number(context.radarMinScore || DEFAULT_RADAR_MIN_SCORE);
  const weakChecks = Number(context.weakChecks || 1);
  const summary = `Score caiu para ${updatedScore}, abaixo do minimo do Radar (${radarMinScore}). Mantendo em observacao para evitar sumico por ruido de recheck.`;

  return {
    ...executionPlan,
    state: 'WAIT_SCORE_RECOVERY',
    readyToExecute: false,
    score: updatedScore,
    updatedAt: new Date().toISOString(),
    reasons: [
      ...new Set([...(executionPlan.reasons || []), 'SCORE_BELOW_RADAR_MINIMUM_GRACE'])
    ],
    checks: {
      ...(executionPlan.checks || {}),
      scoreAboveRadarMinimum: false,
      weakChecks,
      weakSince: context.weakSince
    },
    nextAction: summary,
    summary
  };
}
