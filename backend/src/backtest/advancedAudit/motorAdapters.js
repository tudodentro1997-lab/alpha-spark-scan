import { analyzeAsset, stageOneQuickScan } from '../../services/analysis/index.js';
import { buildAutoSignalFeedItem } from '../../services/autoSignalFeedService.js';
import { buildExecutionWatcherDecision } from '../../services/scanner/executionWatcher.js';
import {
  AUDIT_ENGINES,
  nexusScoreAction,
  normalizeAuditDirection,
  normalizeEngineDecision
} from './auditTaxonomy.js';

function closed(candles = []) {
  return Array.isArray(candles) && candles.length > 1 ? candles.slice(0, -1) : [];
}

function baseAsset(symbol, input = {}) {
  const compact = String(symbol || '').replace('/', '').toUpperCase();
  return {
    symbol,
    base: compact.replace(/USDT$/, ''),
    quote: 'USDT',
    volume24h: Number(input.ticker?.quoteVolume || 0),
    change24h: Number(input.ticker?.priceChangePercent || 0),
    price: Number(input.ticker?.lastPrice || input.ticker?.last || 0),
    source: 'binance'
  };
}

function analysisOptions(options = {}) {
  return {
    ...options,
    backtestMode: true,
    skipAI: true,
    skipAutoLearner: true,
    btcBias: options.btcBias || { trend1h: 'neutral', trend4h: 'neutral', change24h: 0 },
    disableNexusAgentsShadow: true
  };
}

function preserveAnalysisAsNoTrade(analysis, audit, blocker) {
  return {
    ...analysis,
    rawSignal: 'NO_TRADE',
    direction: 'NO_TRADE',
    signal: 'Aguardar',
    signalStage: audit.stage || 'NEUTRAL',
    opportunityState: audit.stage || 'NO_OPPORTUNITY',
    isExecutable: false,
    executionMode: 'WATCH',
    confidenceScore: Number(audit.score || analysis.confidenceScore || 0),
    executionBlockers: [...new Set([...(analysis.executionBlockers || []), blocker])],
    advancedAudit: audit
  };
}

function applyExecutableOverlay(analysis, normalized, advancedAudit) {
  const targets = normalized.targets || [];
  return {
    ...analysis,
    rawSignal: normalized.direction,
    direction: normalized.direction,
    signal: normalized.direction,
    signalStage: normalized.stage,
    opportunityState: normalized.stage,
    isExecutable: normalized.executable,
    executionMode: advancedAudit.executionMode || (normalized.executable ? 'FULL' : 'WATCH'),
    confidenceScore: normalized.score,
    entryPrice: normalized.entry || analysis.entryPrice || 0,
    stopLoss: normalized.stop || analysis.stopLoss || analysis.tradeStrategy?.stopLoss || 0,
    takeProfit1: targets[0] || analysis.takeProfit1 || analysis.tradeStrategy?.takeProfit || 0,
    takeProfit2: targets[1] || analysis.takeProfit2 || analysis.tradeStrategy?.takeProfit2 || 0,
    takeProfit3: targets[2] || analysis.takeProfit3 || analysis.tradeStrategy?.takeProfit3 || 0,
    advancedAudit
  };
}

export function createManualReplayAdapter(config = {}) {
  return async function manualReplayAdapter(symbol, input, exchangeName, marketType, targetTimeframe, options = {}) {
    const analysis = await analyzeAsset(
      symbol,
      input,
      exchangeName,
      marketType,
      targetTimeframe,
      {
        ...analysisOptions({ ...options, ...config.analysisOptions }),
        manualSelectedTimeframe: targetTimeframe,
        requestedTimeframe: targetTimeframe,
        disableNexusAgentsShadow: true
      }
    );
    const normalized = normalizeEngineDecision({ engine: AUDIT_ENGINES.MANUAL, analysis });
    return applyExecutableOverlay(analysis, normalized, {
      engine: AUDIT_ENGINES.MANUAL,
      decisionTimeframe: targetTimeframe,
      engineAnalysisTargetTimeframe: targetTimeframe,
      isolation: 'NEXUS_SHADOW_DISABLED',
      normalized
    });
  };
}

export function createAutomaticReplayAdapter(config = {}) {
  const scanMode = String(config.scanMode || 'safe').toLowerCase() === 'aggressive' ? 'aggressive' : 'safe';
  return async function automaticReplayAdapter(symbol, input, exchangeName, marketType, targetTimeframe, options = {}) {
    const asset = baseAsset(symbol, input);
    const oneHour = closed(input.klines1h);
    const screen = stageOneQuickScan(asset, oneHour, { mode: scanMode });

    // A analise completa e calculada como oracle de auditoria para medir oportunidades perdidas,
    // mas nao pode autorizar sinal quando a triagem oficial rejeita o ativo.
    const analysis = await analyzeAsset(
      symbol,
      input,
      exchangeName,
      marketType,
      'multi',
      {
        ...analysisOptions({ ...options, ...config.analysisOptions }),
        requestedTimeframe: targetTimeframe,
        triggerTimeframe: targetTimeframe === '4h' ? '1h' : targetTimeframe,
        disableNexusAgentsShadow: true
      }
    );

    if (!screen?.pass) {
      return preserveAnalysisAsNoTrade(analysis, {
        engine: AUDIT_ENGINES.AUTOMATIC,
        decisionTimeframe: targetTimeframe,
        engineAnalysisTargetTimeframe: 'multi',
        stage: 'STAGE_ONE_REJECTED',
        score: Number(screen?.score || 0),
        stageOne: screen,
        oracleDirection: normalizeAuditDirection(analysis.rawSignal || analysis.direction),
        oracleScore: Number(analysis.confidenceScore || 0),
        isolation: 'AUTO_STAGE_ONE_THEN_MULTI_ANALYSIS'
      }, 'AUTO_STAGE_ONE_REJECTED');
    }

    const feedItem = buildAutoSignalFeedItem(analysis, {
      market: marketType,
      mode: scanMode,
      generatedAt: new Date(Number(analysis.marketSnapshot?.asOfTime || Date.now())).toISOString()
    });
    const normalized = normalizeEngineDecision({ engine: AUDIT_ENGINES.AUTOMATIC, analysis, feedItem });
    if (!feedItem) {
      return preserveAnalysisAsNoTrade(analysis, {
        engine: AUDIT_ENGINES.AUTOMATIC,
        decisionTimeframe: targetTimeframe,
        engineAnalysisTargetTimeframe: 'multi',
        stage: 'AUTO_FEED_REJECTED',
        score: normalized.score,
        stageOne: screen,
        normalized,
        isolation: 'AUTO_FEED_CONTRACT_APPLIED'
      }, 'AUTO_SIGNAL_FEED_REJECTED');
    }

    return applyExecutableOverlay(analysis, {
      ...normalized,
      stage: feedItem.readyToTrade ? 'EXECUTABLE' : 'SETUP',
      executable: feedItem.readyToTrade === true
    }, {
      engine: AUDIT_ENGINES.AUTOMATIC,
      decisionTimeframe: targetTimeframe,
      engineAnalysisTargetTimeframe: 'multi',
      scanMode,
      stageOne: screen,
      feedItem,
      normalized,
      isolation: 'AUTO_STAGE_ONE_AND_FEED_CONTRACT'
    });
  };
}

export function createNexusReplayAdapter(config = {}) {
  const previousPlans = new Map();
  const thresholds = {
    radarMinScore: 50,
    scoutCandidateMinScore: 50,
    microScoutMinScore: 65,
    scoutMinScore: 75,
    alphaEntryScore: 85,
    microScoutSizeMultiplier: 0.3,
    scoutSizeMultiplier: 0.6,
    ...(config.thresholds || {})
  };

  return async function nexusReplayAdapter(symbol, input, exchangeName, marketType, targetTimeframe, options = {}) {
    const analysis = await analyzeAsset(
      symbol,
      input,
      exchangeName,
      marketType,
      'multi',
      {
        ...analysisOptions({ ...options, ...config.analysisOptions }),
        requestedTimeframe: targetTimeframe,
        triggerTimeframe: targetTimeframe === '4h' ? '1h' : targetTimeframe,
        disableNexusAgentsShadow: false
      }
    );

    const previousPlan = previousPlans.get(symbol) || null;
    const watcher = buildExecutionWatcherDecision(analysis, previousPlan, thresholds);
    previousPlans.set(symbol, watcher);
    const normalized = normalizeEngineDecision({ engine: AUDIT_ENGINES.NEXUS, analysis, watcher });
    const scoreAction = nexusScoreAction(normalized.score);
    const agentsFinal = analysis.nexusAgentsShadow?.final || null;
    const agentsDirection = normalizeAuditDirection(agentsFinal?.finalDirection);
    const direction = normalized.direction !== 'NO_TRADE' ? normalized.direction : agentsDirection;
    const executable = Boolean(watcher?.readyToExecute || watcher?.scoutReady);
    const executionMode = watcher?.readyToExecute ? 'FULL' : watcher?.scoutReady ? 'SCOUT' : 'WATCH';

    if (direction === 'NO_TRADE') {
      return preserveAnalysisAsNoTrade(analysis, {
        engine: AUDIT_ENGINES.NEXUS,
        decisionTimeframe: targetTimeframe,
        engineAnalysisTargetTimeframe: 'multi',
        stage: watcher?.state || 'WATCHING',
        score: normalized.score,
        watcher,
        scoreAction,
        agentsFinal,
        previousPlan,
        isolation: 'PURE_WATCHER_NO_DB_NO_EXECUTION'
      }, 'NEXUS_NO_DIRECTIONAL_THESIS');
    }

    return applyExecutableOverlay(analysis, {
      ...normalized,
      direction,
      stage: watcher?.state || (executable ? 'READY_TO_EXECUTE' : 'WATCHING'),
      executable
    }, {
      engine: AUDIT_ENGINES.NEXUS,
      decisionTimeframe: targetTimeframe,
      engineAnalysisTargetTimeframe: 'multi',
      executionMode,
      watcher,
      scoreAction,
      agentsFinal,
      previousPlan,
      isolation: 'PURE_WATCHER_NO_DB_NO_PUBLIC_SIGNAL_NO_ORDER'
    });
  };
}

export function createMotorReplayAdapter(engine, config = {}) {
  const normalized = String(engine || '').toUpperCase();
  if (normalized === AUDIT_ENGINES.MANUAL) return createManualReplayAdapter(config);
  if (normalized === AUDIT_ENGINES.AUTOMATIC) return createAutomaticReplayAdapter(config);
  if (normalized === AUDIT_ENGINES.NEXUS) return createNexusReplayAdapter(config);
  throw new Error(`AUDIT_ENGINE_INVALID:${engine}`);
}
