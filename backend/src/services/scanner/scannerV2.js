import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import { isObservationOnly } from '../exchange/observationExecutionLock.js';
import * as analysisService from '../analysis/index.js';
import { analyzeMarketAsset } from '../analysis/marketIntelligenceService.js';
import { buildTraditionalTradePlan } from '../analysis/traditionalTradePlanEngine.js';
import { Settings } from '../../models/Settings.js';
import { Trade } from '../../models/Trade.js';
import logger from '../../utils/logger.js';

import { tickerPrefilter, structurePrefilter } from './prefilter.js';
import { batchFetchOHLCV } from './batchFetch.js';
import { rankAssets, getEliteSignals } from './ranking.js';
import { RotationEngine } from './rotation.js';
import { riskGuard } from '../riskGuard.js';
import { canPublishSignal, markSignalPublished } from './signalCooldown.js';
import { recordSignal } from '../signalJournal.js';
import { radarService } from './radarService.js';
import { assessDetectionQuote, detectionQuoteMaxAge } from './radarDetectionQuote.js';
import { radarShadowTradeStream } from './radarShadowTradeStream.js';
import { classifyNexusAlphaRoute } from './discoveryRouteClassifier.js';
import { translateDecisionReason } from './reasonTranslator.js';
import { canBypassScannerCooldown, shouldPublishScannerSetup } from './scannerQualityPolicy.js';
import { GLOBAL_AUTOSCAN_LIMIT } from './automaticScanProfile.js';
import { isManualAnalysisActive, waitForManualAnalysisIdle } from '../analysisWorkloadCoordinator.js';
import {
  buildAutoSignalExecutionContract,
  getAutoSignalExecutableContracts
} from '../autoSignalFeedService.js';
import { getFixedCycleAssets } from './fixedCycleAssets.js';
import { buildUnavailableDerivatives, markDerivativesAvailable } from './marketDataAvailability.js';
import {
  FUTURES_ANALYSIS_TIMEFRAME,
  requiresFuturesRadarTrigger
} from './futuresExecutionPolicy.js';
import {
  getAutoscan5mCapabilities,
  getAutoscan5mMinScore,
  getAutoscan5mMode,
  partitionAutoscanExecutionCandidates,
  prepareAutoscanTimeframeAnalysis,
  shouldQueueAutoscanAnalysis,
  shouldShortCircuitForFast5mExecution
} from './autoSignalTimeframePolicy.js';
import { recordAutoscan5mShadowSnapshot } from './autoscan5mShadowRecorder.js';
import { collectCryptoDeepData } from './scannerDeepDataCollector.js';
import { ANALYSIS_FETCH_LIMITS, normalizeTickerVolume } from '../analysis/marketDataContract.js';
import {
  buildPreIgnitionShadowSnapshot,
  recordPreIgnitionShadowSnapshot,
  selectPreIgnitionShadowCandidates
} from './preIgnitionShadow.js';
import { evaluateAssetUniverse } from './assetUniversePolicy.js';
import { androsMetrics } from '../observability/metrics.js';

let isScanning = false;
let isStopRequested = false;
let lastScanError = null;
let currentRotationEngine = null;
const rotationEnginesByMarket = new Map();
let lastScanResults = [];

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
function getBoundedEnvInt(name, fallback, min, max) {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

const HOT_MOVER_MIN_ABS_CHANGE = 4.0;
const HOT_MOVER_MIN_VOLUME = 1_000_000;
const HOT_LANE_LIMIT = getBoundedEnvInt('SCAN_HOT_LANE_LIMIT', 60, 10, 120);
const FAST_DISCOVERY_MIN_ABS_CHANGE = 1.2;
const FAST_DISCOVERY_MIN_VOLUME = 750_000;
const FAST_DISCOVERY_LANE_LIMIT = GLOBAL_AUTOSCAN_LIMIT;
const PRE_IGNITION_SHADOW_ENABLED = String(process.env.NEXUS_PRE_IGNITION_SHADOW_ENABLED || 'true').toLowerCase() !== 'false';
const PRE_IGNITION_SHADOW_LIMIT = getBoundedEnvInt('NEXUS_PRE_IGNITION_SHADOW_LIMIT', 5, 1, 20);
const GLOBAL_ROTATION_BATCH_SIZE = getBoundedEnvInt('SCAN_ROTATION_BATCH_SIZE', 140, 40, 250);
const MAX_ROTATION_CANDIDATES = getBoundedEnvInt('SCAN_MAX_ROTATION_CANDIDATES', 180, 50, 260);
function incrementReason(target = {}, reason = 'UNKNOWN') {
  const key = String(reason || 'UNKNOWN');
  target[key] = Number(target[key] || 0) + 1;
}

function isHotMover(asset = {}, options = {}) {
  const minAbsChange = Number(options.minAbsChange || HOT_MOVER_MIN_ABS_CHANGE);
  const minVolume = Number(options.minVolume || HOT_MOVER_MIN_VOLUME);
  return Math.abs(Number(asset.change24h || 0)) >= minAbsChange &&
    Number(asset.volume24h || 0) >= minVolume;
}

function mergeAssetsBySourceAndBase(...groups) {
  const selected = new Map();
  for (const group of groups) {
    for (const asset of group || []) {
      const key = `${asset.source || 'unknown'}:${asset.base || asset.symbol}`;
      if (!selected.has(key)) selected.set(key, asset);
    }
  }
  return [...selected.values()];
}

function includeFixedCycleAssets(list = [], masterList = [], marketType = 'spot') {
  return mergeAssetsBySourceAndBase(getFixedCycleAssets(masterList, marketType), list);
}

function getHotMoverLane(masterList = []) {
  return [...masterList]
    .filter(isHotMover)
    .sort((a, b) => Math.abs(Number(b.change24h || 0)) - Math.abs(Number(a.change24h || 0)))
    .slice(0, HOT_LANE_LIMIT);
}

function getFastDiscoveryLane(masterList = [], limit = FAST_DISCOVERY_LANE_LIMIT) {
  return [...masterList]
    .filter(asset => isHotMover(asset, {
      minAbsChange: FAST_DISCOVERY_MIN_ABS_CHANGE,
      minVolume: FAST_DISCOVERY_MIN_VOLUME
    }))
    .sort((a, b) => {
      const aChange = Math.abs(Number(a.change24h || 0));
      const bChange = Math.abs(Number(b.change24h || 0));
      const aVolume = Math.log10(Math.max(Number(a.volume24h || 0), 1));
      const bVolume = Math.log10(Math.max(Number(b.volume24h || 0), 1));
      return (bChange * 2 + bVolume) - (aChange * 2 + aVolume);
    })
    .slice(0, limit);
}

function rankScanAsset(asset = {}, { isFocused = false, fastDiscovery = false } = {}) {
  const absChange = Math.abs(Number(asset.change24h || 0));
  const volumeScore = Math.log10(Math.max(Number(asset.volume24h || 0), 1));
  const hotBonus = isHotMover(asset, fastDiscovery
    ? { minAbsChange: FAST_DISCOVERY_MIN_ABS_CHANGE, minVolume: FAST_DISCOVERY_MIN_VOLUME }
    : {}) ? 25 : 0;
  const focusBonus = isFocused ? 40 : 0;
  const fixedBonus = asset.fixedCycleAsset === true ? 1000 : 0;
  return fixedBonus + focusBonus + hotBonus + (absChange * 3) + volumeScore;
}

function capAndPrioritizeCandidates(candidates = [], options = {}) {
  const {
    fullScan = false,
    fastDiscovery = false,
    fastDiscoveryLimit = FAST_DISCOVERY_LANE_LIMIT,
    isFocusMode = false,
    focusedAssets = []
  } = options;
  if (fullScan) return candidates;
  const maxCandidates = fastDiscovery ? fastDiscoveryLimit : MAX_ROTATION_CANDIDATES;
  if (candidates.length <= maxCandidates) return candidates;
  const focusedSet = new Set(focusedAssets);
  return [...candidates]
    .sort((a, b) => rankScanAsset(b, {
      isFocused: isFocusMode && focusedSet.has(b.base),
      fastDiscovery
    }) - rankScanAsset(a, {
      isFocused: isFocusMode && focusedSet.has(a.base),
      fastDiscovery
    }))
    .slice(0, maxCandidates);
}

function normalizeRadarDirection(analysis = {}) {
  const values = [
    analysis.rawSignal,
    analysis.signal,
    analysis.marketRegime?.direction,
    analysis.preMovimento?.direcaoProvavel,
    analysis.confirmedMovement?.direcao,
    analysis.tradeContext?.direction,
    analysis.marketRegime?.dominantRegime
  ];

  for (const value of values) {
    const text = String(value || '').toUpperCase();
    if (text.includes('SHORT') || text.includes('BEAR')) return 'SHORT';
    if (text.includes('LONG') || text.includes('BULL')) return 'LONG';
  }

  return null;
}

function getRadarBlockReason(analysis = {}) {
  return analysis.noTradeReason ||
    analysis.executionBlockers?.[0] ||
    analysis.guardReason ||
    analysis.marketRegime?.executionPolicy?.hardBlockers?.[0] ||
    analysis.marketRegime?.executionPolicy?.softBlockers?.[0] ||
    analysis.scoreCalibration?.caps?.[0]?.reason ||
    analysis.setupQuality ||
    'AWAITING_TRIGGER_CONFIRMATION';
}

function isRadarDisplayCandidate(analysis = {}) {
  const direction = normalizeRadarDirection(analysis);
  if (!direction) return false;

  const score = Number(analysis.confidenceScore || 0);
  const reason = String(getRadarBlockReason(analysis) || '').toUpperCase();
  const stage = String(analysis.signalStage || '').toUpperCase();
  const action = String(analysis.marketRegime?.action || '').toUpperCase();
  const scout = analysis.prefilterScoutCandidate === true ||
    analysis.prefilterMomentumCandidate === true ||
    analysis.discoveryLane === 'FAST_DISCOVERY';

  const isHardRange = reason.includes('RANGE_DEAD') ||
    reason.includes('RANGING_STRUCTURE') ||
    reason.includes('CHOP');

  if (isHardRange && !scout && score < 55) return false;

  return scout ||
    score >= 38 ||
    ['WATCHING', 'SETUP'].includes(stage) ||
    action.includes('WATCH') ||
    action.includes('WAIT');
}

function buildRadarDisplayCandidate(analysis = {}) {
  const direction = normalizeRadarDirection(analysis) || 'LONG';
  const reason = getRadarBlockReason(analysis);
  const warnings = new Set([
    ...(analysis.executionWarnings || []),
    'RADAR_ONLY_NOT_ENTRY_READY'
  ]);
  const blockers = new Set([
    ...(analysis.executionBlockers || []),
    reason
  ].filter(Boolean));

  return {
    ...analysis,
    rawSignal: analysis.rawSignal ?? null,
    observationalDirection: direction,
    signal: 'Aguardar',
    signalStage: 'WATCHING',
    scanClassification: analysis.scanClassification || 'PRE_MOVIMENTO',
    setupQuality: analysis.setupQuality || 'RADAR_OBSERVATION',
    isExecutable: false,
    blockedByGuard: true,
    guardReason: reason,
    noTradeReason: reason,
    executionWarnings: [...warnings],
    executionBlockers: [...blockers],
    radarOnly: true,
    signalReason: analysis.signalReason || `Radar ${direction}: ${translateDecisionReason(reason) || reason}`,
    finalConclusion: analysis.finalConclusion ||
      `Ativo em observacao. Direcao provavel ${direction}, mas ainda falta gatilho operacional.`,
    preMovimento: {
      ...(analysis.preMovimento || {}),
      ativo: true,
      direcaoProvavel: direction,
      status: 'RADAR_OBSERVATION',
      score: Math.max(Number(analysis.preMovimento?.score || 0), Number(analysis.confidenceScore || 0))
    }
  };
}

function rankRadarDisplayCandidate(analysis = {}) {
  const score = Number(analysis.confidenceScore || 0);
  const scoutBonus = analysis.prefilterScoutCandidate || analysis.prefilterMomentumCandidate ? 18 : 0;
  const discoveryBonus = analysis.discoveryLane === 'FAST_DISCOVERY' ? 14 : 0;
  const stage = String(analysis.signalStage || '').toUpperCase();
  const stageBonus = stage === 'SETUP' ? 10 : stage === 'WATCHING' ? 6 : 0;
  const volume = Math.log10(Math.max(Number(analysis.asset?.volume24h || analysis.ticker?.quoteVolume || 1), 1));
  return score + scoutBonus + discoveryBonus + stageBonus + volume;
}

async function waitForScannerIdle(timeoutMs = 30000) {
  const start = Date.now();
  while (isScanning && Date.now() - start < timeoutMs) {
    await sleep(250);
  }
  return !isScanning;
}

export function isRotatingScannerRunning() {
  return isScanning;
}

export function getLastScanResults() {
  return lastScanResults;
}

export function getScannerStatus() {
  return {
    running: isScanning,
    stopRequested: isStopRequested,
    lastSignals: lastScanResults.length,
    executableSignals: lastScanResults.filter(signal => signal.isExecutable === true).length,
    rotation: currentRotationEngine ? {
      mode: currentRotationEngine._mode || null,
      market: currentRotationEngine._market || null,
      createdAt: currentRotationEngine._createdAt || null,
      universe: Array.isArray(currentRotationEngine.masterList) ? currentRotationEngine.masterList.length : 0
    } : null,
    markets: [...rotationEnginesByMarket.entries()].map(([market, engine]) => ({
      market,
      mode: engine?._mode || null,
      createdAt: engine?._createdAt || null,
      universe: Array.isArray(engine?.masterList) ? engine.masterList.length : 0
    }))
  };
}

export function stopRotatingScanner() {
  isStopRequested = true;
  logger.warn('🛑 [SCAN-V2] Interrupcao manual solicitada pelo usuario.');
}

/**
 * Motor de Varredura V2 - Rotativo e Ultrarrápido
 */
export async function runRotatingScanner(options = {}) {
  const scannerStartedAt = Date.now();
  const universePolicyRejections = {};
  const isolatedScan = options.isolated === true;

  if (!isolatedScan && isScanning) {
    if (options.forceRestart === true) {
      logger.warn('[SCAN-V2] Varredura em curso. Solicitacao manual vai interromper o ciclo anterior.');
      isStopRequested = true;
      webSocketService.broadcast('SCAN_UPDATE', {
        status: 'RADAR',
        detail: 'Encerrando varredura anterior para iniciar um full scan novo...'
      }, 'scans');

      const released = await waitForScannerIdle(30000);
      if (released) {
        logger.info('[SCAN-V2] Ciclo anterior encerrado. Iniciando nova varredura manual.');
      } else {
        logger.warn('[SCAN-V2] Ciclo anterior ainda ocupado. Retornando status em andamento.');
        webSocketService.broadcast('SCAN_UPDATE', {
          status: 'PROGRESSO',
          detail: 'Varredura anterior ainda finalizando. Aguarde alguns segundos e tente novamente.'
        }, 'scans');
        return {
          running: true,
          analyzed: 0,
          signals: lastScanResults.length,
          executable: lastScanResults.filter(signal => signal.isExecutable === true).length,
          results: lastScanResults,
          detail: 'Varredura anterior ainda em andamento.'
        };
      }
    } else {
    logger.warn('⚠️ [SCAN-V2] Varredura já em curso. Abortando nova chamada.');
    return {
      running: true,
      analyzed: 0,
      signals: lastScanResults.length,
      executable: lastScanResults.filter(signal => signal.isExecutable === true).length,
      results: lastScanResults,
      detail: 'Varredura ja em andamento. Retornando ultimos resultados publicados.'
    };
    }
  }

  if (!isolatedScan) {
    isScanning = true;
    isStopRequested = false;
    lastScanResults = [];
  }
  const scanResults = isolatedScan ? [] : lastScanResults;
  const marketType = options.market || 'spot'; // Alterado para Spot
  const traditionalMarket = ['forex', 'stock', 'stocks', 'commodity', 'commodities'].includes(String(marketType).toLowerCase());
  const mode = options.mode || 'safe';
  const autoscan5mMode = getAutoscan5mMode(options.autoscan5mMode);
  const autoscan5mCapabilities = getAutoscan5mCapabilities(autoscan5mMode);
  const shouldExecuteNexus = !isObservationOnly() && options.executeNexus === true;
  const journalSource = options.source || 'rotating_scanner';
  const scanScope = options.scanScope || 'rotation';
  const fullScan = scanScope === 'full';
  const fastDiscovery = options.fastDiscovery === true || scanScope === 'fast_discovery';
  const respectFocus = options.respectFocus !== false;
  let rotationEngine = isolatedScan ? null : (rotationEnginesByMarket.get(marketType) || null);
  if (!isolatedScan) currentRotationEngine = rotationEngine;
  const broadcastScan = (type, payload, channel = 'scans') => {
    if (!isolatedScan) webSocketService.broadcast(type, payload, channel);
  };

  try {
    logger.info(`🚀 [SCAN-V2] Iniciando ciclo rotativo (${marketType.toUpperCase()})...`);
    broadcastScan('SCAN_UPDATE', { status: 'RADAR', detail: 'Iniciando Triagem Alpha V2...' }, 'scans');

    const exchangeReady = await exchange.initExchange();
    if (!exchangeReady) {
      throw new Error('Exchange indisponivel: mercados obrigatorios nao foram carregados.');
    }

    const primaryMarketClient = exchange.getClient('binance', marketType);
    const primaryMarketCount = Object.keys(primaryMarketClient.markets || {}).length;
    if (primaryMarketCount === 0) {
      exchange.marketsLoaded = false;
      const retryReady = await exchange.initExchange();
      const retryMarketCount = Object.keys(exchange.getClient('binance', marketType).markets || {}).length;
      if (!retryReady || retryMarketCount === 0) {
        throw new Error(`Mercados ${marketType.toUpperCase()} da Binance nao foram carregados. A varredura foi abortada para nao gerar falso "concluido".`);
      }
    }

    // 1. CARREGAR CONFIGURAÇÕES DE MODO DE VARREDURA
    const scanSettings = await Settings.findOne({ key: 'scan_config' }) || { value: { mode: 'GLOBAL', focusedAssets: [] } };
    const scanMode = scanSettings.value.mode || 'GLOBAL';
    const focusedAssets = scanSettings.value.focusedAssets || [];

    const rotationExpired = rotationEngine && (Date.now() - rotationEngine._createdAt > 30 * 60 * 1000); // 30 min TTL
    const marketChanged = rotationEngine && rotationEngine._market !== marketType;
    const emptyRotation = rotationEngine && (!Array.isArray(rotationEngine.masterList) || rotationEngine.masterList.length === 0);
    const forceRefreshUniverse = fullScan || options.refreshUniverse === true;

    // ✅ MODO FOCUS: Substitui a rotação pela lista fixa do usuário
    if (!fastDiscovery && respectFocus && scanMode === 'FOCUS' && focusedAssets.length > 0) {
      const activeExchanges = traditionalMarket ? ['yahoo'] : await exchange.getActiveExchanges();
      const overviewLists = await Promise.all(
        activeExchanges.map(async (exName) => {
          try {
            return await exchange.fetchMarketOverview(exName, marketType);
          } catch (e) {
            logger.error(`⚠️ [SCAN-V2] Falha ao obter moedas de ${exName} no modo FOCUS: ${e.message}`);
            return [];
          }
        })
      );
      const combinedList = overviewLists.flat();
      const filteredList = includeFixedCycleAssets(
        combinedList.filter(item => focusedAssets.includes(item.base)),
        combinedList,
        marketType
      );

      // Se não houver rotationEngine ou se mudamos para FOCUS, criamos um engine fixo
      if (!rotationEngine || rotationEngine._mode !== 'FOCUS') {
        rotationEngine = new RotationEngine(filteredList, { batchSize: 10 }); // Mantendo foco em apenas 10 moedas conforme solicitado
        rotationEngine._mode = 'FOCUS';
        rotationEngine._createdAt = Date.now();
        rotationEngine._market = marketType;
        if (!isolatedScan) {
          rotationEnginesByMarket.set(marketType, rotationEngine);
          currentRotationEngine = rotationEngine;
        }
      }
    }
    // ✅ MODO GLOBAL: Rotação normal do mercado
    else if (!rotationEngine || rotationExpired || marketChanged || emptyRotation || forceRefreshUniverse || rotationEngine._mode === 'FOCUS') {
      if (rotationExpired) logger.info('🔄 [SCAN-V2] TTL expirado — renovando lista de ativos...');
      if (marketChanged) logger.info(`🔄 [SCAN-V2] Mercado alterado (${rotationEngine?._market} → ${marketType}) — renovando lista...`);

      const activeExchanges = traditionalMarket ? ['yahoo'] : await exchange.getActiveExchanges();
      const overviewLists = await Promise.all(
        activeExchanges.map(async (exName) => {
          try {
            return await exchange.fetchMarketOverview(exName, marketType);
          } catch (e) {
            logger.error(`⚠️ [SCAN-V2] Falha ao obter moedas de ${exName} no modo GLOBAL: ${e.message}`);
            return [];
          }
        })
      );

      const masterList = [];
      const seen = new Set();
      overviewLists.flat().forEach(item => {
        const key = `${item.source}:${item.base}`;
        if (!seen.has(key)) {
          seen.add(key);
          masterList.push(item);
        }
      });

      if (masterList.length === 0) {
        throw new Error(`Nenhum ativo carregado para ${marketType}. Verifique conexao com exchange/mercados CCXT.`);
      }

      rotationEngine = new RotationEngine(masterList, { batchSize: GLOBAL_ROTATION_BATCH_SIZE });
      rotationEngine._mode = 'GLOBAL';
      rotationEngine._createdAt = Date.now();
      rotationEngine._market = marketType;
      if (!isolatedScan) {
        rotationEnginesByMarket.set(marketType, rotationEngine);
        currentRotationEngine = rotationEngine;
      }
      logger.info(`🌐 [SCAN-V2] Motor de Rotação GLOBAL inicializado com ${masterList.length} ativos.`);
    }

    // 2. Selecionar Próximo Lote de Rotação
    const requestedFastDiscoveryLimit = Number(options.fastDiscoveryLimit);
    const fastDiscoveryLimit = fastDiscovery
      ? Math.max(1, Math.min(
        FAST_DISCOVERY_LANE_LIMIT,
        Number.isFinite(requestedFastDiscoveryLimit)
          ? Math.round(requestedFastDiscoveryLimit)
          : FAST_DISCOVERY_LANE_LIMIT
      ))
      : FAST_DISCOVERY_LANE_LIMIT;
    const discoveryLane = fastDiscovery
      ? getFastDiscoveryLane(rotationEngine.masterList || [], fastDiscoveryLimit)
      : [];
    const preIgnitionShadowLane = fastDiscovery && PRE_IGNITION_SHADOW_ENABLED && ['spot', 'futures'].includes(String(marketType).toLowerCase())
      ? selectPreIgnitionShadowCandidates(rotationEngine.masterList || [], { limit: PRE_IGNITION_SHADOW_LIMIT })
      : [];
    const rotationBatch = fastDiscovery
      ? []
      : fullScan
        ? [...(rotationEngine.masterList || [])]
        : rotationEngine.getNextRotation();
    const hotMoverLane = fullScan || fastDiscovery ? [] : getHotMoverLane(rotationEngine.masterList || []);
    const selectedBatch = fastDiscovery
      ? mergeAssetsBySourceAndBase(discoveryLane, preIgnitionShadowLane)
      : fullScan
        ? rotationBatch
        : mergeAssetsBySourceAndBase(hotMoverLane, rotationBatch);
    const fixedCycleLane = getFixedCycleAssets(rotationEngine.masterList || [], marketType);
    const batch = includeFixedCycleAssets(selectedBatch, rotationEngine.masterList || [], marketType);
    if (batch.length === 0) {
      if (fastDiscovery) {
        logger.info(`[SCAN-V2] Descoberta rapida sem candidatos no momento (${marketType}).`);
        return {
          analyzed: 0,
          signals: 0,
          executable: 0,
          results: [],
          detail: 'Descoberta rapida sem candidatos no momento.'
        };
      }
      throw new Error(`Lista de varredura vazia para ${marketType}. O universo precisa ser recarregado.`);
    }
    if (fullScan) {
      logger.info(`🌐 [SCAN-V2] FULL SCAN selecionado: ${batch.length}/${rotationEngine.masterList.length} ativos do universo.`);
    } else if (fastDiscovery) {
      logger.info(`[SCAN-V2] Descoberta rapida selecionou ${batch.length}/${rotationEngine.masterList.length} ativos para observacao.`);
    }
    const scanLabel = fastDiscovery ? 'Descoberta rapida' : fullScan ? 'Full scan' : 'Rota';
    broadcastScan('SCAN_UPDATE', {
      status: 'PROGRESSO',
      detail: `${scanLabel} iniciado: ${batch.length} ativos selecionados de ${rotationEngine.masterList.length}${hotMoverLane.length ? `, incluindo ${hotMoverLane.length} moedas em movimento forte.` : ''}${fixedCycleLane.length ? `, fixos: ${fixedCycleLane.map(asset => asset.base || asset.symbol).join(', ')}.` : ''}.`,
      stats: {
        analyzed: 0,
        total: batch.length,
        routeSize: batch.length,
        universe: rotationEngine.masterList.length,
        candidates: 0,
        finalists: 0,
        signals: 0,
        executable: 0,
        avgQuality: 0,
        progressPercent: 2
      }
    }, 'scans');

    // 3. Estágio 0: Pré-Filtro de Ticker (Volume)
    const isFocusMode = respectFocus && scanMode === 'FOCUS';
    const universeCandidates = batch.filter(asset => {
      const policy = evaluateAssetUniverse(asset, { marketType });
      if (!policy.allowed) incrementReason(universePolicyRejections, policy.reasonCode);
      return policy.allowed;
    });
    const rawCandidates = universeCandidates.filter(asset => {
      const isFocused = isFocusMode && focusedAssets.includes(asset.base);
      const result = tickerPrefilter(asset, { isFocused: isFocused || asset.fixedCycleAsset === true, fastDiscovery, marketType });
      if (!result.pass) return false;
      return true;
    });
    const operationalRawCandidates = rawCandidates.filter(asset => asset.preIgnitionShadowOnly !== true);
    const shadowRawCandidates = rawCandidates.filter(asset => asset.preIgnitionShadowOnly === true);
    const prioritizedOperationalCandidates = capAndPrioritizeCandidates(operationalRawCandidates, {
      fullScan,
      fastDiscovery,
      fastDiscoveryLimit,
      isFocusMode,
      focusedAssets
    });
    const candidates = mergeAssetsBySourceAndBase(prioritizedOperationalCandidates, shadowRawCandidates);

    if (rawCandidates.length > candidates.length) {
      logger.info(`[SCAN-V2] Candidatos priorizados: ${candidates.length}/${rawCandidates.length}. Mantendo os mais fortes para nao atrasar o Trigger.`);
    }

    logger.info(`🔍 [SCAN-V2] Analisando ${candidates.length} candidatos (${isFocusMode ? 'Modo Foco' : 'Modo Global'}).`);

    // 4. Estágio 1: Batch Fetch 1H e Filtro de Estrutura
    broadcastScan('SCAN_UPDATE', {
      status: 'PROGRESSO',
      detail: `Filtro de liquidez: ${candidates.length}/${batch.length} ativos seguem para leitura 1H.`,
      stats: {
        analyzed: batch.length,
        total: batch.length,
        routeSize: batch.length,
        universe: rotationEngine.masterList.length,
        candidates: candidates.length,
        finalists: 0,
        signals: 0,
        executable: 0,
        avgQuality: 0,
        progressPercent: 15
      }
    }, 'scans');

    const hotCandidates = candidates.filter(asset => isHotMover(asset, fastDiscovery
      ? { minAbsChange: FAST_DISCOVERY_MIN_ABS_CHANGE, minVolume: FAST_DISCOVERY_MIN_VOLUME }
      : {}
    ));
    const [h1Data, fast15mData] = await Promise.all([
      batchFetchOHLCV(candidates, '1h', ANALYSIS_FETCH_LIMITS['1h'], marketType, { label: '1H' }),
      hotCandidates.length > 0
        ? batchFetchOHLCV(hotCandidates, '15m', 80, marketType, { label: '15m das moedas em movimento' })
        : Promise.resolve([])
    ]);
    const fast15mByKey = new Map(
      fast15mData
        .filter(item => item.success)
        .map(item => [`${item.asset.source || 'unknown'}:${item.asset.base}`, item])
    );
    const passedStage1 = [];

    for (const item of h1Data) {
      if (!item.success) continue;
      const isFocused = isFocusMode && focusedAssets.includes(item.asset.base);
      const fixedCycleAsset = item.asset.fixedCycleAsset === true;
      const screen = structurePrefilter(item.asset, item.klines, {
        mode,
        isFocused: isFocused || fixedCycleAsset,
        fixedCycleAsset,
        marketType
      });
      const fast15m = fast15mByKey.get(`${item.asset.source || 'unknown'}:${item.asset.base}`);
      const fastScreen = fast15m
        ? structurePrefilter(item.asset, fast15m.klines, {
            mode,
            isFocused: isFocused || fixedCycleAsset,
            fixedCycleAsset,
            fastLane: true,
            timeframe: '15m',
            marketType
          })
        : null;
      const fastMomentumCandidate = isHotMover(item.asset) && fastScreen?.momentumCandidate === true;
      if (screen.pass || fastMomentumCandidate) {
        passedStage1.push({
          asset: item.asset,
          klines1h: item.klines,
          structure: screen.structure,
          isFocused,
          fastMomentumCandidate,
          fastExecutionTimeframe: fastMomentumCandidate ? '15m' : null,
          fastMomentum: fastMomentumCandidate ? fastScreen.momentum : null,
          prefilterScoutCandidate: screen.scoutCandidate === true || fastMomentumCandidate,
          prefilterScoutReason: fastMomentumCandidate
            ? 'Movimento em observacao no 15m. O Radar vai acompanhar a estrutura e o risco de entrada tardia.'
            : screen.scoutCandidateReason || null,
          prefilterReversalCandidate: screen.turningPointCandidate === true,
          prefilterTurningPoint: screen.turningPoint || null,
          prefilterMomentumCandidate: screen.momentumCandidate === true || fastMomentumCandidate,
          prefilterMomentum: fastMomentumCandidate ? fastScreen.momentum : screen.momentum || null
        });
      }
    }

    logger.info(`🎯 [SCAN-V2] ${passedStage1.length} ativos passaram na triagem estrutural.`);
    if (fullScan && candidates.length > 0 && h1Data.every(item => !item.success)) {
      throw new Error(`Nenhum candle 1H retornou para ${marketType}. A varredura nao pode ser considerada concluida.`);
    }

    broadcastScan('SCAN_UPDATE', {
      status: 'INDICADORES',
      detail: `${passedStage1.length} estruturas institucionais validadas de ${candidates.length} candidatos.`,
      stats: {
        analyzed: batch.length,
        total: batch.length,
        routeSize: batch.length,
        universe: rotationEngine.masterList.length,
        candidates: candidates.length,
        finalists: passedStage1.length,
        signals: 0,
        executable: 0,
        avgQuality: 0,
        progressPercent: 35
      }
    }, 'scans');



    // 5. Estágio 2: Análise Profunda dos Finalistas
    const publishedSignals = [];
    const executableSignals = [];
    const executionDecisions = [];
    const radarDisplayCandidates = [];
    const autoscan5mStats = {
      mode: autoscan5mMode,
      analyzed: 0,
      recorded: 0,
      published: 0,
      queuedForExecution: 0,
      conflicts: 0,
      recordFailures: 0
    };
    const botStatus = await Settings.findOne({ key: 'bot_active' });
    const isBotActive = botStatus && botStatus.value === true;
    const prioritizeFast5mExecution = shouldExecuteNexus &&
      isBotActive &&
      marketType === 'futures' &&
      autoscan5mCapabilities.queueForExecution;
    const chunkSize = traditionalMarket ? 1 : 2;
    let deepAnalyzed = 0;
    const scanFunnel = {
      universe: rotationEngine.masterList.length,
      selected: batch.length,
      universePolicyPassed: universeCandidates.length,
      universePolicyRejectedByReason: universePolicyRejections,
      liquidityPassed: rawCandidates.length,
      prioritized: candidates.length,
      h1DataAvailable: h1Data.filter(item => item.success).length,
      structurePassed: passedStage1.length,
      deepAttempted: passedStage1.length,
      deepCompleted: 0,
      requiredDataFailures: 0,
      degradedData: 0,
      deepErrors: 0,
      publishable: 0,
      executable: 0,
      radarHandoffAttempted: 0,
      deferredToRadar: 0,
      radarTracked: 0,
      radarRejected: 0,
      preIgnitionShadowSelected: preIgnitionShadowLane.length,
      preIgnitionShadowAnalyzed: 0,
      preIgnitionShadowQualified: 0,
      radarRejectedByReason: {},
      deferredRadarTracked: 0,
      deferredRadarRejected: 0,
      sentToExecutor: 0,
      executed: 0,
      executorRejected: 0,
      rejectedByReason: {}
    };
    const immediateExecutionAttemptKeys = new Set();
    let immediateExecutionQueue = Promise.resolve();

    const executeFast5mImmediately = async (signal) => {
      if (!prioritizeFast5mExecution || signal?.autoscanRoute !== 'FAST_5M') return;
      const direction = String(signal.rawSignal || signal.direction || '').toUpperCase();
      const attemptKey = `${signal.symbol}:${direction}:${signal.autoscanRoute}`;
      if (immediateExecutionAttemptKeys.has(attemptKey)) return;
      immediateExecutionAttemptKeys.add(attemptKey);

      immediateExecutionQueue = immediateExecutionQueue.then(async () => {
        const autoSignalContract = buildAutoSignalExecutionContract(signal, {
          market: marketType,
          generatedAt: new Date().toISOString()
        });
        if (!autoSignalContract.allowed) {
          executionDecisions.push(buildExecutionDecisionEvent('AUTO_SIGNAL_CONTRACT_BLOCKED', signal, {
            reason: autoSignalContract.reason
          }));
          recordSignal(signal, {
            source: `${journalSource}_execution_blocked`,
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: autoSignalContract.reason,
            executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
            executionReason: 'Execucao imediata 5m bloqueada pelo contrato dos Sinais Automaticos.'
          });
          return;
        }

        const liveRiskConfig = riskGuard.getConfig();
        const maxSimultaneous = parseInt(liveRiskConfig.maxConcurrentTrades || '3');
        const activeTrades = await Trade.find({
          mode: 'REAL',
          status: { $in: ['PENDING', 'OPEN'] },
          isManual: { $ne: true }
        }).select('symbol').lean();
        if (activeTrades.length >= maxSimultaneous) {
          executionDecisions.push(buildExecutionDecisionEvent('BLOCKED_MAX_CONCURRENT_TRADES', signal, {
            reason: `Limite de ${maxSimultaneous} trades simultaneos atingido.`
          }));
          return;
        }

        const sectorMap = {
          MEMES: ['PEPE', 'FLOKI', 'SHIB', 'DOGE', 'WIF', 'BONK', 'BOME', 'PEOPLE'],
          IA: ['RENDER', 'FET', 'AGIX', 'WLD', 'NEAR', 'FIL', 'GRT', 'IO'],
          L1_L2: ['SOL', 'AVAX', 'ADA', 'MATIC', 'ARB', 'OP', 'SUI', 'APT', 'INJ', 'FTM'],
          DEFI: ['LINK', 'UNI', 'AAVE', 'CRV', 'MKR', 'SNX']
        };
        const sectorOf = (symbol) => {
          const base = String(symbol || '').toUpperCase().split('/')[0].replace(/[^A-Z0-9]/g, '');
          return Object.entries(sectorMap).find(([, symbols]) => symbols.includes(base))?.[0] || 'GENERAL';
        };
        const signalSector = sectorOf(signal.symbol);
        if (signalSector !== 'GENERAL' && activeTrades.some(trade => sectorOf(trade.symbol) === signalSector)) {
          executionDecisions.push(buildExecutionDecisionEvent('BLOCKED_CORRELATION_GUARD', signal, {
            reason: `Setor ${signalSector} ja possui posicao ativa.`,
            sector: signalSector
          }));
          return;
        }

        const executionSignal = autoSignalContract.signal;
        const approvedAt = Date.now();
        logger.info(`[NEXUS] FAST_5M aprovado; enviando ${signal.symbol} imediatamente ao executor.`);
        const { binanceExecutor } = await import('../binanceExecutor.js');
        const execution = await binanceExecutor.executeTrade(executionSignal);
        const latencyMs = Date.now() - approvedAt;
        if (execution?.success) {
          executionDecisions.push(buildExecutionDecisionEvent('EXECUTED', executionSignal, {
            reason: execution.mode ? `Ordem aceita (${execution.mode}).` : 'Ordem aceita.',
            latencyMs
          }));
          recordSignal(executionSignal, {
            source: `${journalSource}_executed`,
            decisionStatus: 'EXECUTED',
            executionOutcome: 'EXECUTED',
            orderId: execution.orderId,
            exchangeSource: execution.exchange || executionSignal.exchangeSource || null,
            marketType: execution.marketType || executionSignal.marketType || null,
            executionReason: `Ordem 5m aceita apos ${latencyMs}ms.`,
            executionMode: execution.mode || executionSignal.executionMode || 'SCOUT',
            positionSizeMultiplier: execution.positionSizeMultiplier ?? executionSignal.positionSizeMultiplier ?? null
          });
        } else {
          executionDecisions.push(buildExecutionDecisionEvent('EXECUTOR_REJECTED', executionSignal, {
            reason: execution?.reason || execution?.error || 'UNKNOWN',
            latencyMs
          }));
          recordSignal(executionSignal, {
            source: `${journalSource}_execution_blocked`,
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: execution?.reason || execution?.error || 'EXECUTOR_REJECTED',
            executionOutcome: 'EXECUTOR_REJECTED',
            executionReason: execution?.reason || execution?.error || 'UNKNOWN'
          });
        }
      }).catch((error) => {
        executionDecisions.push(buildExecutionDecisionEvent('EXECUTOR_REJECTED', signal, {
          reason: error.message || 'FAST_5M_IMMEDIATE_EXECUTION_ERROR'
        }));
        logger.error(`[NEXUS] Falha na rota imediata FAST_5M de ${signal.symbol}: ${error.message}`);
      });

      await immediateExecutionQueue;
    };

    for (let i = 0; i < passedStage1.length; i += chunkSize) {
      if (isManualAnalysisActive()) {
        logger.info('[SCAN-V2] Analise profunda pausada para priorizar analise manual.');
        await waitForManualAnalysisIdle();
      }
      if ((!isolatedScan && isStopRequested) || options.signal?.aborted) {
        const detail = options.signal?.aborted ? 'Varredura abortada por cancelamento da requisicao.' : 'Varredura interrompida pelo usuario.';
        logger.warn(`🛑 [SCAN-V2] ${detail}`);
        if (!isolatedScan) {
          broadcastScan('SCAN_COMPLETE', {
            analyzed: candidates.length,
            signals: publishedSignals.length,
            executable: executableSignals.length,
            detail,
            results: scanResults
          }, 'scans');
        }
        if (options.signal?.aborted) {
          const abortErr = new Error('SCAN_ABORTED');
          abortErr.code = 'SCAN_ABORTED';
          throw abortErr;
        }
        return { analyzed: candidates.length, signals: publishedSignals.length, executable: executableSignals.length, results: scanResults, detail };
      }

      const chunk = passedStage1.slice(i, i + chunkSize);

      await Promise.all(chunk.map(async (finalist) => {
        try {
          const symbolFormatted = exchange.normalizeSymbol(finalist.asset.base, marketType);
          
          if (!exchange.hasMarket(symbolFormatted, finalist.asset.source, marketType)) {
            logger.warn(`⚠️ [SCAN-V2] Ativo ${symbolFormatted} nao existe na exchange ${finalist.asset.source} (${marketType}). Pulando analise profunda.`);
            return;
          }

          let analyses = [];
          let progressiveQuote = null;
          let progressiveCandles = null;
          if (traditionalMarket) {
            broadcastScan('SCAN_UPDATE', {
              status: 'DADOS',
              symbol: finalist.asset.base,
              detail: `Analisando tradicional ${finalist.asset.base} com motor especialista...`
            }, 'scans');

            const rawAnalysis = await analyzeMarketAsset(symbolFormatted, marketType, {
              skipAI: true,
              source: 'scanner_traditional'
            });

            const analysis = adaptTraditionalAnalysisToSignal(rawAnalysis, marketType, symbolFormatted);
            analysis.asset = {
              marketType: analysis.marketType,
              base: finalist.asset.base,
              source: finalist.asset.source
            };
            analyses = [analysis];
          } else {
            const {
              ticker,
              k5m,
              k15m,
              k4h,
              k1d,
              k1w,
              derivatives,
              orderBookDepth,
              scannerDataQuality
            } = await collectCryptoDeepData({
              exchangeService: exchange,
              symbol: symbolFormatted,
              source: finalist.asset.source,
              marketType
            });
            if (process.env.ANDROS_RADAR_SHADOW_ISOLATED === 'true' && process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true') {
              progressiveQuote = { symbol: ticker.symbol, exchange: finalist.asset.source, market: marketType, price: ticker.last,
                eventAt: ticker.timestamp, requestedAt: ticker.volumeProvenance?.requestedAt, receivedAt: ticker.volumeProvenance?.receivedAt };
              progressiveCandles = k15m;
            }

            if (scannerDataQuality.status === 'DATA_DEGRADED') {
              scanFunnel.degradedData++;
              logger.warn(`[SCAN-V2] Dados opcionais degradados para ${symbolFormatted}: ${scannerDataQuality.missingOptional.join(', ')}.`);
            }

            const analysisData = {
              ticker: {
                lastPrice: ticker.last,
                priceChangePercent: ticker.percentage,
                quoteVolume: ticker.quoteVolume,
                volumeProvenance: ticker.volumeProvenance
              },
              klines5m: k5m,
              klines15m: k15m,
              klines1h: finalist.klines1h,
              klines4h: k4h,
              klines1d: k1d,
              klines1w: k1w,
              derivatives,
              scannerDataQuality
            };

            // Emitir log detalhado para o terminal premium
            const structureLabel = finalist.structure?.type || 'Estrutura';
            broadcastScan('SCAN_UPDATE', {
              status: 'DADOS',
              symbol: finalist.asset.base,
              detail: `Escaneando ${finalist.asset.base} (Multi-TF)... ${structureLabel} detectado.`
            }, 'scans');

            // Futures keeps the structural 15m thesis and also evaluates a
            // closed-candle 5m lane for the Automatic Signals feed.
            const targetTimeframe = requiresFuturesRadarTrigger(marketType)
              ? FUTURES_ANALYSIS_TIMEFRAME
              : (finalist.fastExecutionTimeframe || 'multi');
            const rawPrimaryAnalysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, finalist.asset.source, marketType, targetTimeframe, {
              skipAI: true,
              source: fastDiscovery ? 'scanner_fast_discovery' : finalist.fastMomentumCandidate ? 'scanner_fast_momentum' : 'scanner_deep',
              useMtfConfluence: true,
              fastMomentumLane: finalist.fastMomentumCandidate === true,
              orderBookDepth
            });
            rawPrimaryAnalysis.marketType = marketType;
            rawPrimaryAnalysis.scannerDataQuality = scannerDataQuality;
            rawPrimaryAnalysis.asset = { ...(rawPrimaryAnalysis.asset || {}), marketType: rawPrimaryAnalysis.marketType };
            const primaryAnalysis = requiresFuturesRadarTrigger(marketType)
              ? prepareAutoscanTimeframeAnalysis(rawPrimaryAnalysis, {
                  timeframe: FUTURES_ANALYSIS_TIMEFRAME,
                  mode: autoscan5mMode
                })
              : rawPrimaryAnalysis;
            if (requiresFuturesRadarTrigger(marketType)) {
              // The structural thesis remains owned by the existing 15m
              // pipeline. This adapter may expose a clean setup as ENTRY in
              // the feed, but only the aligned 5m route can execute directly.
              const structuralAnalysis = primaryAnalysis;
              analyses = [primaryAnalysis];
              if (autoscan5mCapabilities.analyze) {
                const fastSource = fastDiscovery
                  ? 'scanner_fast_discovery_5m'
                  : finalist.fastMomentumCandidate
                    ? 'scanner_fast_momentum_5m'
                    : 'scanner_deep_5m';
                const fastAnalysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, finalist.asset.source, marketType, '5m', {
                  skipAI: true,
                  skipAutoLearner: true,
                  source: fastSource,
                  useMtfConfluence: true,
                  fastMomentumLane: finalist.fastMomentumCandidate === true,
                  // The 5m lane is always a reduced-size scout and still needs
                  // an aligned 15m thesis. Missing optional macro candles may
                  // degrade confidence, but must not create a contradictory
                  // hard blocker after the collector accepted the snapshot.
                  allowDegradedHtfForScout: true,
                  orderBookDepth
                });
                fastAnalysis.marketType = marketType;
                fastAnalysis.scannerDataQuality = scannerDataQuality;
                fastAnalysis.asset = { ...(fastAnalysis.asset || {}), marketType: fastAnalysis.marketType };
                const preparedFastAnalysis = prepareAutoscanTimeframeAnalysis(fastAnalysis, {
                  timeframe: '5m',
                  structuralAnalysis,
                  mode: autoscan5mMode
                });
                autoscan5mStats.analyzed++;
                if (preparedFastAnalysis.executionBlockers?.includes('AUTOSCAN_5M_15M_DIRECTION_CONFLICT')) {
                  autoscan5mStats.conflicts++;
                }
                if (autoscan5mCapabilities.record) {
                  const shadowRecord = recordAutoscan5mShadowSnapshot({
                    candidate5m: preparedFastAnalysis,
                    baseline15m: structuralAnalysis,
                    market: marketType,
                    mode: autoscan5mMode,
                    source: fastSource
                  });
                  if (shadowRecord.recorded) autoscan5mStats.recorded++;
                  else autoscan5mStats.recordFailures++;
                }
                if (autoscan5mCapabilities.publish) {
                  analyses.push(preparedFastAnalysis);
                }
              }
            } else {
              analyses = [primaryAnalysis];
            }
          }

          for (const analysis of analyses) {
          if (traditionalMarket) {
            analysis.executionVenue = 'analysis_only';
            analysis.isExecutable = false;
            if (analysis.signalStage === 'ENTRY' || analysis.signalStage === 'EXECUTABLE') {
              analysis.signalStage = 'SETUP';
            }
            analysis.executionWarnings = [
              ...(analysis.executionWarnings || []),
              'Mercado tradicional em modo de analise. Execucao automatica nao habilitada.'
            ];
          }

          if (fastDiscovery) {
            analysis.discoveryLane = 'FAST_DISCOVERY';
            analysis.executionWarnings = [
              ...(analysis.executionWarnings || []),
              'Descoberta rapida: oportunidade observada cedo; entrada depende do Trigger/Risk Guard.'
            ];
          }

          if (finalist.prefilterScoutCandidate || finalist.fastMomentumCandidate) {
            analysis.prefilterScoutCandidate = true;
            analysis.prefilterScoutReason = finalist.prefilterScoutReason;
            analysis.prefilterMomentumCandidate = finalist.prefilterMomentumCandidate === true;
            analysis.prefilterMomentum = finalist.prefilterMomentum || null;
            analysis.prefilterReversalCandidate = finalist.prefilterReversalCandidate === true;
            analysis.prefilterTurningPoint = finalist.prefilterTurningPoint || null;
            analysis.fastMomentumLane = finalist.fastMomentumCandidate === true;
            analysis.executionWarnings = [
              ...(analysis.executionWarnings || []),
              finalist.prefilterScoutReason || 'PREFILTER_SCOUT_CANDIDATE'
            ];
          }

          analysis.nexusAlphaRoute = classifyNexusAlphaRoute(analysis);
          if (finalist.asset.preIgnitionShadowOnly === true) {
            analysis.discoveryLane = 'PRE_IGNITION_SHADOW';
            analysis.shadowOnly = true;
            analysis.isExecutable = false;
            const snapshot = buildPreIgnitionShadowSnapshot(analysis, {
              asset: finalist.asset,
              marketType
            });
            recordPreIgnitionShadowSnapshot(snapshot);
            scanFunnel.preIgnitionShadowAnalyzed++;
            if (snapshot.qualified) scanFunnel.preIgnitionShadowQualified++;
            scanFunnel.deepCompleted++;
            return;
          }
          const isDirectionalSignal = analysis.rawSignal === 'LONG' || analysis.rawSignal === 'SHORT';
          const shouldPublishSetup = shouldPublishScannerSetup(analysis);
          const isFast5mAnalysis = analysis.autoscanRoute === 'FAST_5M';
          const shouldQueueForNexus = isDirectionalSignal &&
            shouldQueueAutoscanAnalysis(analysis, autoscan5mMode);

          // Hybrid Radar: apenas scans globais entram no Radar operacional.
          // Scans isolados de usuarios comuns devem retornar resultados na propria resposta,
          // sem contaminar o Radar/Nexus global do administrador.
          if (!traditionalMarket && !isolatedScan && analysis.autoscanRoute !== 'FAST_5M') {
            scanFunnel.radarHandoffAttempted++;
            if (process.env.ANDROS_RADAR_SHADOW_ISOLATED === 'true' && process.env.ANDROS_RADAR_PROGRESSIVE_CAPTURE_ENABLED === 'true') {
              const quote = assessDetectionQuote(progressiveQuote, { symbol: symbolFormatted, exchange: finalist.asset.source, market: marketType }, Date.now(), detectionQuoteMaxAge());
              console.log(JSON.stringify({ event: 'SHADOW_HANDOFF_QUOTE', symbol: symbolFormatted, market: marketType, status: quote.status, ageMs: quote.ageMs ?? null }));
              const trade = radarShadowTradeStream.latest(symbolFormatted, marketType, Date.now());
              console.log(JSON.stringify({ event: 'SHADOW_HANDOFF_TRADE', symbol: symbolFormatted, market: marketType, available: Boolean(trade),
                ageMs: trade?.ageMs ?? null, within1s: trade ? trade.ageMs <= 1000 : false, within3s: trade ? trade.ageMs <= 3000 : false,
                within5s: trade ? trade.ageMs <= 5000 : false, within15s: trade ? trade.ageMs <= 15000 : false }));
            }
            analysis.radarHandoff = await radarService.addToRadar(analysis, { progressiveQuote, progressiveCandles });
            if (analysis.radarHandoff?.tracked === true) {
              scanFunnel.radarTracked++;
            } else {
              scanFunnel.radarRejected++;
              incrementReason(
                scanFunnel.radarRejectedByReason,
                analysis.radarHandoff?.reason || 'RADAR_HANDOFF_NOT_CONFIRMED'
              );
            }
          }

          if (shouldPublishSetup) {
            const cooldown = canPublishSignal(analysis);
            const publishDespiteCooldown = canBypassScannerCooldown();
            if (!cooldown.allowed && !publishDespiteCooldown) {
              if (shouldQueueForNexus) {
                executableSignals.push(analysis);
                if (isFast5mAnalysis) autoscan5mStats.queuedForExecution++;
                if (isFast5mAnalysis) await executeFast5mImmediately(analysis);
                executionDecisions.push(buildExecutionDecisionEvent('EXECUTABLE_SUPPRESSED_BY_COOLDOWN', analysis, {
                  reason: cooldown.reason
                }));
                recordSignal(analysis, {
                  source: `${journalSource}_cooldown`,
                  decisionStatus: 'EXECUTABLE',
                  rejectionReason: cooldown.reason,
                  executionOutcome: 'EXECUTABLE_SUPPRESSED_BY_COOLDOWN',
                  executionReason: cooldown.reason
                });
                broadcastScan('SCAN_UPDATE', {
                  status: 'EXECUTABLE',
                  symbol: finalist.asset.base,
                  detail: `Entrada pronta repetida: ${finalist.asset.base} - ${translateDecisionReason(cooldown.reason)} Mantida no diagnostico, fora da lista principal para evitar duplicidade.`,
                  stats: {
                    analyzed: batch.length,
                    total: batch.length,
                    routeSize: batch.length,
                    universe: rotationEngine.masterList.length,
                    candidates: candidates.length,
                    finalists: passedStage1.length,
                    deepAnalyzed: Math.min(deepAnalyzed + 1, passedStage1.length),
                    signals: publishedSignals.length,
                    executable: executableSignals.length,
                    executableSymbols: summarizeSignals(executableSignals),
                    avgQuality: publishedSignals.length > 0
                      ? publishedSignals.reduce((acc, s) => acc + s.confidenceScore, 0) / publishedSignals.length
                      : analysis.confidenceScore,
                    progressPercent: passedStage1.length > 0
                      ? Math.min(95, Math.round(35 + ((deepAnalyzed + 1) / passedStage1.length) * 60))
                      : 95
                  }
                }, 'scans');
                logger.info(`[SCAN-V2] Sinal repetido suprimido na UI, mas mantido na fila da Nexus: ${analysis.symbol} (${cooldown.reason})`);
              } else {
                logger.info(`[SCAN-V2] Sinal repetido suprimido: ${cooldown.reason}`);
              }
              continue;
            }
            if (cooldown.allowed) {
              markSignalPublished(analysis);
              recordSignal(analysis, { source: journalSource, decisionStatus: shouldQueueForNexus ? 'EXECUTABLE' : 'PUBLISHED' });
            } else {
              analysis.scanCooldown = cooldown.reason;
              analysis.executionWarnings = [...(analysis.executionWarnings || []), cooldown.reason];
            }
            const quality = analysis.confidenceScore;
            publishedSignals.push(analysis);
            scanFunnel.publishable++;
            if (isFast5mAnalysis) autoscan5mStats.published++;
            scanResults.push(analysis);
            if (scanResults.length > 50) scanResults.shift();
            if (shouldQueueForNexus) {
              executableSignals.push(analysis);
              if (isFast5mAnalysis) autoscan5mStats.queuedForExecution++;
              if (isFast5mAnalysis) await executeFast5mImmediately(analysis);
            }
            const avgQuality = publishedSignals.length > 0
              ? publishedSignals.reduce((acc, s) => acc + s.confidenceScore, 0) / publishedSignals.length
              : quality;

            broadcastScan('SCAN_UPDATE', {
              status: shouldQueueForNexus ? 'ALPHA' : analysis.signalStage,
              detail: shouldQueueForNexus
                ? `Entrada liberada: ${finalist.asset.base} - Score ${quality} (Nexus liberada)`
                : `${translateDecisionReason(analysis.signalStage)}: ${finalist.asset.base} - Score ${quality} (${analysis.setupQuality || 'Setup em formacao'})`,
              stats: {
                analyzed: batch.length,
                total: batch.length,
                routeSize: batch.length,
                universe: rotationEngine.masterList.length,
                candidates: candidates.length,
                finalists: passedStage1.length,
                deepAnalyzed: Math.min(deepAnalyzed + 1, passedStage1.length),
                signals: publishedSignals.length,
                executable: executableSignals.length,
                executableSymbols: summarizeSignals(executableSignals),
                avgQuality,
                progressPercent: passedStage1.length > 0
                  ? Math.min(95, Math.round(35 + ((deepAnalyzed + 1) / passedStage1.length) * 60))
                  : 95
              }
            }, 'scans');

            broadcastScan('SCAN_RESULT', analysis, 'scans');
          } else {
            if (isRadarDisplayCandidate(analysis)) {
              radarDisplayCandidates.push(buildRadarDisplayCandidate(analysis));
            }
            const shouldAuditRejected = analysis.confidenceScore >= 50
              || analysis.blockedByGuard
              || (analysis.executionBlockers || []).length > 0;
            if (shouldAuditRejected) {
              const rejectionReason = analysis.noTradeReason ||
                analysis.executionBlockers?.[0] ||
                analysis.guardReason ||
                analysis.marketRegime?.executionPolicy?.hardBlockers?.[0] ||
                analysis.marketRegime?.executionPolicy?.softBlockers?.[0] ||
                analysis.scoreCalibration?.caps?.[0]?.reason ||
                analysis.setupQuality ||
                'NO_PUBLISHABLE_SETUP';
              incrementReason(scanFunnel.rejectedByReason, rejectionReason);
              recordSignal(analysis, {
                source: `${journalSource}_rejected`,
                decisionStatus: 'REJECTED',
                rejectionReason
              });
            }
            broadcastScan('SCAN_UPDATE', {
              status: 'DADOS',
              detail: `Setup em ${finalist.asset.base} rejeitado por ausência de volume/confluência.`
            }, 'scans');
          }
          }
          scanFunnel.deepCompleted++;
        } catch (err) {
          if (err?.code === 'SCANNER_REQUIRED_DATA_UNAVAILABLE') {
            scanFunnel.requiredDataFailures++;
            incrementReason(scanFunnel.rejectedByReason, 'REQUIRED_5M_15M_DATA_UNAVAILABLE');
          } else {
            scanFunnel.deepErrors++;
            incrementReason(scanFunnel.rejectedByReason, err?.code || 'DEEP_ANALYSIS_ERROR');
          }
          logger.error(`⚠️ [SCAN-V2] Erro na análise profunda de ${finalist.asset.base}: ${err.message}`);
        } finally {
          deepAnalyzed++;
          const avgQuality = publishedSignals.length > 0
            ? publishedSignals.reduce((acc, s) => acc + s.confidenceScore, 0) / publishedSignals.length
            : 0;
          broadcastScan('SCAN_UPDATE', {
            status: 'PROGRESSO',
            detail: `Analise profunda: ${deepAnalyzed}/${passedStage1.length} finalistas (${candidates.length} candidatos de ${batch.length} ativos).`,
            stats: {
              analyzed: batch.length,
              total: batch.length,
              routeSize: batch.length,
              universe: rotationEngine.masterList.length,
              candidates: candidates.length,
              finalists: passedStage1.length,
              deepAnalyzed,
              signals: publishedSignals.length,
              executable: executableSignals.length,
              avgQuality,
              progressPercent: passedStage1.length > 0
                ? Math.min(95, Math.round(35 + (deepAnalyzed / passedStage1.length) * 60))
                : 95
            }
          }, 'scans');
        }
      }));

      const fast5mReachedExecutor = executionDecisions.some(decision => (
        decision.status === 'EXECUTED' || decision.status === 'EXECUTOR_REJECTED'
      ));
      if (fast5mReachedExecutor && shouldShortCircuitForFast5mExecution({
        marketType,
        shouldExecuteNexus,
        isBotActive,
        mode: autoscan5mMode,
        executableSignals
      })) {
        scanFunnel.fast5mExecutionShortCircuit = true;
        scanFunnel.deepSkippedAfterFast5mApproval = Math.max(0, passedStage1.length - deepAnalyzed);
        logger.info(`[SCAN-V2] Contrato FAST_5M aprovado. Encerrando analise profunda ${scanFunnel.deepSkippedAfterFast5mApproval} finalistas antes para preservar a zona de entrada.`);
        break;
      }

      // Atraso de 300ms entre os lotes para imunidade contra o WAF da Binance
      if (i + chunkSize < passedStage1.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }


    // 6. Ranking e Execução Nexus
    const riskConfig = riskGuard.getConfig();
    scanFunnel.scorePolicy = {
      fast5mMinScore: getAutoscan5mMinScore(),
      fast5mExecutionMode: 'SCOUT',
      structural15mRoute: 'RADAR_5M_TRIGGER',
      legacyEliteMinScore: Number(riskConfig.MIN_SCORE_ENTRY || 85),
      legacyEliteOperational: false,
      executorRevalidationRequired: true
    };
    const ranked = rankAssets(executableSignals);
    const legacyElite = getEliteSignals(ranked, riskConfig.MIN_SCORE_ENTRY || 85);
    const autoSignalExecution = getAutoSignalExecutableContracts(ranked, marketType, new Date().toISOString());
    // Fonte oficial para execucao: sinais publicados/prontos pela aba Sinais Automaticos.
    // O executor ainda faz a revalidacao final de preco, stop, TP, idade e risco antes da Binance.
    const autoSignalCandidates = autoSignalExecution.contracts.map(contract => contract.signal);
    const executionRouting = partitionAutoscanExecutionCandidates(autoSignalCandidates, marketType);
    const deferredFuturesSignals = executionRouting.deferToRadar;
    // A structural 15m thesis continues through Radar. Only a clean, aligned
    // FAST_5M contract may request immediate Futures execution.
    const elite = executionRouting.executeNow.filter(signal => {
      const direction = String(signal.rawSignal || signal.direction || '').toUpperCase();
      return !immediateExecutionAttemptKeys.has(`${signal.symbol}:${direction}:${signal.autoscanRoute}`);
    });

    if (shouldExecuteNexus && deferredFuturesSignals.length > 0) {
      for (const signal of deferredFuturesSignals) {
        scanFunnel.deferredToRadar++;
        let radarHandoff = signal.radarHandoff;
        if (radarHandoff?.tracked !== true) {
          scanFunnel.radarHandoffAttempted++;
          radarHandoff = await radarService.addToRadar(signal);
          signal.radarHandoff = radarHandoff;
          if (radarHandoff?.tracked === true) {
            scanFunnel.radarTracked++;
          } else {
            scanFunnel.radarRejected++;
            incrementReason(
              scanFunnel.radarRejectedByReason,
              radarHandoff?.reason || 'RADAR_HANDOFF_NOT_CONFIRMED'
            );
          }
        }
        if (radarHandoff?.tracked === true) {
          scanFunnel.deferredRadarTracked++;
        } else {
          scanFunnel.deferredRadarRejected++;
        }
        executionDecisions.push(buildExecutionDecisionEvent('DEFERRED_TO_RADAR_5M_TRIGGER', signal, {
          reason: radarHandoff?.tracked === true
            ? 'Tese 15m persistida; aguardando gatilho em candle 5m fechado no Radar.'
            : `Tese 15m nao foi persistida no Radar: ${radarHandoff?.reason || 'motivo desconhecido'}.`,
          radarHandoff
        }));
        recordSignal(signal, {
          source: `${journalSource}_deferred_to_radar`,
          decisionStatus: radarHandoff?.tracked === true ? 'WATCHING' : 'EXECUTION_BLOCKED',
          rejectionReason: radarHandoff?.tracked === true ? null : radarHandoff?.reason,
          executionOutcome: radarHandoff?.tracked === true
            ? 'DEFERRED_TO_RADAR_5M_TRIGGER'
            : 'RADAR_HANDOFF_FAILED',
          executionReason: radarHandoff?.tracked === true
            ? 'Tese 15m persistida; aguardando confirmacao 5m do Radar.'
            : `Handoff para o Radar falhou: ${radarHandoff?.reason || 'motivo desconhecido'}.`
        });
      }
      logger.info(`[NEXUS] Handoff 15m->Radar: ${scanFunnel.deferredRadarTracked}/${deferredFuturesSignals.length} teses persistidas para gatilho 5m.`);
    }

    if (executableSignals.length > 0 && elite.length === 0 && deferredFuturesSignals.length === 0) {
      logger.info(`🤖 [NEXUS] ${executableSignals.length} executaveis encontrados, mas nenhum passou no contrato dos Sinais Automaticos para execucao.`);
      for (const signal of executableSignals) {
        executionDecisions.push(buildExecutionDecisionEvent('AUTO_SIGNAL_CONTRACT_BLOCKED', signal, {
          reason: 'Nao passou no contrato dos Sinais Automaticos para execucao.'
        }));
      }
    }

    if (shouldExecuteNexus && traditionalMarket && elite.length > 0) {
      logger.warn(`[NEXUS] ${elite.length} sinais tradicionais detectados, mas nao existe executor compativel habilitado.`);
      for (const signal of elite) {
        executionDecisions.push(buildExecutionDecisionEvent('TRADITIONAL_EXECUTION_NOT_ENABLED', signal, {
          reason: 'Mercado tradicional disponivel somente para analise e sinais.'
        }));
      }
    } else if (shouldExecuteNexus && marketType === 'spot' && elite.length > 0) {
      logger.warn(`[NEXUS] ${elite.length} sinais Spot automaticos detectados, mas execucao real Spot publica permanece bloqueada.`);
      for (const signal of elite) {
        executionDecisions.push(buildExecutionDecisionEvent('SPOT_EXECUTION_NOT_ENABLED', signal, {
          reason: 'Execucao real Spot publica ainda nao esta habilitada.'
        }));
        recordSignal(signal, {
          source: `${journalSource}_execution_blocked`,
          decisionStatus: 'EXECUTION_BLOCKED',
          rejectionReason: 'PUBLIC_SPOT_EXECUTION_NOT_ENABLED',
          executionOutcome: 'SPOT_READY_NOT_EXECUTED',
          executionReason: 'Execucao real Spot publica ainda nao esta habilitada.'
        });
      }
    } else if (shouldExecuteNexus && elite.length > 0) {
      if (isBotActive) {
        const { binanceExecutor } = await import('../binanceExecutor.js');

        // ── SELEÇÃO DOS MELHORES (TOP SELECTION) ──────────────
        const maxSimultaneous = parseInt(riskConfig.maxConcurrentTrades || '3');

        // --- 🛡️ MAPA DE SETORES E POSIÇÕES ATIVAS (P0 PRIORIDADE) ---
        const sectorMap = {
          'MEMES': ['PEPE', 'FLOKI', 'SHIB', 'DOGE', 'WIF', 'BONK', 'BOME', 'PEOPLE'],
          'IA': ['RENDER', 'FET', 'AGIX', 'WLD', 'NEAR', 'FIL', 'GRT', 'IO'],
          'L1_L2': ['SOL', 'AVAX', 'ADA', 'MATIC', 'ARB', 'OP', 'SUI', 'APT', 'INJ', 'FTM'],
          'DEFI': ['LINK', 'UNI', 'AAVE', 'CRV', 'MKR', 'SNX']
        };

        function getSector(sym) {
          if (!sym) return 'GENERAL';
          const clean = sym.toUpperCase().split('/')[0].replace(/[^A-Z0-9]/g, '');
          for (const [sec, coins] of Object.entries(sectorMap)) {
            if (coins.includes(clean)) return sec;
          }
          return 'GENERAL';
        }

        let activeCount = 0;
        const activeSectors = new Set();
        try {
          const activeTrades = await Trade.find({
            mode: 'REAL',
            status: { $in: ['PENDING', 'OPEN'] },
            isManual: { $ne: true }
          }).select('symbol type').lean();
          activeCount = activeTrades.length;
          activeTrades.forEach(trade => {
            activeSectors.add(getSector(trade.symbol));
          });
        } catch (e) {
          logger.warn(`[NEXUS] Erro ao checar trades ativos do Nexus: ${e.message}. Usando 0 como padrao.`);
        }

        const slotsAvailable = Math.max(0, maxSimultaneous - activeCount);

        if (slotsAvailable === 0) {
          logger.info(`🤖 [NEXUS] ${elite.length} sinais automaticos prontos encontrados, mas o limite de ${maxSimultaneous} trades já foi atingido.`);
          for (const signal of elite) {
            executionDecisions.push(buildExecutionDecisionEvent('BLOCKED_MAX_CONCURRENT_TRADES', signal, {
              reason: `Limite de ${maxSimultaneous} trades simultaneos atingido.`,
              maxSimultaneous,
              activeCount
            }));
            recordSignal(signal, {
              source: `${journalSource}_execution_blocked`,
              decisionStatus: 'EXECUTION_BLOCKED',
              rejectionReason: 'MAX_CONCURRENT_TRADES_REACHED',
              executionOutcome: 'BLOCKED_MAX_CONCURRENT_TRADES',
              executionReason: `Limite de ${maxSimultaneous} trades simultaneos atingido.`
            });
          }
        } else {
          // --- 🛡️ FILTRO DE DESCORRELAÇÃO DE SETORES ---
          const selected = [];
          const currentSectors = new Set(activeSectors);

          for (const signal of elite) {
            if (selected.length >= slotsAvailable) break;

            const sigSector = getSector(signal.symbol);
            if (sigSector !== 'GENERAL' && currentSectors.has(sigSector)) {
              logger.info(`🛡️ [CORRELATION GUARD] Sinal automatico ignorado para ${signal.symbol} (Setor ${sigSector} já possui posição ativa).`);
              executionDecisions.push(buildExecutionDecisionEvent('BLOCKED_CORRELATION_GUARD', signal, {
                reason: `Setor ${sigSector} ja possui posicao ativa.`,
                sector: sigSector
              }));
              recordSignal(signal, {
                source: `${journalSource}_execution_blocked`,
                decisionStatus: 'EXECUTION_BLOCKED',
                rejectionReason: 'CORRELATION_GUARD_ACTIVE',
                executionOutcome: 'BLOCKED_CORRELATION_GUARD',
                executionReason: `Setor ${sigSector} ja possui posicao ativa.`
              });
              continue;
            }

            selected.push(signal);
            if (sigSector !== 'GENERAL') currentSectors.add(sigSector);
          }

          logger.info(`🤖 [NEXUS] Selecionados ${selected.length} sinais descorrelacionados de um total de ${elite.length} (Slots disponíveis: ${slotsAvailable}).`);

          for (const signal of selected) {
            const autoSignalContract = buildAutoSignalExecutionContract(signal, {
              market: marketType,
              generatedAt: new Date().toISOString()
            });
            if (!autoSignalContract.allowed) {
              executionDecisions.push(buildExecutionDecisionEvent('AUTO_SIGNAL_CONTRACT_BLOCKED', signal, {
                reason: autoSignalContract.reason
              }));
              recordSignal(signal, {
                source: `${journalSource}_execution_blocked`,
                decisionStatus: 'EXECUTION_BLOCKED',
                rejectionReason: autoSignalContract.reason,
                executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
                executionReason: 'Execucao bloqueada: o sinal nao passou pelo contrato dos Sinais Automaticos.'
              });
              logger.warn(`[NEXUS] Execucao bloqueada para ${signal.symbol}: nao passou pelo contrato dos Sinais Automaticos (${autoSignalContract.reason}).`);
              continue;
            }

            const executionSignal = autoSignalContract.signal;
            logger.info(`🤖 [NEXUS] Executando Sinal Automatico: ${signal.symbol} (Score: ${signal.confidenceScore})`);
            // Nota: executeTrade já faz uma verificação interna final de segurança
            const execution = await binanceExecutor.executeTrade(executionSignal);
            if (execution?.success) {
              executionDecisions.push(buildExecutionDecisionEvent('EXECUTED', executionSignal, {
                reason: execution.mode ? `Ordem aceita (${execution.mode}).` : 'Ordem aceita.'
              }));
              recordSignal(executionSignal, {
                source: `${journalSource}_executed`,
                decisionStatus: 'EXECUTED',
                executionOutcome: 'EXECUTED',
                orderId: execution.orderId,
                exchangeSource: execution.exchange || executionSignal.exchangeSource || null,
                marketType: execution.marketType || executionSignal.marketType || null,
                executionReason: execution.mode ? `Ordem aceita (${execution.mode}).` : 'Ordem aceita.',
                executionMode: execution.mode || executionSignal.executionMode || 'FULL',
                positionSizeMultiplier: execution.positionSizeMultiplier ?? executionSignal.positionSizeMultiplier ?? null
              });
              logger.info(`[NEXUS] Execucao aceita para ${executionSignal.symbol}${execution.mode ? ` (${execution.mode})` : ''}.`);
            } else {
              executionDecisions.push(buildExecutionDecisionEvent('EXECUTOR_REJECTED', executionSignal, {
                reason: execution?.reason || execution?.error || 'UNKNOWN'
              }));
              recordSignal(executionSignal, {
                source: `${journalSource}_execution_blocked`,
                decisionStatus: 'EXECUTION_BLOCKED',
                rejectionReason: execution?.reason || execution?.error || 'EXECUTOR_REJECTED',
                executionOutcome: 'EXECUTOR_REJECTED',
                executionReason: execution?.reason || execution?.error || 'UNKNOWN'
              });
              logger.warn(`[NEXUS] Execucao nao abriu ordem para ${executionSignal.symbol}: ${execution?.reason || execution?.error || 'UNKNOWN'}`);
            }
          }
        }
      } else {
        logger.info(`🤖 [NEXUS] ${elite.length} sinais automaticos prontos detectados, mas o bot está DESLIGADO.`);
        for (const signal of elite) {
          executionDecisions.push(buildExecutionDecisionEvent('BOT_INACTIVE', signal, {
            reason: 'Nexus desligado.'
          }));
          recordSignal(signal, {
            source: `${journalSource}_execution_blocked`,
            decisionStatus: 'EXECUTION_BLOCKED',
            rejectionReason: 'BOT_INACTIVE',
            executionOutcome: 'BOT_INACTIVE',
            executionReason: 'Nexus desligado.'
          });
        }
      }
    } else if (!shouldExecuteNexus && elite.length > 0) {
      logger.info(`🤖 [NEXUS] ${elite.length} sinais automaticos prontos detectados, mas execucao desabilitada para esta chamada.`);
      for (const signal of elite) {
        executionDecisions.push(buildExecutionDecisionEvent('EXECUTION_DISABLED_FOR_CALL', signal, {
          reason: 'Execucao desabilitada para esta chamada.'
        }));
      }
    }

    scanFunnel.executable = executableSignals.length;
    scanFunnel.sentToExecutor = executionDecisions.filter(item => ['EXECUTED', 'EXECUTOR_REJECTED'].includes(item.status)).length;
    scanFunnel.executed = executionDecisions.filter(item => item.status === 'EXECUTED').length;
    scanFunnel.executorRejected = executionDecisions.filter(item => item.status === 'EXECUTOR_REJECTED').length;

    const detail = `Ciclo concluído. ${publishedSignals.length} setups publicados, ${executableSignals.length} executaveis. Proxima rota em breve.`;
    logger.info(`✅ [SCAN-V2] ${detail}`);
    logger.info(`[SCAN-FUNNEL] ${marketType}/${journalSource}: ${JSON.stringify(scanFunnel)}`);

    const sortedRadarCandidates = [...radarDisplayCandidates]
      .sort((a, b) => rankRadarDisplayCandidate(b) - rankRadarDisplayCandidate(a))
      .slice(0, 12);
    const displayResults = scanResults.length > 0 ? scanResults : sortedRadarCandidates;
    const feedResults = [...scanResults, ...sortedRadarCandidates];
    const radarOnly = scanResults.length === 0 && displayResults.length > 0;
    const finalDetail = radarOnly
      ? `Ciclo concluido. Nenhuma entrada pronta, ${displayResults.length} ativos em observacao no radar.`
      : detail;

    const result = {
      analyzed: batch.length,
      candidates: candidates.length,
      finalists: passedStage1.length,
      universe: rotationEngine.masterList.length,
      scanScope,
      signals: publishedSignals.length,
      executable: executableSignals.length,
      displayed: displayResults.length,
      radarOnly,
      radarCandidates: radarDisplayCandidates.length,
      detail: finalDetail,
      results: displayResults,
      feedResults,
      executableSymbols: summarizeSignals(executableSignals),
      autoExecutableSymbols: summarizeSignals(elite),
      legacyEliteSymbols: summarizeSignals(legacyElite),
      eliteSymbols: summarizeSignals(elite),
      executionDecisions,
      funnel: scanFunnel,
      autoscan5m: autoscan5mStats,
      elite
    };

    lastScanError = null;
    androsMetrics.recordScannerCycle({ market: marketType, mode, result: 'success', durationMs: Date.now() - scannerStartedAt, processed: batch.length, rejectedByReason: universePolicyRejections });
    broadcastScan('SCAN_COMPLETE', result, 'scans');
    return result;

  } catch (err) {
    androsMetrics.recordScannerCycle({ market: marketType, mode, result: 'error', durationMs: Date.now() - scannerStartedAt, rejectedByReason: universePolicyRejections });
    lastScanError = err;
    const aborted = err?.code === 'SCAN_ABORTED';
    if (aborted) {
      logger.warn(`[SCAN-V2] ${err.message || 'Varredura abortada.'}`);
    } else {
      logger.error(`❌ [SCAN-V2] Erro fatal: ${err.message}`);
      broadcastScan('SCAN_UPDATE', { status: 'ERRO', detail: err.message || 'Erro interno no Scanner V2.' }, 'scans');
    }
    throw err;
  } finally {
    if (!isolatedScan) {
      isScanning = false;
      isStopRequested = false;
    }
  }
}

function summarizeSignals(signals = []) {
  return signals.map(signal => ({
    symbol: signal.symbol,
    base: signal.asset?.base || String(signal.symbol || '').split('/')[0],
    direction: signal.rawSignal || signal.signal,
    score: signal.confidenceScore,
    stage: signal.signalStage,
    timeframe: signal.decisionTimeframe || signal.executionTF || signal.timeframe || null,
    stageLabel: translateDecisionReason(signal.signalStage),
    regime: signal.marketRegime?.dominantRegime || null,
    reason: signal.noTradeReason || signal.executionBlockers?.[0] || signal.signalReason || null,
    displayReason: translateDecisionReason(signal.noTradeReason || signal.executionBlockers?.[0] || signal.signalReason || '')
  }));
}

function buildExecutionDecisionEvent(status, signal = {}, meta = {}) {
  const reason = meta.reason || null;
  return {
    status,
    statusLabel: translateDecisionReason(status),
    symbol: signal.symbol,
    base: signal.asset?.base || String(signal.symbol || '').split('/')[0],
    direction: signal.rawSignal || signal.signal,
    score: signal.confidenceScore,
    stage: signal.signalStage,
    stageLabel: translateDecisionReason(signal.signalStage),
    regime: signal.marketRegime?.dominantRegime || null,
    reason,
    displayReason: translateDecisionReason(reason || status),
    maxSimultaneous: meta.maxSimultaneous,
    activeCount: meta.activeCount,
    sector: meta.sector
  };
}

/**
 * Executa uma varredura em tempo real em milissegundos para um unico ativo.
 * Gatilhado pelo fechamento de vela no WebSocket.
 */
export async function runRealTimeScanForSymbol(symbol, timeframe = '1h') {
  try {
    const symbolFormatted = exchange.normalizeSymbol(symbol, 'futures');
    const marketType = 'futures';

    // 1. Verificar se o bot ou a execucao e permitida
    const botStatus = await Settings.findOne({ key: 'bot_active' });
    const isBotActive = botStatus && botStatus.value === true;

    // 2. Carregar configuracoes do scan
    const scanSettings = await Settings.findOne({ key: 'scan_config' }) || { value: { mode: 'GLOBAL', focusedAssets: [] } };
    const scanMode = scanSettings.value.mode || 'GLOBAL';
    const focusedAssets = scanSettings.value.focusedAssets || [];

    const base = symbol.split('/')[0].replace(':USDT', '');
    const isFocused = scanMode === 'FOCUS' && focusedAssets.includes(base);

    // 3. Buscar dados de mercado frescos da exchange via REST em paralelo (apenas para este simbolo)
    logger.info(`⚡ [REAL-TIME SCAN] Buscando dados de mercado frescos para ${symbolFormatted}...`);
    const client = exchange.getClient('binance', marketType);

    const tickerTiming = { requestedAt: Date.now(), receivedAt: null };
    const [ticker, k5m, k15m, k1h, k4h, k1d, k1w, derivatives] = await Promise.all([
      client.fetchTicker(symbolFormatted).then(value => { tickerTiming.receivedAt = Date.now(); return value; }),
      exchange.fetchOHLCV(symbolFormatted, '5m', ANALYSIS_FETCH_LIMITS['5m'], 'binance', marketType),
      exchange.fetchOHLCV(symbolFormatted, '15m', ANALYSIS_FETCH_LIMITS['15m'], 'binance', marketType),
      exchange.fetchOHLCV(symbolFormatted, '1h', ANALYSIS_FETCH_LIMITS['1h'], 'binance', marketType),
      exchange.fetchOHLCV(symbolFormatted, '4h', ANALYSIS_FETCH_LIMITS['4h'], 'binance', marketType).catch(() => []),
      exchange.fetchOHLCV(symbolFormatted, '1d', ANALYSIS_FETCH_LIMITS['1d'], 'binance', marketType).catch(() => []),
      exchange.fetchOHLCV(symbolFormatted, '1w', 52, 'binance', marketType).catch(() => []),
      exchange.fetchDerivatives(symbolFormatted, 'binance', marketType)
        .then(markDerivativesAvailable)
        .catch(() => buildUnavailableDerivatives())
    ]);

    if (!k1h || k1h.length < 20 || !k15m || k15m.length < 20) {
      logger.warn(`⚠️ [REAL-TIME SCAN] Dados insuficientes para analisar ${symbolFormatted}. Ignorando.`);
      return null;
    }

    try {
      derivatives.orderFlow = await exchange.fetchAggressorFlow(symbolFormatted, 'binance', marketType);
    } catch (flowErr) {
      derivatives.orderFlow = { available: false, reason: flowErr.message };
    }

    const analysisData = {
      ticker: { ...normalizeTickerVolume(ticker, symbolFormatted, tickerTiming), lastPrice: ticker.last, priceChangePercent: ticker.percentage },
      klines5m: k5m,
      klines15m: k15m,
      klines1h: k1h,
      klines4h: k4h,
      klines1d: k1d,
      klines1w: k1w,
      derivatives
    };

    // 4. Executar a analise unificada (analyzeAsset)
    const targetTimeframe = requiresFuturesRadarTrigger(marketType)
      ? FUTURES_ANALYSIS_TIMEFRAME
      : (timeframe === '15m' ? '15m' : 'multi');
    const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, 'binance', marketType, targetTimeframe, {
      skipAI: true,
      source: 'websocket_realtime_scan',
      useMtfConfluence: true
    });

    // 5. Adicionar/Promover no Radar se for promissor
    await radarService.addToRadar(analysis);

    const isDirectionalSignal = analysis.rawSignal === 'LONG' || analysis.rawSignal === 'SHORT';
    const shouldPublishSetup = shouldPublishScannerSetup(analysis);
    const shouldQueueForNexus = analysis.isExecutable === true && isDirectionalSignal;

    if (shouldPublishSetup) {
      const cooldown = canPublishSignal(analysis);
      if (!cooldown.allowed) {
        logger.info(`[REAL-TIME SCAN] Sinal repetido suprimido por cooldown para ${symbolFormatted}`);
        return analysis;
      }

      markSignalPublished(analysis);
      recordSignal(analysis, { source: 'websocket_realtime_scan', decisionStatus: shouldQueueForNexus ? 'EXECUTABLE' : 'PUBLISHED' });

      const quality = analysis.confidenceScore;
      logger.info(`🎯 [REAL-TIME SCAN] Setup detectado em ${symbolFormatted} | Direcao: ${analysis.rawSignal} | Score: ${quality}`);

      // Emitir via WebSocket para UI
      webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');

      // 6. Execucao pelo Nexus
      if (shouldQueueForNexus) {
        if (requiresFuturesRadarTrigger(marketType)) {
          recordSignal(analysis, {
            source: 'realtime_scan_deferred_to_radar',
            decisionStatus: 'WATCHING',
            executionOutcome: 'DEFERRED_TO_RADAR_5M_TRIGGER',
            executionReason: 'Tese 15m congelada; aguardando confirmacao 5m do Radar.'
          });
          logger.info(`[REAL-TIME SCAN] Tese Futures ${analysis.symbol} encaminhada ao gatilho Radar 5m.`);
          return analysis;
        }
        if (isBotActive) {
          const riskConfig = riskGuard.getConfig();
          const maxSimultaneous = parseInt(riskConfig.maxConcurrentTrades || '3');

          // --- 🛡️ MAPA DE SETORES E POSIÇÕES ATIVAS ---
          const sectorMap = {
            'MEMES': ['PEPE', 'FLOKI', 'SHIB', 'DOGE', 'WIF', 'BONK', 'BOME', 'PEOPLE'],
            'IA': ['RENDER', 'FET', 'AGIX', 'WLD', 'NEAR', 'FIL', 'GRT', 'IO'],
            'L1_L2': ['SOL', 'AVAX', 'ADA', 'MATIC', 'ARB', 'OP', 'SUI', 'APT', 'INJ', 'FTM'],
            'DEFI': ['LINK', 'UNI', 'AAVE', 'CRV', 'MKR', 'SNX']
          };

          const getSector = (sym) => {
            if (!sym) return 'GENERAL';
            const clean = sym.toUpperCase().split('/')[0].replace(/[^A-Z0-9]/g, '');
            for (const [sec, coins] of Object.entries(sectorMap)) {
              if (coins.includes(clean)) return sec;
            }
            return 'GENERAL';
          };

          let activeCount = 0;
          const activeSectors = new Set();
          try {
            const activeTrades = await Trade.find({
              mode: 'REAL',
              status: { $in: ['PENDING', 'OPEN'] },
              isManual: { $ne: true }
            }).select('symbol type').lean();
            activeCount = activeTrades.length;
            activeTrades.forEach(trade => {
              activeSectors.add(getSector(trade.symbol));
            });
          } catch (e) {
            logger.warn(`[REAL-TIME SCAN] Erro ao checar trades ativos: ${e.message}`);
          }

          const slotsAvailable = Math.max(0, maxSimultaneous - activeCount);
          const sigSector = getSector(analysis.symbol);

          if (slotsAvailable === 0) {
            logger.info(`🤖 [REAL-TIME SCAN] Sinal executavel, mas limite de ${maxSimultaneous} trades ja foi atingido.`);
            recordSignal(analysis, {
              source: 'realtime_scan_blocked',
              decisionStatus: 'EXECUTION_BLOCKED',
              rejectionReason: 'MAX_CONCURRENT_TRADES_REACHED',
              executionOutcome: 'BLOCKED_MAX_CONCURRENT_TRADES',
              executionReason: `Limite de ${maxSimultaneous} trades simultaneos atingido.`
            });
          } else if (sigSector !== 'GENERAL' && activeSectors.has(sigSector)) {
            logger.info(`🛡️ [REAL-TIME SCAN] [CORRELATION GUARD] Sinal ignorado para ${analysis.symbol} (Setor ${sigSector} ja possui posicao ativa).`);
            recordSignal(analysis, {
              source: 'realtime_scan_blocked',
              decisionStatus: 'EXECUTION_BLOCKED',
              rejectionReason: 'CORRELATION_GUARD_ACTIVE',
              executionOutcome: 'BLOCKED_CORRELATION_GUARD',
              executionReason: `Setor ${sigSector} ja possui posicao ativa.`
            });
          } else {
            // Executar
            const { binanceExecutor } = await import('../binanceExecutor.js');
            const autoSignalContract = buildAutoSignalExecutionContract(analysis, {
              market: marketType,
              generatedAt: new Date().toISOString()
            });
            if (!autoSignalContract.allowed) {
              recordSignal(analysis, {
                source: 'realtime_scan_blocked',
                decisionStatus: 'EXECUTION_BLOCKED',
                rejectionReason: autoSignalContract.reason,
                executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
                executionReason: 'Execucao bloqueada: o sinal nao passou pelo contrato dos Sinais Automaticos.'
              });
              logger.warn(`[REAL-TIME SCAN] [NEXUS] Execucao bloqueada para ${analysis.symbol}: nao passou pelo contrato dos Sinais Automaticos (${autoSignalContract.reason}).`);
              return analysis;
            }
            const executionSignal = autoSignalContract.signal;
            logger.info(`🤖 [REAL-TIME SCAN] [NEXUS] Executando TOP SIGNAL em tempo real: ${analysis.symbol} (Score: ${analysis.confidenceScore})`);
            const execution = await binanceExecutor.executeTrade(executionSignal);
            if (execution?.success) {
              recordSignal(executionSignal, {
                source: 'realtime_scan_executed',
                decisionStatus: 'EXECUTED',
                executionOutcome: 'EXECUTED',
                orderId: execution.orderId,
                exchangeSource: execution.exchange || executionSignal.exchangeSource || null,
                marketType: execution.marketType || executionSignal.marketType || null,
                executionReason: 'Ordem aceita via scan real-time.',
                executionMode: 'FULL'
              });
            } else {
              logger.warn(`[REAL-TIME SCAN] [NEXUS] Execucao rejeitada pelo binanceExecutor: ${execution?.reason || 'UNKNOWN'}`);
            }
          }
        } else {
          logger.info(`🤖 [REAL-TIME SCAN] Sinal executavel detectado para ${analysis.symbol}, mas o bot esta inativo.`);
        }
      }
    }

    return analysis;
  } catch (err) {
    logger.error(`❌ [REAL-TIME SCAN] Erro na varredura em tempo real para ${symbol}: ${err.message}`);
    return null;
  }
}

function adaptTraditionalAnalysisToSignal(rawAnalysis = {}, marketType = 'forex', symbol = '') {
  const finalBias = String(rawAnalysis.finalBias || 'neutral').toUpperCase();
  const direction = finalBias === 'BULLISH' ? 'LONG' : finalBias === 'BEARISH' ? 'SHORT' : 'NEUTRAL';
  const score = Number(rawAnalysis.finalScore || rawAnalysis.technicalAnalysis?.score || 70);

  const price = Number(
    rawAnalysis.technicalAnalysis?.indicators?.price ?? 
    rawAnalysis.technicalAnalysis?.price ?? 
    0
  );

  const supportResistance = (rawAnalysis.technicalAnalysis?.supportResistance || [])
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  const tradePlan = buildTraditionalTradePlan({
    marketType,
    symbol,
    direction,
    price,
    supportResistance
  });
  const stopLoss = tradePlan.stopLoss || 0;
  const takeProfit1 = tradePlan.takeProfit1 || 0;
  const takeProfit2 = tradePlan.takeProfit2 || 0;
  const takeProfit3 = tradePlan.takeProfit3 || 0;
  const riskReward = tradePlan.riskReward || 0;

  const setupType = marketType === 'forex' ? 'Carry Trade / FX Setup' 
    : marketType === 'stock' ? 'Earnings / Equity Setup' 
    : 'Macro Commodity Setup';

  const invalidationReason = direction === 'LONG'
    ? `Invalidação do viés de alta se o preço cruzar abaixo do stop em ${stopLoss}.`
    : `Invalidação do viés de baixa se o preço cruzar acima do stop em ${stopLoss}.`;

  const reason = rawAnalysis.aiSummary || rawAnalysis.technicalAnalysis?.summary || 'Confluência macro/técnica aprovada pelo Autoscan.';

  const isExecutable = false;
  const signalStage = tradePlan.valid
    ? (score >= 80 ? 'ENTRY' : 'SETUP')
    : 'WATCHING';
  const executionBlockers = tradePlan.valid
    ? []
    : ['TRADITIONAL_TRADE_PLAN_NOT_OPERATIONAL', ...(tradePlan.blockers || [])];
  const executionWarnings = [
    'Mercado tradicional. Apenas sinais informativos.',
    ...(tradePlan.warnings || []),
    ...(tradePlan.targetSource === 'volatility_projection' ? ['TRADITIONAL_TARGET_PROJECTED_NOT_STRUCTURAL'] : []),
    ...(String(tradePlan.stopSource || '').includes('volatility') ? ['TRADITIONAL_STOP_PROJECTED_NOT_STRUCTURAL'] : [])
  ];

  return {
    symbol,
    marketType,
    direction,
    rawSignal: direction,
    signalStage,
    isExecutable,
    confidenceScore: score,
    score,
    setupType,
    timeframe: '1d',
    entryPrice: tradePlan.entry || price,
    entry: tradePlan.entry || price,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskReward,
    tradeStrategy: {
      entry: tradePlan.entry || price,
      plannedEntry: tradePlan.entry || price,
      stopLoss,
      takeProfit: takeProfit1,
      takeProfit2,
      takeProfit3,
      riskReward,
      netRiskReward: tradePlan.netRiskReward || 0,
      tpSource: tradePlan.targetSource || 'traditional_plan',
      stopLossReason: `Plano tradicional por ${tradePlan.stopSource || 'estrutura indisponivel'}.`,
      takeProfitReason: `Alvo tradicional por ${tradePlan.targetSource || 'estrutura indisponivel'}.`,
      hasStructuralTarget: tradePlan.targetSource === 'structure',
      hasStructuralTP1: tradePlan.targetSource === 'structure',
      traditionalTradePlan: tradePlan
    },
    invalidation: invalidationReason,
    invalidationReason,
    reason,
    signalReason: reason,
    detectedAt: new Date().toISOString(),
    blockedByGuard: executionBlockers.length > 0,
    executionBlockers,
    executionWarnings,
    isMock: rawAnalysis.isMock || false,
    source: rawAnalysis.source || 'yahoo_finance_adapter'
  };
}
