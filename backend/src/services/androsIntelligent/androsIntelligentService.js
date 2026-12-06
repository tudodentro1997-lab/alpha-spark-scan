import {
  AndrosIntelligentAsset,
  AndrosIntelligentCandle,
  AndrosIntelligentSnapshot,
  AndrosIntelligentObservation,
  AndrosIntelligentOutcome,
  AndrosIntelligentPattern,
  AndrosIntelligentReport,
  AndrosIntelligentTimeline,
  AndrosIntelligentLearningStat,
  AndrosIntelligentMarketStatePattern,
  AndrosIntelligentPatternAggregate
} from './androsIntelligentStorageModels.js';
import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import {
  ANDROS_INTELLIGENT_FIXED_ASSETS,
  ANDROS_INTELLIGENT_MARKET_TYPE,
  ANDROS_INTELLIGENT_PROVIDER_PRIORITY,
  ANDROS_INTELLIGENT_TIMEFRAMES,
  getAndrosIntelligentAssetConcurrency,
  getAndrosIntelligentCycleMinutes,
  getAndrosIntelligentMaxAssetsPerCycle,
  getAndrosIntelligentEnabledSetting,
  isAndrosIntelligentEnabled,
  normalizeAndrosAssetSymbol,
  timeframeToMs
} from './androsIntelligentConfig.js';
import { androsIntelligentRateLimiter } from './androsIntelligentRateLimiter.js';
import {
  buildAndrosIntelligentSnapshot,
  classifyLearnedPatternConfidence,
  detectAndrosIntelligentObservations,
  evaluateAndrosIntelligentOutcome,
  selectAndrosFutureCandles
} from './androsIntelligentBrain.js';
import { buildAndrosMovementTimeline } from './androsIntelligentTimeline.js';
import {
  classifySampleStage,
  listLearningStats,
  updateLearningStatsFromTimeline
} from './androsIntelligentStatsService.js';
import {
  listMarketStatePatterns,
  updateMarketStatePatternsFromTimeline
} from './androsIntelligentMarketStateService.js';
import {
  listPatternAggregates,
  updatePatternAggregatesFromTimeline
} from './androsIntelligentPatternAggregateService.js';
import { findSimilarHistoricalPatterns } from './androsIntelligentSimilarityService.js';
import { getAndrosIntelligentLocalStorageStatus } from './androsIntelligentLocalStore.js';

class AndrosIntelligentService {
  constructor() {
    this.running = false;
    this.lastCycle = null;
    this.lastError = null;
  }

  getStatus() {
    const intervalMinutes = getAndrosIntelligentCycleMinutes();
    const maxAssetsPerCycle = getAndrosIntelligentMaxAssetsPerCycle();
    const assetConcurrency = getAndrosIntelligentAssetConcurrency();
    const estimatedCyclesPerHour = 60 / intervalMinutes;
    return {
      enabled: isAndrosIntelligentEnabled(),
      running: this.running,
      lastCycle: this.lastCycle,
      lastError: this.lastError,
      intervalMinutes,
      maxAssetsPerCycle,
      assetConcurrency,
      estimatedCyclesPerHour,
      estimatedAssetsPerHour: estimatedCyclesPerHour * maxAssetsPerCycle,
      providerHealth: androsIntelligentRateLimiter.getHealth(),
      storage: getAndrosIntelligentLocalStorageStatus(),
      brain: 'andros_ia_inteligente',
      isolatedFrom: 'andros_ui_brand'
    };
  }

  async ensureFixedAssets() {
    const operations = [];
    for (const [market, symbols] of Object.entries(ANDROS_INTELLIGENT_FIXED_ASSETS)) {
      for (const symbol of symbols) {
        const normalized = normalizeAndrosAssetSymbol(symbol);
        const [base, quote] = normalized.includes('/') ? normalized.split('/') : [normalized, null];
        operations.push({
          updateOne: {
            filter: { market, symbol: normalized },
            update: {
              $setOnInsert: {
                market,
                symbol: normalized,
                base,
                quote,
                providerPriority: ANDROS_INTELLIGENT_PROVIDER_PRIORITY[market] || ['yahoo'],
                enabled: true,
                fixed: true,
                tags: buildAssetTags(market, normalized)
              }
            },
            upsert: true
          }
        });
      }
    }
    if (operations.length) await AndrosIntelligentAsset.bulkWrite(operations, { ordered: false });
    return AndrosIntelligentAsset.find({ fixed: true }).sort({ market: 1, symbol: 1 }).lean();
  }

  async addAsset(payload = {}) {
    const market = String(payload.market || '').toLowerCase();
    const symbol = normalizeAndrosAssetSymbol(payload.symbol);
    if (!ANDROS_INTELLIGENT_FIXED_ASSETS[market]) {
      throw new Error('Mercado invalido para o Andros IA Inteligente.');
    }
    if (!symbol) throw new Error('Ativo invalido.');
    const [base, quote] = symbol.includes('/') ? symbol.split('/') : [symbol, null];
    return AndrosIntelligentAsset.findOneAndUpdate(
      { market, symbol },
      {
        market,
        symbol,
        base,
        quote,
        providerPriority: payload.providerPriority || ANDROS_INTELLIGENT_PROVIDER_PRIORITY[market] || ['yahoo'],
        enabled: payload.enabled !== false,
        fixed: Boolean(payload.fixed),
        tags: payload.tags || buildAssetTags(market, symbol),
        notes: payload.notes || null
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  }

  async runObservationCycle(options = {}) {
    if (this.running) {
      return { success: false, skipped: 'ANDROS_INTELLIGENT_ALREADY_RUNNING', status: this.getStatus() };
    }

    this.running = true;
    const startedAt = new Date();
    const markets = normalizeMarkets(options.markets || options.market || ['crypto', 'forex', 'stock', 'commodity']);
    const maxAssets = Number(options.maxAssets || getAndrosIntelligentMaxAssetsPerCycle());
    const assetConcurrency = Number(options.assetConcurrency || getAndrosIntelligentAssetConcurrency());
    const summary = { startedAt, markets, maxAssets, assetConcurrency, assetsProcessed: 0, snapshots: 0, observations: 0, outcomes: 0, timelinesCompleted: 0, patternsUpdated: 0, patternAggregatesUpdated: 0, patternAggregateSkipped: 0, errors: [] };

    try {
      await this.ensureFixedAssets();
      await this.resolveOpenOutcomes({ limit: 300 });
      summary.timelinesCompleted = await this.completePendingTimelines({ limit: 300 });

      const assets = await AndrosIntelligentAsset.find({ enabled: true, market: { $in: markets } })
        .sort({ fixed: -1, updatedAt: 1 })
        .limit(Math.max(1, maxAssets))
        .lean();

      await runWithConcurrency(assets, assetConcurrency, async (asset) => {
        try {
          const result = await this.observeAsset(asset);
          summary.assetsProcessed += 1;
          summary.snapshots += result.snapshot ? 1 : 0;
          summary.observations += result.observations;
        } catch (error) {
          summary.errors.push({ symbol: asset.symbol, market: asset.market, error: error.message });
          logger.warn(`[ANDROS-IA-INTELIGENTE] Falha ao observar ${asset.market}:${asset.symbol}: ${error.message}`);
        }
      });

      const learning = await this.updateLearnedPatterns({ limit: 200 });
      const aggregateBackfill = await this.backfillPatternAggregates({ limit: 250 });
      summary.patternsUpdated = learning.updated;
      summary.patternAggregatesUpdated = aggregateBackfill.updated;
      summary.patternAggregateSkipped = aggregateBackfill.skipped;
      summary.outcomes = await AndrosIntelligentOutcome.countDocuments({ createdAt: { $gte: startedAt } });

      // Limpeza de candles baixados para economizar espaço
      try {
        const deleteCutoff = new Date(Date.now() - 10 * 60 * 1000); // Remove candles persistidos ha mais de 10 minutos
        const deleteResult = await AndrosIntelligentCandle.deleteMany({ updatedAt: { $lt: deleteCutoff } });
        if (deleteResult.deletedCount > 0) {
          logger.info(`🧹 [ANDROS-IA] Limpeza: ${deleteResult.deletedCount} candles antigos deletados para liberar espaço.`);
        }
      } catch (err) {
        logger.warn(`⚠️ [ANDROS-IA] Falha ao limpar candles antigos: ${err.message}`);
      }

      this.lastCycle = { ...summary, finishedAt: new Date() };
      this.lastError = null;
      return { success: true, ...this.lastCycle };
    } catch (error) {
      this.lastError = error.message;
      logger.error(`[ANDROS-IA-INTELIGENTE] Ciclo falhou: ${error.message}`);
      return { success: false, error: error.message, ...summary };
    } finally {
      this.running = false;
    }
  }

  async observeAsset(asset) {
    const candlesByTimeframe = {};
    const collectionErrors = [];
    for (const timeframe of ANDROS_INTELLIGENT_TIMEFRAMES) {
      try {
        const candles = await this.fetchCandlesWithCache(asset, timeframe, 220);
        if (candles.length >= 35) candlesByTimeframe[timeframe] = candles;
      } catch (error) {
        const message = error?.message || String(error);
        collectionErrors.push({
          market: asset.market,
          symbol: asset.symbol,
          timeframe,
          error: message,
          timestamp: new Date()
        });
        logger.warn(`[ANDROS-IA-INTELIGENTE] Timeframe ${timeframe} indisponivel para ${asset.market}:${asset.symbol}; ciclo continua. ${message}`);
      }
    }

    const snapshotPayload = buildAndrosIntelligentSnapshot({
      market: asset.market,
      symbol: asset.symbol,
      candlesByTimeframe,
      primaryTimeframe: choosePrimaryTimeframe(asset.market),
      timestamp: new Date()
    });
    snapshotPayload.collectionErrors = collectionErrors;

    if (Object.keys(snapshotPayload.timeframes).length === 0) {
      return { snapshot: null, observations: 0 };
    }

    const previousSnapshot = await AndrosIntelligentSnapshot.findOne({
      market: asset.market,
      symbol: asset.symbol,
      timestamp: { $lt: snapshotPayload.timestamp }
    }).sort({ timestamp: -1 }).lean();

    const currentOpenTime = Number(snapshotPayload.timeframes?.[snapshotPayload.primaryTimeframe]?.ohlcv?.openTime);
    const previousOpenTime = Number(previousSnapshot?.timeframes?.[snapshotPayload.primaryTimeframe]?.ohlcv?.openTime);
    if (Number.isFinite(currentOpenTime) && currentOpenTime === previousOpenTime) {
      return { snapshot: null, observations: 0, skipped: 'PRIMARY_CANDLE_UNCHANGED' };
    }

    const snapshot = await AndrosIntelligentSnapshot.create(snapshotPayload);
    const events = detectAndrosIntelligentObservations(snapshotPayload, previousSnapshot)
      .map(event => ({
        ...event,
        snapshotId: snapshot._id,
        assetTags: asset.tags || buildAssetTags(asset.market, asset.symbol),
        evidence: {
          ...(event.evidence || {}),
          assetTags: asset.tags || buildAssetTags(asset.market, asset.symbol)
        }
      }));

    let inserted = 0;
    for (const event of events) {
      const dedupeMs = String(event.eventType || '').startsWith('observed_strong_')
        ? timeframeToMs(event.primaryTimeframe)
        : timeframeToMs(event.primaryTimeframe) * 3;
      const exists = await AndrosIntelligentObservation.findOne({
        market: event.market,
        symbol: event.symbol,
        primaryTimeframe: event.primaryTimeframe,
        eventType: event.eventType,
        status: 'open',
        createdAt: { $gte: new Date(Date.now() - dedupeMs) }
      }).lean();
      if (exists) continue;
      await AndrosIntelligentObservation.create({
        ...event,
        status: 'open',
        outcomeId: null
      });
      inserted += 1;
    }

    await AndrosIntelligentAsset.updateOne({ _id: asset._id }, { updatedAt: new Date() });
    return { snapshot, observations: inserted };
  }

  async fetchCandlesWithCache(asset, timeframe, limit = 220) {
    const provider = (asset.providerPriority || [])[0] || (ANDROS_INTELLIGENT_PROVIDER_PRIORITY[asset.market] || ['yahoo'])[0];
    const marketType = ANDROS_INTELLIGENT_MARKET_TYPE[asset.market] || 'spot';
    const cached = await AndrosIntelligentCandle.find({
      market: asset.market,
      symbol: asset.symbol,
      provider,
      timeframe,
      isClosed: true
    }).sort({ openTime: -1 }).limit(limit).lean();

    const newest = cached[0]?.openTime ? new Date(cached[0].openTime).getTime() : 0;
    const staleMs = Math.max(timeframeToMs(timeframe), 60_000);
    if (cached.length >= Math.min(80, limit) && Date.now() - newest < staleMs) {
      return cached.reverse().map(fromMongoCandle);
    }

    await androsIntelligentRateLimiter.wait(provider);
    try {
      const normalized = exchange.normalizeSymbol(asset.symbol, marketType);
      const fresh = await exchange.fetchOHLCV(normalized, timeframe, limit, provider, marketType);
      androsIntelligentRateLimiter.recordSuccess(provider);
      const closed = filterClosedCandles(fresh, timeframe).slice(-limit);
      await persistCandles({ market: asset.market, symbol: asset.symbol, provider, timeframe, candles: closed });
      return closed;
    } catch (error) {
      androsIntelligentRateLimiter.recordFailure(provider, error);
      if (cached.length) return cached.reverse().map(fromMongoCandle);
      throw error;
    }
  }

  async resolveOpenOutcomes({ limit = 80 } = {}) {
    const observations = await AndrosIntelligentObservation.find({ status: 'open' }).sort({ createdAt: 1 }).limit(limit).lean();
    let resolved = 0;
    for (const observation of observations) {
      const asset = await AndrosIntelligentAsset.findOne({ market: observation.market, symbol: observation.symbol }).lean();
      if (!asset) continue;
      const candles = await this.fetchCandlesWithCache(asset, observation.primaryTimeframe, 80);
      const futureCandles = selectAndrosFutureCandles(observation, candles, 10);
      const outcomePayload = evaluateAndrosIntelligentOutcome(observation, futureCandles, { afterCandles: 5 });
      if (!outcomePayload) continue;

      const outcome = await AndrosIntelligentOutcome.create({
        ...outcomePayload,
        observationId: observation._id,
        market: observation.market,
        symbol: observation.symbol,
        timeframe: observation.primaryTimeframe
      });
      await AndrosIntelligentObservation.updateOne(
        { _id: observation._id },
        { status: outcomePayload.inconclusive ? 'inconclusive' : 'resolved', outcomeId: outcome._id }
      );
      const timeline = await this.createMovementTimeline({ observation, outcome });
      if (timeline.status !== 'pending_future') {
        await this.applyTimelineLearning(timeline, observation);
      }
      resolved += 1;
    }
    return resolved;
  }

  async completePendingTimelines({ limit = 300 } = {}) {
    const readyBefore = new Date(Date.now() - 240 * 60_000);
    const pendingFuture = await AndrosIntelligentTimeline.find({
      status: 'pending_future',
      anchorTime: { $lte: readyBefore }
    }).sort({ anchorTime: 1 }).limit(limit).lean();
    const retryLimit = Math.max(0, limit - pendingFuture.length);
    const retryable = retryLimit > 0
      ? [
          ...(await AndrosIntelligentTimeline.find({ status: 'complete_pending_learning' })
            .sort({ anchorTime: 1 }).limit(retryLimit).lean()),
          ...(await AndrosIntelligentTimeline.find({ status: 'complete_with_gaps_pending_learning' })
            .sort({ anchorTime: 1 }).limit(retryLimit).lean())
        ]
      : [];
    const pending = [...pendingFuture, ...retryable]
      .filter((timeline, index, rows) => rows.findIndex(row => String(row._id) === String(timeline._id)) === index)
      .slice(0, limit);
    let completed = 0;
    for (const current of pending) {
      const observation = await AndrosIntelligentObservation.findById(current.observationId).lean();
      const outcome = current.outcomeId
        ? await AndrosIntelligentOutcome.findById(current.outcomeId).lean()
        : null;
      if (!observation || !outcome) continue;
      const timeline = current.status === 'pending_future'
        ? await this.createMovementTimeline({ observation, outcome })
        : current;
      if (timeline.status === 'pending_future') continue;
      await this.applyTimelineLearning(timeline, observation);
      completed += 1;
    }
    return completed;
  }

  async applyTimelineLearning(timeline, observation) {
    await updateLearningStatsFromTimeline(timeline);
    await updateMarketStatePatternsFromTimeline(timeline, observation);
    await updatePatternAggregatesFromTimeline(timeline, observation);
    const finalStatus = timeline.status === 'complete_with_gaps_pending_learning'
      ? 'complete_with_gaps'
      : 'complete';
    await AndrosIntelligentTimeline.updateOne(
      { _id: timeline._id },
      { $set: { status: finalStatus, learningAppliedAt: new Date() } }
    );
  }

  async backfillPatternAggregates({ limit = 250 } = {}) {
    const timelines = await AndrosIntelligentTimeline.find({})
      .sort({ createdAt: -1 })
      .limit(Math.max(1, Math.min(1000, Number(limit || 250))))
      .lean();

    let updated = 0;
    let skipped = 0;
    for (const timeline of timelines) {
      const observation = timeline.observationId
        ? await AndrosIntelligentObservation.findById(timeline.observationId).lean()
        : null;
      const result = await updatePatternAggregatesFromTimeline(timeline, observation || {});
      updated += Number(result?.updated || 0);
      skipped += Number(result?.skipped || 0);
    }

    return { timelines: timelines.length, updated, skipped };
  }

  async createMovementTimeline({ observation, outcome }) {
    const anchor = new Date(observation.timestamp || observation.createdAt);
    const snapshots = await AndrosIntelligentSnapshot.find({
      market: observation.market,
      symbol: observation.symbol,
      timestamp: {
        $gte: new Date(anchor.getTime() - 70 * 60_000),
        $lte: new Date(anchor.getTime() + 260 * 60_000)
      }
    }).sort({ timestamp: 1 }).lean();

    const payload = buildAndrosMovementTimeline({ observation, outcome, snapshots });
    return AndrosIntelligentTimeline.findOneAndUpdate(
      { observationId: observation._id },
      payload,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  }

  async updateLearnedPatterns({ limit = 200 } = {}) {
    const outcomes = await AndrosIntelligentOutcome.find({}).sort({ createdAt: -1 }).limit(limit).lean();
    const grouped = new Map();
    for (const outcome of outcomes) {
      const observation = await AndrosIntelligentObservation.findById(outcome.observationId).lean();
      if (!observation) continue;
      const key = `${observation.market}:${observation.symbol}:${observation.primaryTimeframe}:${observation.eventType}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push({ observation, outcome });
    }

    let updated = 0;
    for (const records of grouped.values()) {
      const first = records[0];
      const occurrences = records.length;
      const confirmations = records.filter(r => r.outcome.confirmed).length;
      const failures = records.filter(r => r.outcome.failed).length;
      const inconclusive = records.filter(r => r.outcome.inconclusive).length;
      const confirmationRate = occurrences ? confirmations / occurrences : 0;
      const failureRate = occurrences ? failures / occurrences : 0;
      const confidence = classifyLearnedPatternConfidence(occurrences, confirmationRate);
      const avgMFE = average(records.map(r => r.outcome.maxFavorableMovePct));
      const avgMAE = average(records.map(r => r.outcome.maxAdverseMovePct));
      const name = buildPatternName(first.observation);

      await AndrosIntelligentPattern.findOneAndUpdate(
        {
          name,
          market: first.observation.market,
          symbolScope: first.observation.symbol,
          timeframe: first.observation.primaryTimeframe
        },
        {
          name,
          market: first.observation.market,
          symbolScope: first.observation.symbol,
          timeframe: first.observation.primaryTimeframe,
          eventType: first.observation.eventType,
          occurrences,
          confirmations,
          failures,
          inconclusive,
          confirmationRate,
          failureRate,
          avgMFE,
          avgMAE,
          commonBeforeIndicators: extractCommonIndicatorClues(records),
          confidence: confidence.confidence,
          minSampleReached: confidence.minSampleReached,
          lastUpdatedAt: new Date()
        },
        { upsert: true, new: true }
      );
      updated += 1;
    }
    return { updated };
  }

  async getDashboard() {
    const [
      enabled,
      assets,
      observationsOpen,
      observationsToday,
      timelinesToday,
      patterns,
      aggregatePatterns,
      reports,
      latestReport,
      recentTimelines
    ] = await Promise.all([
      getAndrosIntelligentEnabledSetting(),
      AndrosIntelligentAsset.countDocuments({ enabled: true }),
      AndrosIntelligentObservation.countDocuments({ status: 'open' }),
      AndrosIntelligentObservation.countDocuments({ createdAt: { $gte: startOfDay() } }),
      AndrosIntelligentTimeline.countDocuments({ createdAt: { $gte: startOfDay() } }),
      AndrosIntelligentPattern.find({}).sort({ occurrences: -1, confirmationRate: -1 }).limit(10).lean(),
      AndrosIntelligentPatternAggregate.find({}).sort({ occurrences: -1, confirmationRate: -1 }).limit(24).lean(),
      AndrosIntelligentReport.find({}).sort({ createdAt: -1 }).limit(3).lean(),
      AndrosIntelligentReport.findOne({ type: 'daily', market: 'all', symbol: null }).sort({ generatedAt: -1, createdAt: -1 }).lean(),
      AndrosIntelligentTimeline.find({}).sort({ anchorTime: -1 }).limit(5).lean()
    ]);
    return {
      status: { ...this.getStatus(), enabled, settingEnabled: enabled },
      assets,
      observationsOpen,
      observationsToday,
      timelinesToday,
      topPatterns: patterns,
      aggregatePatterns: {
        all: aggregatePatterns,
        byAssetClass: aggregatePatterns.filter(pattern => pattern.scopeType === 'asset_class'),
        byMarket: aggregatePatterns.filter(pattern => pattern.scopeType === 'market'),
        globalEvents: aggregatePatterns.filter(pattern => pattern.scopeType === 'global_event'),
        bySymbol: aggregatePatterns.filter(pattern => pattern.scopeType === 'symbol')
      },
      recentReports: reports,
      latestReport,
      recentTimelines
    };
  }

  async listObservations(query = {}) {
    const filter = {};
    if (query.market) filter.market = String(query.market).toLowerCase();
    if (query.symbol) filter.symbol = normalizeAndrosAssetSymbol(query.symbol);
    if (query.status) filter.status = query.status;
    return AndrosIntelligentObservation.find(filter).sort({ createdAt: -1 }).limit(Number(query.limit || 100)).lean();
  }

  async listPatterns(query = {}) {
    const filter = {};
    if (query.market) filter.market = String(query.market).toLowerCase();
    if (query.symbol) filter.symbolScope = normalizeAndrosAssetSymbol(query.symbol);
    return AndrosIntelligentPattern.find(filter).sort({ occurrences: -1, confirmationRate: -1 }).limit(Number(query.limit || 100)).lean();
  }

  async listTimelines(query = {}) {
    const filter = {};
    if (query.market) filter.market = String(query.market).toLowerCase();
    if (query.symbol) filter.symbol = normalizeAndrosAssetSymbol(query.symbol);
    if (query.eventType) filter.eventType = String(query.eventType);
    return AndrosIntelligentTimeline.find(filter).sort({ anchorTime: -1 }).limit(Number(query.limit || 100)).lean();
  }

  async listLearningStats(query = {}) {
    return listLearningStats(query);
  }

  async listIndicatorLearning(query = {}) {
    const rows = await listLearningStats({ ...query, limit: query.limit || 300 });
    return rows.map(row => ({
      indicator: row.indicator,
      market: row.market,
      symbol: row.symbol,
      timeframe: row.timeframe,
      eventType: row.eventType,
      role: row.role,
      regime: row.regime,
      occurrences: Number(row.occurrences || 0),
      confirmedOutcomes: Number(row.confirmedOutcomes || 0),
      failedOutcomes: Number(row.failedOutcomes || 0),
      inconclusiveOutcomes: Number(row.inconclusiveOutcomes || 0),
      confirmationRate: Number(row.confirmationRate || 0),
      failureRate: Number(row.failureRate || 0),
      avgMovePct: Number(row.avgMovePct || 0),
      avgMFEPct: Number(row.avgMFEPct || 0),
      avgMAEPct: Number(row.avgMAEPct || 0),
      sampleStage: row.sampleStage || classifySampleStage(row.occurrences),
      sampleStageLabel: sampleStageLabel(row.sampleStage || classifySampleStage(row.occurrences)),
      lastUpdatedAt: row.lastUpdatedAt
    }));
  }

  async listMarketStatePatterns(query = {}) {
    return listMarketStatePatterns(query);
  }

  async listPatternAggregates(query = {}) {
    return listPatternAggregates(query);
  }

  async getHistoricalSimilarity(query = {}) {
    const snapshotFilter = {};
    if (query.market) snapshotFilter.market = String(query.market).toLowerCase();
    if (query.symbol) snapshotFilter.symbol = normalizeAndrosAssetSymbol(query.symbol);
    const snapshot = await AndrosIntelligentSnapshot.findOne(snapshotFilter)
      .sort({ timestamp: -1, createdAt: -1 })
      .lean();

    if (!snapshot) {
      return {
        available: false,
        reason: 'CURRENT_SNAPSHOT_NOT_FOUND',
        message: 'Ainda nao ha snapshot atual para comparar. Aguarde o Andros IA coletar candles e indicadores.'
      };
    }

    const previousSnapshot = await AndrosIntelligentSnapshot.findOne({
      market: snapshot.market,
      symbol: snapshot.symbol,
      timestamp: { $lt: snapshot.timestamp }
    }).sort({ timestamp: -1, createdAt: -1 })
      .lean();

    const result = await findSimilarHistoricalPatterns(snapshot, {
      ...query,
      previousSnapshot
    });
    return {
      ...result,
      base: {
        market: snapshot.market,
        symbol: snapshot.symbol,
        timeframe: snapshot.primaryTimeframe,
        timestamp: snapshot.timestamp
      },
      vector: {
        version: result.current?.vector?.version,
        source: result.current?.vector?.source,
        dimensions: Object.keys(result.current?.vector?.numeric || {}).length
          + Object.keys(result.current?.vector?.categorical || {}).length,
        raw: result.current?.vector?.raw
      }
    };
  }

  async findSimilarityBaseTimeline(query = {}) {
    if (query.timelineId) {
      return AndrosIntelligentTimeline.findById(String(query.timelineId)).lean();
    }
    const filter = {};
    if (query.market) filter.market = String(query.market).toLowerCase();
    if (query.symbol) filter.symbol = normalizeAndrosAssetSymbol(query.symbol);
    if (query.eventType) filter.eventType = String(query.eventType);
    if (query.timeframe) filter.primaryTimeframe = String(query.timeframe);
    if (query.expectedDirection) filter.expectedDirection = String(query.expectedDirection);
    return AndrosIntelligentTimeline.findOne(filter).sort({ anchorTime: -1, createdAt: -1 }).lean();
  }

  async getAudit() {
    const now = new Date();
    const since24h = new Date(now.getTime() - 24 * 60 * 60_000);
    const startToday = startOfDay();

    const [
      assetsEnabled,
      candlesTotal,
      snapshotsTotal,
      observationsTotal,
      outcomesTotal,
      timelinesTotal,
      learningStatsTotal,
      symbolPatternsTotal,
      marketStatePatternsTotal,
      patternAggregatesTotal,
      reports24h,
      snapshots24h,
      observations24h,
      observationsOpen,
      observationsResolvedToday,
      observationsInconclusiveToday,
      outcomes24h,
      timelines24h,
      timelinesToday,
      patternsTotal,
      patternsWithOneOccurrence,
      patternsWithAtLeast3,
      patternsWithAtLeast10,
      patternsWithAtLeast30,
      patternsWithAtLeast100,
      patternsWithAtLeast300,
      aggregatesTotal,
      aggregatesWithAtLeast10,
      aggregatesWithAtLeast30,
      aggregatesWithAtLeast100,
      aggregatesWithAtLeast300,
      symbolLevelPatterns,
      assetClassLevelPatterns,
      marketLevelPatterns,
      globalEventPatterns,
      oldestOpenObservation,
      openObservations,
      eventsByType24h,
      outcomesByType24h,
      outcomeStats
    ] = await Promise.all([
      AndrosIntelligentAsset.countDocuments({ enabled: true }),
      AndrosIntelligentCandle.countDocuments({}),
      AndrosIntelligentSnapshot.countDocuments({}),
      AndrosIntelligentObservation.countDocuments({}),
      AndrosIntelligentOutcome.countDocuments({}),
      AndrosIntelligentTimeline.countDocuments({}),
      AndrosIntelligentLearningStat.countDocuments({}),
      AndrosIntelligentPattern.countDocuments({}),
      AndrosIntelligentMarketStatePattern.countDocuments({}),
      AndrosIntelligentPatternAggregate.countDocuments({}),
      AndrosIntelligentReport.countDocuments({ createdAt: { $gte: since24h } }),
      AndrosIntelligentSnapshot.countDocuments({ timestamp: { $gte: since24h } }),
      AndrosIntelligentObservation.countDocuments({ createdAt: { $gte: since24h } }),
      AndrosIntelligentObservation.countDocuments({ status: 'open' }),
      AndrosIntelligentObservation.countDocuments({ status: 'resolved', updatedAt: { $gte: startToday } }),
      AndrosIntelligentObservation.countDocuments({ status: 'inconclusive', updatedAt: { $gte: startToday } }),
      AndrosIntelligentOutcome.countDocuments({ createdAt: { $gte: since24h } }),
      AndrosIntelligentTimeline.countDocuments({ createdAt: { $gte: since24h } }),
      AndrosIntelligentTimeline.countDocuments({ createdAt: { $gte: startToday } }),
      AndrosIntelligentPattern.countDocuments({}),
      AndrosIntelligentPattern.countDocuments({ occurrences: 1 }),
      AndrosIntelligentPattern.countDocuments({ occurrences: { $gte: 3 } }),
      AndrosIntelligentPattern.countDocuments({ occurrences: { $gte: 10 } }),
      AndrosIntelligentPattern.countDocuments({ occurrences: { $gte: 30 } }),
      AndrosIntelligentPattern.countDocuments({ occurrences: { $gte: 100 } }),
      AndrosIntelligentPattern.countDocuments({ occurrences: { $gte: 300 } }),
      AndrosIntelligentPatternAggregate.countDocuments({}),
      AndrosIntelligentPatternAggregate.countDocuments({ occurrences: { $gte: 10 } }),
      AndrosIntelligentPatternAggregate.countDocuments({ occurrences: { $gte: 30 } }),
      AndrosIntelligentPatternAggregate.countDocuments({ occurrences: { $gte: 100 } }),
      AndrosIntelligentPatternAggregate.countDocuments({ occurrences: { $gte: 300 } }),
      AndrosIntelligentPatternAggregate.countDocuments({ scopeType: 'symbol' }),
      AndrosIntelligentPatternAggregate.countDocuments({ scopeType: 'asset_class' }),
      AndrosIntelligentPatternAggregate.countDocuments({ scopeType: 'market' }),
      AndrosIntelligentPatternAggregate.countDocuments({ scopeType: 'global_event' }),
      AndrosIntelligentObservation.findOne({ status: 'open' }).sort({ createdAt: 1 }).lean(),
      AndrosIntelligentObservation.find({ status: 'open' }).select('market symbol primaryTimeframe eventType createdAt timestamp').lean(),
      AndrosIntelligentObservation.aggregate([
        { $match: { createdAt: { $gte: since24h } } },
        { $group: { _id: '$eventType', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      AndrosIntelligentOutcome.aggregate([
        { $match: { createdAt: { $gte: since24h } } },
        { $group: { _id: '$outcomeLabel', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      AndrosIntelligentOutcome.aggregate([
        {
          $group: {
            _id: null,
            confirmed: { $sum: { $cond: ['$confirmed', 1, 0] } },
            failed: { $sum: { $cond: ['$failed', 1, 0] } },
            inconclusive: { $sum: { $cond: ['$inconclusive', 1, 0] } }
          }
        }
      ])
    ]);

    const openHealth = summarizeOpenObservationHealth(openObservations, now);
    const stats = outcomeStats[0] || { confirmed: 0, failed: 0, inconclusive: 0 };
    const percentSingleOccurrence = patternsTotal ? patternsWithOneOccurrence / patternsTotal : 0;
    const confirmedTotal = Number(stats.confirmed || 0);
    const failedTotal = Number(stats.failed || 0);
    const inconclusiveTotal = Number(stats.inconclusive || 0);
    const outcomeTotalClassified = confirmedTotal + failedTotal + inconclusiveTotal;
    const confirmedRate24h = outcomes24h ? Number((outcomesByType24h.reduce((total, item) => /confirmed$/.test(String(item._id)) ? total + item.count : total, 0) / outcomes24h).toFixed(4)) : 0;
    const inconclusiveRate24h = outcomes24h ? Number((outcomesByType24h.reduce((total, item) => /inconclusive$/.test(String(item._id)) ? total + item.count : total, 0) / outcomes24h).toFixed(4)) : 0;
    const observationFunnel = {
      snapshots24h,
      observations24h,
      openObservations: observationsOpen,
      resolvedToday: observationsResolvedToday,
      inconclusiveToday: observationsInconclusiveToday,
      outcomeCreationRate: safeRate(outcomes24h, observations24h),
      timelineCreationRate: safeRate(timelines24h, outcomes24h)
    };
    const outcomeHealth = {
      confirmedTotal,
      failedTotal,
      inconclusiveTotal,
      confirmationRate: safeRate(confirmedTotal, outcomeTotalClassified),
      failureRate: safeRate(failedTotal, outcomeTotalClassified),
      inconclusiveRate: safeRate(inconclusiveTotal, outcomeTotalClassified),
      byOutcomeLabel: outcomesByType24h.map(item => ({ outcomeLabel: item._id, count: item.count })),
      byEventType: summarizeOutcomeLabelsByEvent(outcomesByType24h)
    };
    const learningDepth = {
      patternsTotal,
      patternsWithOneOccurrence,
      patternsWithAtLeast3,
      patternsWithAtLeast10,
      patternsWithAtLeast30,
      patternsWithAtLeast100,
      patternsWithAtLeast300,
      percentSingleOccurrence
    };
    const aggregateDepth = {
      aggregatesTotal,
      symbolLevelPatterns,
      assetClassLevelPatterns,
      marketLevelPatterns,
      globalEventPatterns,
      aggregatesWithAtLeast10,
      aggregatesWithAtLeast30,
      aggregatesWithAtLeast100,
      aggregatesWithAtLeast300
    };
    const qualityFlags = {
      tooManySingleOccurrencePatterns: percentSingleOccurrence >= 0.6,
      tooManyOpenOldObservations: openHealth.olderThanExpected > 0,
      tooManyInconclusiveOutcomes: outcomeHealth.inconclusiveRate >= 0.55,
      lowTimelineCreationRate: outcomes24h >= 10 && observationFunnel.timelineCreationRate < 0.8,
      lowAggregateDepth: aggregatesTotal > 0 && aggregatesWithAtLeast30 < 5,
      insufficientSampleForLearning: patternsWithAtLeast30 === 0 && aggregatesWithAtLeast30 < 10
    };

    const payload = {
      generatedAt: now,
      status: {
        ...this.getStatus()
      },
      collectionHealth: {
        assetsEnabled,
        candlesTotal,
        snapshotsTotal,
        observationsTotal,
        outcomesTotal,
        timelinesTotal,
        learningStatsTotal,
        symbolPatternsTotal,
        marketStatePatternsTotal,
        patternAggregatesTotal
      },
      last24h: {
        snapshots24h,
        observations24h,
        outcomes24h,
        timelines24h,
        reports24h
      },
      observationFunnel,
      totals: {
        assetsEnabled,
        candlesTotal,
        snapshotsTotal,
        observationsTotal,
        outcomesTotal,
        timelinesTotal,
        learningStatsTotal,
        snapshots24h,
        observations24h,
        observationsOpen,
        observationsResolvedToday,
        observationsInconclusiveToday,
        outcomes24h,
        outcomesTotal,
        timelines24h,
        timelinesCreatedToday: timelinesToday,
        patternsTotal,
        patternsWithOneOccurrence,
        patternsWithAtLeast3,
        patternsWithAtLeast10,
        patternsWithAtLeast30,
        patternsWithAtLeast100,
        patternsWithAtLeast300,
        aggregatesTotal,
        aggregatesWithAtLeast10,
        aggregatesWithAtLeast30,
        aggregatesWithAtLeast100,
        aggregatesWithAtLeast300
      },
      openObservationHealth: {
        totalOpen: observationsOpen,
        olderThanExpected: openHealth.olderThanExpected,
        oldestOpenAt: oldestOpenObservation?.createdAt || null,
        byTimeframe: openHealth.byTimeframe,
        examplesOlderThanExpected: openHealth.examplesOlderThanExpected
      },
      fragmentation: {
        symbolLevelPatterns,
        assetClassLevelPatterns,
        marketLevelPatterns,
        globalEventPatterns,
        percentSingleOccurrence
      },
      outcomeHealth,
      learningDepth,
      aggregateDepth,
      qualityFlags,
      detectionHealth: {
        eventsByType24h: eventsByType24h.map(item => ({ eventType: item._id, count: item.count })),
        outcomesByType24h: outcomesByType24h.map(item => ({ outcomeLabel: item._id, count: item.count })),
        confirmedOutcomesTotal: stats.confirmed,
        failedOutcomesTotal: stats.failed,
        inconclusiveOutcomesTotal: stats.inconclusive,
        confirmedRate24h,
        inconclusiveRate24h
      }
    };

    return {
      ...payload,
      recommendations: buildAuditRecommendations(payload)
    };
  }

  async getLearningSummary(query = {}) {
    const sinceMinutes = Math.max(15, Math.min(24 * 60, Number(query.sinceMinutes || 60)));
    const since = new Date(Date.now() - sinceMinutes * 60_000);
    const limit = Math.max(1, Math.min(80, Number(query.limit || 24)));
    const market = query.market ? String(query.market).toLowerCase() : null;
    const symbol = query.symbol ? normalizeAndrosAssetSymbol(query.symbol) : null;
    const baseFilter = {};
    if (market) baseFilter.market = market;
    if (symbol) baseFilter.symbol = symbol;

    const [snapshotCounts, observationCounts, learnedStates] = await Promise.all([
      AndrosIntelligentSnapshot.aggregate([
        { $match: { ...baseFilter, timestamp: { $gte: since } } },
        {
          $group: {
            _id: { market: '$market', symbol: '$symbol' },
            readsLastWindow: { $sum: 1 },
            lastReadAt: { $max: '$timestamp' }
          }
        }
      ]),
      AndrosIntelligentObservation.aggregate([
        { $match: { ...baseFilter, timestamp: { $gte: since } } },
        {
          $group: {
            _id: { market: '$market', symbol: '$symbol', eventType: '$eventType' },
            count: { $sum: 1 },
            lastSeenAt: { $max: '$timestamp' }
          }
        },
        { $sort: { count: -1, lastSeenAt: -1 } }
      ]),
      listMarketStatePatterns({ ...query, limit: 300 })
    ]);

    const observationsByAsset = new Map();
    for (const item of observationCounts) {
      const key = `${item._id.market}:${item._id.symbol}`;
      if (!observationsByAsset.has(key)) observationsByAsset.set(key, []);
      observationsByAsset.get(key).push({
        eventType: item._id.eventType,
        count: item.count,
        lastSeenAt: item.lastSeenAt
      });
    }

    const statesByAsset = new Map();
    for (const pattern of learnedStates) {
      const key = `${pattern.market}:${pattern.symbol}`;
      if (!statesByAsset.has(key)) statesByAsset.set(key, { up: [], down: [] });
      const direction = pattern.expectedDirection === 'down' ? 'down' : pattern.expectedDirection === 'up' ? 'up' : null;
      if (!direction) continue;
      statesByAsset.get(key)[direction].push(compactLearnedState(pattern));
    }

    const rows = snapshotCounts
      .map(item => {
        const key = `${item._id.market}:${item._id.symbol}`;
        const states = statesByAsset.get(key) || { up: [], down: [] };
        const bestUp = pickBestLearnedState(states.up);
        const bestDown = pickBestLearnedState(states.down);
        const recentEvents = observationsByAsset.get(key) || [];
        return {
          market: item._id.market,
          symbol: item._id.symbol,
          sinceMinutes,
          readsLastWindow: item.readsLastWindow,
          lastReadAt: item.lastReadAt,
          recentEvents: recentEvents.slice(0, 4),
          bestUpState: bestUp,
          bestDownState: bestDown,
          strongestState: pickBestLearnedState([bestUp, bestDown].filter(Boolean)),
          summary: buildLearningSummaryText({
            symbol: item._id.symbol,
            sinceMinutes,
            readsLastWindow: item.readsLastWindow,
            bestUp,
            bestDown,
            recentEvents
          })
        };
      })
      .sort((a, b) => {
        const aScore = Number(a.strongestState?.occurrences || 0) * Number(a.strongestState?.confirmationRate || 0);
        const bScore = Number(b.strongestState?.occurrences || 0) * Number(b.strongestState?.confirmationRate || 0);
        return b.readsLastWindow - a.readsLastWindow || bScore - aScore;
      })
      .slice(0, limit);

    return {
      sinceMinutes,
      generatedAt: new Date(),
      assets: rows,
      totals: {
        assetsObserved: rows.length,
        reads: rows.reduce((sum, item) => sum + Number(item.readsLastWindow || 0), 0),
        withLearnedUpState: rows.filter(item => item.bestUpState).length,
        withLearnedDownState: rows.filter(item => item.bestDownState).length
      }
    };
  }

  async listAssetHistories(query = {}) {
    const filter = { enabled: true };
    if (query.market) filter.market = String(query.market).toLowerCase();
    if (query.symbol) filter.symbol = normalizeAndrosAssetSymbol(query.symbol);

    const assets = await AndrosIntelligentAsset.find(filter)
      .sort({ fixed: -1, market: 1, symbol: 1 })
      .limit(Number(query.limit || 100))
      .lean();

    return Promise.all(assets.map(async asset => {
      const match = { market: asset.market, symbol: asset.symbol };
      const assetClass = classifyReportAssetClass(asset.market, asset.symbol, asset.tags);
      const [
        snapshotsTotal,
        observationStats,
        outcomeStats,
        timelineStats,
        topEvents,
        strongestPatterns,
        strongestAggregates,
        lastObservation,
        lastOutcome,
        lastTimeline
      ] = await Promise.all([
        AndrosIntelligentSnapshot.countDocuments(match),
        AndrosIntelligentObservation.aggregate([
          { $match: match },
          { $group: { _id: '$status', count: { $sum: 1 } } }
        ]),
        AndrosIntelligentOutcome.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              confirmed: { $sum: { $cond: ['$confirmed', 1, 0] } },
              failed: { $sum: { $cond: ['$failed', 1, 0] } },
              inconclusive: { $sum: { $cond: ['$inconclusive', 1, 0] } }
            }
          }
        ]),
        AndrosIntelligentTimeline.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              confirmed: { $sum: { $cond: ['$confirmed', 1, 0] } },
              failed: { $sum: { $cond: ['$failed', 1, 0] } },
              inconclusive: { $sum: { $cond: ['$inconclusive', 1, 0] } },
              avgMovePct: { $avg: '$movePct' }
            }
          }
        ]),
        AndrosIntelligentTimeline.aggregate([
          { $match: match },
          {
            $group: {
              _id: '$eventType',
              occurrences: { $sum: 1 },
              confirmed: { $sum: { $cond: ['$confirmed', 1, 0] } },
              failed: { $sum: { $cond: ['$failed', 1, 0] } },
              inconclusive: { $sum: { $cond: ['$inconclusive', 1, 0] } },
              avgMovePct: { $avg: '$movePct' },
              avgMFEPct: { $avg: '$maxFavorableMovePct' },
              avgMAEPct: { $avg: '$maxAdverseMovePct' }
            }
          },
          { $sort: { occurrences: -1 } },
          { $limit: 5 }
        ]),
        AndrosIntelligentPattern.find({ market: asset.market, symbolScope: asset.symbol })
          .sort({ occurrences: -1, confirmationRate: -1 })
          .limit(5)
          .lean(),
        AndrosIntelligentPatternAggregate.find({
          market: asset.market,
          $or: [
            { scopeType: 'symbol', symbol: asset.symbol },
            { scopeType: 'asset_class', assetClass }
          ]
        })
          .sort({ occurrences: -1, confirmationRate: -1 })
          .limit(5)
          .lean(),
        AndrosIntelligentObservation.findOne(match).sort({ timestamp: -1 }).lean(),
        AndrosIntelligentOutcome.findOne(match).sort({ createdAt: -1 }).lean(),
        AndrosIntelligentTimeline.findOne(match).sort({ anchorTime: -1 }).lean()
      ]);

      const observationCounts = observationStats.reduce((acc, item) => {
        acc[item._id || 'unknown'] = item.count;
        acc.total += item.count;
        return acc;
      }, { total: 0, open: 0, resolved: 0, inconclusive: 0 });
      const outcomeCounts = outcomeStats[0] || { total: 0, confirmed: 0, failed: 0, inconclusive: 0 };
      const timelineCounts = timelineStats[0] || { total: 0, confirmed: 0, failed: 0, inconclusive: 0, avgMovePct: null };
      const resolvedTimelines = Number(timelineCounts.confirmed || 0) + Number(timelineCounts.failed || 0);
      const confirmationRate = resolvedTimelines > 0 ? Number(timelineCounts.confirmed || 0) / resolvedTimelines : null;
      const stage = classifySampleStage(Number(timelineCounts.total || 0));

      return {
        market: asset.market,
        symbol: asset.symbol,
        tags: asset.tags || [],
        fixed: Boolean(asset.fixed),
        enabled: Boolean(asset.enabled),
        lastObservedAt: asset.updatedAt || null,
        readsTotal: snapshotsTotal,
        snapshotsTotal,
        observationsTotal: observationCounts.total,
        outcomesTotal: Number(outcomeCounts.total || 0),
        timelinesTotal: Number(timelineCounts.total || 0),
        observationStatus: {
          open: observationCounts.open || 0,
          resolved: observationCounts.resolved || 0,
          inconclusive: observationCounts.inconclusive || 0
        },
        observations: observationCounts,
        outcomes: {
          total: Number(outcomeCounts.total || 0),
          confirmed: Number(outcomeCounts.confirmed || 0),
          failed: Number(outcomeCounts.failed || 0),
          inconclusive: Number(outcomeCounts.inconclusive || 0)
        },
        timelines: {
          total: Number(timelineCounts.total || 0),
          confirmed: Number(timelineCounts.confirmed || 0),
          failed: Number(timelineCounts.failed || 0),
          inconclusive: Number(timelineCounts.inconclusive || 0),
          confirmationRate,
          avgMovePct: Number.isFinite(Number(timelineCounts.avgMovePct)) ? Number(timelineCounts.avgMovePct) : null
        },
        topEvents: topEvents.map(item => ({
          eventType: item._id,
          occurrences: Number(item.occurrences || 0),
          confirmed: Number(item.confirmed || 0),
          failed: Number(item.failed || 0),
          inconclusive: Number(item.inconclusive || 0),
          confirmationRate: safeRate(item.confirmed, item.occurrences),
          avgMovePct: numberOrNull(item.avgMovePct),
          avgMFEPct: numberOrNull(item.avgMFEPct),
          avgMAEPct: numberOrNull(item.avgMAEPct)
        })),
        sampleStage: {
          status: stage,
          label: sampleStageLabel(stage),
          explanation: sampleStageExplanation(stage, Number(timelineCounts.total || 0))
        },
        strongestPatterns: strongestPatterns.map(compactSymbolPattern),
        strongestAggregates: strongestAggregates.map(compactAggregatePattern),
        lastObservation: lastObservation ? {
          eventType: lastObservation.eventType,
          status: lastObservation.status,
          timeframe: lastObservation.primaryTimeframe,
          hypothesis: lastObservation.hypothesis,
          timestamp: lastObservation.timestamp
        } : null,
        lastOutcome: lastOutcome ? {
          outcomeLabel: lastOutcome.outcomeLabel,
          confirmed: lastOutcome.confirmed,
          failed: lastOutcome.failed,
          inconclusive: lastOutcome.inconclusive,
          movePct: lastOutcome.movePct,
          maxFavorableMovePct: lastOutcome.maxFavorableMovePct,
          maxAdverseMovePct: lastOutcome.maxAdverseMovePct,
          createdAt: lastOutcome.createdAt
        } : null,
        lastTimeline,
        lastMovement: lastTimeline ? {
          eventType: lastTimeline.eventType,
          outcomeLabel: lastTimeline.outcomeLabel,
          confirmed: lastTimeline.confirmed,
          failed: lastTimeline.failed,
          inconclusive: lastTimeline.inconclusive,
          movePct: lastTimeline.movePct,
          summary: lastTimeline.summary,
          candleIndicatorRead: lastTimeline.candleIndicatorRead || {},
          anchorTime: lastTimeline.anchorTime,
          anticipated: (lastTimeline.leadLag || []).filter(item => item.status === 'anticipated').map(item => item.indicator),
          confirmedIndicators: (lastTimeline.leadLag || []).filter(item => item.status === 'confirmed').map(item => item.indicator),
          lagged: (lastTimeline.leadLag || []).filter(item => item.status === 'lagged').map(item => item.indicator)
        } : null
      };
    }));
  }

  async generateDailyReport(date = new Date()) {
    const dateKey = toDateKey(date);
    const start = new Date(`${dateKey}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 60 * 60_000);
    const [assets, observations, outcomes, timelines, patterns, marketStatePatterns] = await Promise.all([
      AndrosIntelligentAsset.find({ enabled: true }).sort({ market: 1, symbol: 1 }).lean(),
      AndrosIntelligentObservation.find({ createdAt: { $gte: start, $lt: end } }).lean(),
      AndrosIntelligentOutcome.find({ createdAt: { $gte: start, $lt: end } }).lean(),
      AndrosIntelligentTimeline.find({ createdAt: { $gte: start, $lt: end } }).lean(),
      AndrosIntelligentPattern.find({ lastUpdatedAt: { $gte: start, $lt: end } }).sort({ confirmations: -1 }).limit(40).lean(),
      AndrosIntelligentMarketStatePattern.find({}).sort({ occurrences: -1, confirmationRate: -1 }).limit(2000).lean()
    ]);

    const bestTeachingAssets = summarizeAssets(observations);
    const assetReports = buildDailyAssetReports({ assets, observations, timelines, marketStatePatterns });
    const assetClassReports = buildDailyAssetClassReports(assetReports);
    const sequenceSimilarityStats = buildSequenceSimilarityStats(assetReports, assetClassReports);
    const bestIndicatorConfigurations = collectBestIndicatorConfigurations(assetReports).slice(0, 20);
    const summary = [
      `Andros IA Inteligente gerou relatorio diario com ${observations.length} analises/observacoes e ${timelines.length || outcomes.length} movimentos resolvidos no dia.`,
      `Cobertura: ${assetReports.length} ativos e ${assetClassReports.length} classes de mercado.`,
      `Similaridade media das sequencias aprendidas: ${Math.round((sequenceSimilarityStats.avgSequenceSimilarityRate || 0) * 100)}%.`,
      patterns.length ? `Padroes atualizados: ${patterns.slice(0, 5).map(p => `${p.symbolScope}/${p.eventType}`).join(', ')}.` : 'Nenhum padrao ganhou amostra suficiente hoje.'
    ].join(' ');

    return AndrosIntelligentReport.findOneAndUpdate(
      { dateKey, type: 'daily', market: 'all', symbol: null },
      {
        dateKey,
        type: 'daily',
        market: 'all',
        symbol: null,
        marketsCovered: [...new Set(observations.map(o => o.market))],
        observationsCount: observations.length,
        resolvedOutcomesCount: outcomes.length,
        newHypotheses: observations.slice(0, 20).map(o => ({ symbol: o.symbol, eventType: o.eventType, hypothesis: o.hypothesis })),
        discardedHypotheses: outcomes.filter(o => o.failed).slice(0, 20).map(o => ({ symbol: o.symbol, outcomeLabel: o.outcomeLabel })),
        confirmedPatterns: patterns.filter(p => p.confirmationRate >= 0.55).slice(0, 20),
        failedPatterns: patterns.filter(p => p.failureRate >= 0.45).slice(0, 20),
        bestTeachingAssets,
        indicatorLeadLagStats: aggregateReportLeadLag(timelines),
        assetReports,
        assetClassReports,
        sequenceSimilarityStats,
        bestIndicatorConfigurations,
        generatedAt: new Date(),
        summary
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  }

  async answerAdminQuestion(question) {
    const q = String(question || '').trim();
    const lower = q.toLowerCase();
    const symbolMatch = q.match(/\b(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|DOT|NEAR|SUI|SEI|ARB|OP|INJ|FET|WIF|PEPE|FLOKI)\b/i);
    const symbol = symbolMatch ? `${symbolMatch[1].toUpperCase()}/USDT` : null;
    const filter = symbol ? { symbol } : {};
    const [observations, patterns, report, timelines] = await Promise.all([
      AndrosIntelligentObservation.find(filter).sort({ createdAt: -1 }).limit(10).lean(),
      AndrosIntelligentPattern.find(symbol ? { symbolScope: symbol } : {}).sort({ occurrences: -1, confirmationRate: -1 }).limit(5).lean(),
      AndrosIntelligentReport.findOne({ type: 'daily' }).sort({ createdAt: -1 }).lean(),
      AndrosIntelligentTimeline.find(filter).sort({ anchorTime: -1 }).limit(3).lean()
    ]);

    const focus = lower.includes('aprendeu') ? 'aprendizado' : lower.includes('indicador') ? 'indicadores' : 'observacao';
    return {
      question: q,
      focus,
      answer: {
        observacao: observations[0]?.hypothesis || report?.summary || 'Ainda nao ha observacoes suficientes salvas no cerebro do Andros IA Inteligente.',
        evidencia: observations.slice(0, 3).map(o => ({ symbol: o.symbol, eventType: o.eventType, timeframe: o.primaryTimeframe, evidence: o.evidence?.indicators })),
        interpretacao: patterns[0]
          ? `O padrao mais recorrente no recorte tem ${patterns[0].occurrences} ocorrencias e taxa de confirmacao de ${(patterns[0].confirmationRate * 100).toFixed(1)}%.`
          : timelines[0]?.summary || 'Amostra ainda pequena; tratar como hipotese, nao regra.',
        padraoProvavel: patterns[0]?.name || null,
        nivelConfianca: patterns[0]?.confidence || 'hypothesis',
        aindaPrecisaConfirmar: patterns[0]?.minSampleReached ? 'Validar em mais ativos, regimes e janelas.' : 'Acumular repeticoes suficientes antes de transformar em regra.',
        indicadoresAntesDepois: timelines[0]?.leadLag || [],
        melhoriaFutura: 'Comparar indicadores antecipados e atrasados por regime antes de sugerir ajuste no motor principal.'
      }
    };
  }
}

function compactLearnedState(pattern) {
  if (!pattern) return null;
  return {
    symbol: pattern.symbol,
    market: pattern.market,
    eventType: pattern.eventType,
    timeframe: pattern.timeframe,
    expectedDirection: pattern.expectedDirection,
    occurrences: Number(pattern.occurrences || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    sampleStage: pattern.sampleStage,
    regime: pattern.regime,
    state: pattern.state,
    indicatorStats: pattern.indicatorStats || {},
    timeframeContext: pattern.timeframeContext,
    learnedSummary: pattern.learnedSummary,
    lastUpdatedAt: pattern.lastUpdatedAt
  };
}

function pickBestLearnedState(states = []) {
  return (states || [])
    .filter(Boolean)
    .sort((a, b) => {
      const aScore = Number(a.occurrences || 0) * Math.max(0.01, Number(a.confirmationRate || 0));
      const bScore = Number(b.occurrences || 0) * Math.max(0.01, Number(b.confirmationRate || 0));
      return bScore - aScore || Number(b.occurrences || 0) - Number(a.occurrences || 0);
    })[0] || null;
}

function buildLearningSummaryText({ symbol, sinceMinutes, readsLastWindow, bestUp, bestDown, recentEvents }) {
  const parts = [`${symbol} teve ${readsLastWindow} leituras nos ultimos ${sinceMinutes} min.`];
  if (bestUp) {
    parts.push(`Alta: ${Math.round(bestUp.confirmationRate * 100)}% em ${bestUp.occurrences} ocorrencias quando RSI ${rangeText(bestUp.indicatorStats?.before?.rsi)}, MACD ${rangeText(bestUp.indicatorStats?.before?.macdHistogram)}, EMA ${bestUp.state?.before?.emaState || '-'} e volume ${rangeText(bestUp.indicatorStats?.before?.volumeRatio)}x.`);
  }
  if (bestDown) {
    parts.push(`Queda: ${Math.round(bestDown.confirmationRate * 100)}% em ${bestDown.occurrences} ocorrencias quando RSI ${rangeText(bestDown.indicatorStats?.before?.rsi)}, MACD ${rangeText(bestDown.indicatorStats?.before?.macdHistogram)}, EMA ${bestDown.state?.before?.emaState || '-'} e volume ${rangeText(bestDown.indicatorStats?.before?.volumeRatio)}x.`);
  }
  if (!bestUp && !bestDown) {
    parts.push('Ainda sem padrao estatistico resolvido para alta/queda; apenas acumulando leitura.');
  }
  if ((recentEvents || []).length) {
    parts.push(`Eventos recentes: ${recentEvents.slice(0, 3).map(item => `${item.eventType} x${item.count}`).join(', ')}.`);
  }
  return parts.join(' ');
}

function buildDailyAssetReports({ assets = [], observations = [], timelines = [], marketStatePatterns = [] }) {
  return assets.map(asset => {
    const symbol = asset.symbol;
    const market = asset.market;
    const assetPatterns = marketStatePatterns.filter(pattern => pattern.market === market && pattern.symbol === symbol);
    const assetObservations = observations.filter(item => item.market === market && item.symbol === symbol);
    const assetTimelines = timelines.filter(item => item.market === market && item.symbol === symbol);
    const assetClass = assetPatterns[0]?.assetClass || classifyReportAssetClass(market, symbol, asset.tags);
    const similarity = calculateReportSimilarity(assetPatterns);
    const leadLag = aggregateReportLeadLag(assetTimelines);
    const topEvents = countBy(assetObservations.map(item => item.eventType)).slice(0, 8);
    const bestIndicatorConfigurations = assetPatterns
      .map(pattern => buildIndicatorConfiguration(pattern, { market, symbol, assetClass }))
      .filter(Boolean)
      .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
      .slice(0, 5);

    return {
      market,
      symbol,
      assetClass,
      tags: asset.tags || [],
      analysesToday: assetObservations.length,
      resolvedMovementsToday: assetTimelines.length,
      confirmedToday: assetTimelines.filter(item => item.confirmed).length,
      failedToday: assetTimelines.filter(item => item.failed).length,
      inconclusiveToday: assetTimelines.filter(item => item.inconclusive).length,
      learnedSequences: assetPatterns.length,
      stableSequences: assetPatterns.filter(item => item.adaptiveStatus === 'stable').length,
      unstableSequences: assetPatterns.filter(item => ['unstable', 'needs_reclustering'].includes(item.adaptiveStatus)).length,
      sequenceSimilarityRate: similarity.sequenceSimilarityRate,
      indicatorSimilarityRate: similarity.indicatorSimilarityRate,
      avgConfirmationRate: similarity.avgConfirmationRate,
      avgMismatchRate: similarity.avgMismatchRate,
      avgFailureRate: similarity.avgFailureRate,
      topEvents,
      leadLag,
      bestIndicatorConfigurations,
      topSimilarSequences: assetPatterns.slice(0, 6).map(pattern => compactReportPattern(pattern)),
      reportSummary: buildAssetReportSummary({
        symbol,
        assetClass,
        analysesToday: assetObservations.length,
        resolvedMovementsToday: assetTimelines.length,
        similarity,
        patterns: assetPatterns
      })
    };
  });
}

function buildDailyAssetClassReports(assetReports = []) {
  const grouped = new Map();
  for (const report of assetReports) {
    const key = report.assetClass || report.market || 'unknown';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(report);
  }
  return [...grouped.entries()].map(([assetClass, reports]) => {
    const analysesToday = sum(reports.map(item => item.analysesToday));
    const resolvedMovementsToday = sum(reports.map(item => item.resolvedMovementsToday));
    const learnedSequences = sum(reports.map(item => item.learnedSequences));
    const stableSequences = sum(reports.map(item => item.stableSequences));
    const unstableSequences = sum(reports.map(item => item.unstableSequences));
    const sequenceSimilarityRate = weightedAverage(reports, 'sequenceSimilarityRate', 'learnedSequences');
    const indicatorSimilarityRate = weightedAverage(reports, 'indicatorSimilarityRate', 'learnedSequences');
    const avgConfirmationRate = weightedAverage(reports, 'avgConfirmationRate', 'learnedSequences');
    const avgMismatchRate = weightedAverage(reports, 'avgMismatchRate', 'learnedSequences');
    const bestIndicatorConfigurations = collectBestIndicatorConfigurations(reports)
      .filter(item => item.assetClass === assetClass)
      .slice(0, 8);
    return {
      assetClass,
      assets: reports.length,
      analysesToday,
      resolvedMovementsToday,
      learnedSequences,
      stableSequences,
      unstableSequences,
      sequenceSimilarityRate,
      indicatorSimilarityRate,
      avgConfirmationRate,
      avgMismatchRate,
      bestIndicatorConfigurations,
      strongestAssets: reports
        .filter(item => item.learnedSequences > 0)
        .sort((a, b) => Number(b.sequenceSimilarityRate || 0) - Number(a.sequenceSimilarityRate || 0))
        .slice(0, 6)
        .map(item => ({
          symbol: item.symbol,
          analysesToday: item.analysesToday,
          learnedSequences: item.learnedSequences,
          sequenceSimilarityRate: item.sequenceSimilarityRate,
          indicatorSimilarityRate: item.indicatorSimilarityRate
        })),
      reportSummary: `${assetClass}: ${analysesToday} analises hoje, ${learnedSequences} sequencias aprendidas, similaridade media ${Math.round((sequenceSimilarityRate || 0) * 100)}%, indicadores parecidos ${Math.round((indicatorSimilarityRate || 0) * 100)}%.`
    };
  }).sort((a, b) => Number(b.analysesToday || 0) - Number(a.analysesToday || 0));
}

function buildSequenceSimilarityStats(assetReports = [], assetClassReports = []) {
  return {
    assetsCovered: assetReports.length,
    classesCovered: assetClassReports.length,
    totalAnalysesToday: sum(assetReports.map(item => item.analysesToday)),
    totalResolvedMovementsToday: sum(assetReports.map(item => item.resolvedMovementsToday)),
    totalLearnedSequences: sum(assetReports.map(item => item.learnedSequences)),
    totalStableSequences: sum(assetReports.map(item => item.stableSequences)),
    totalUnstableSequences: sum(assetReports.map(item => item.unstableSequences)),
    avgSequenceSimilarityRate: weightedAverage(assetReports, 'sequenceSimilarityRate', 'learnedSequences'),
    avgIndicatorSimilarityRate: weightedAverage(assetReports, 'indicatorSimilarityRate', 'learnedSequences'),
    avgConfirmationRate: weightedAverage(assetReports, 'avgConfirmationRate', 'learnedSequences'),
    avgMismatchRate: weightedAverage(assetReports, 'avgMismatchRate', 'learnedSequences'),
    topIndicatorConfigurations: collectBestIndicatorConfigurations(assetReports).slice(0, 10)
  };
}

function calculateReportSimilarity(patterns = []) {
  const learned = patterns.filter(Boolean);
  return {
    sequenceSimilarityRate: averageWeighted(learned.map(pattern => ({
      value: 1 - Number(pattern.mismatchRate || 0),
      weight: Number(pattern.occurrences || 1)
    }))),
    indicatorSimilarityRate: averageWeighted(learned.map(pattern => ({
      value: calculateIndicatorAgreement(pattern),
      weight: Number(pattern.occurrences || 1)
    }))),
    avgConfirmationRate: averageWeighted(learned.map(pattern => ({
      value: Number(pattern.confirmationRate || 0),
      weight: Number(pattern.occurrences || 1)
    }))),
    avgMismatchRate: averageWeighted(learned.map(pattern => ({
      value: Number(pattern.mismatchRate || 0),
      weight: Number(pattern.occurrences || 1)
    }))),
    avgFailureRate: averageWeighted(learned.map(pattern => ({
      value: Number(pattern.failureRate || 0),
      weight: Number(pattern.occurrences || 1)
    })))
  };
}

function calculateIndicatorAgreement(pattern = {}) {
  const leadLag = pattern.sequenceStats?.leadLag || {};
  let total = 0;
  let aligned = 0;
  for (const stats of Object.values(leadLag)) {
    const itemTotal = Number(stats?.total || 0);
    total += itemTotal;
    aligned += Number(stats?.anticipated || 0) + Number(stats?.confirmed || 0);
  }
  if (total > 0) return aligned / total;
  return Math.max(0, 1 - Number(pattern.mismatchRate || 0));
}

function buildIndicatorConfiguration(pattern = {}, context = {}) {
  const occurrences = Number(pattern.occurrences || 0);
  if (occurrences <= 0) return null;
  const confirmationRate = Number(pattern.confirmationRate || 0);
  const failureRate = Number(pattern.failureRate || 0);
  const mismatchRate = Number(pattern.mismatchRate || 0);
  const indicatorSimilarityRate = calculateIndicatorAgreement(pattern);
  const sequenceSimilarityRate = Math.max(0, 1 - mismatchRate);
  const beforeStats = pattern.sequenceStats?.before || pattern.indicatorStats?.before || {};
  const anchorStats = pattern.sequenceStats?.anchor || pattern.indicatorStats?.anchor || {};
  const afterStats = pattern.sequenceStats?.after || {};
  const before = pattern.state?.before || {};
  const anchor = pattern.state?.anchor || {};
  const leadLag = pattern.sequenceStats?.leadLag || {};
  const score = (
    confirmationRate * 0.42
    + indicatorSimilarityRate * 0.22
    + sequenceSimilarityRate * 0.2
    + Math.min(1, occurrences / 80) * 0.16
    - failureRate * 0.22
  );

  return {
    market: context.market || pattern.market,
    symbol: context.symbol || pattern.symbol,
    assetClass: context.assetClass || pattern.assetClass,
    eventType: pattern.eventType,
    timeframe: pattern.timeframe,
    expectedDirection: pattern.expectedDirection,
    score: clamp01(score),
    occurrences,
    confirmationRate,
    failureRate,
    mismatchRate,
    indicatorSimilarityRate,
    sequenceSimilarityRate,
    adaptiveStatus: pattern.adaptiveStatus || 'collecting',
    sampleStage: pattern.sampleStage,
    regime: pattern.regime,
    configuration: {
      beforeMove: {
        rsi: statRangeObject(beforeStats.rsi),
        macdHistogram: statRangeObject(beforeStats.macdHistogram),
        volumeRatio: statRangeObject(beforeStats.volumeRatio),
        adx: statRangeObject(beforeStats.adx),
        atrPct: statRangeObject(beforeStats.atrPct),
        emaState: before.emaState || 'unknown',
        trend: before.trend || 'unknown',
        structureBias: before.structureBias || 'unknown',
        candleMove: before.candleMove || 'unknown'
      },
      triggerCandle: {
        rsi: statRangeObject(anchorStats.rsi),
        macdHistogram: statRangeObject(anchorStats.macdHistogram),
        volumeRatio: statRangeObject(anchorStats.volumeRatio),
        adx: statRangeObject(anchorStats.adx),
        atrPct: statRangeObject(anchorStats.atrPct),
        bodyPct: statRangeObject(anchorStats.bodyPct),
        rangePct: statRangeObject(anchorStats.rangePct),
        emaState: anchor.emaState || 'unknown',
        candleMove: anchor.candleMove || 'unknown',
        candlePattern: anchor.candlePattern || 'none',
        structureBias: anchor.structureBias || 'unknown'
      },
      afterConfirmation: {
        rsi: statRangeObject(afterStats.rsi),
        macdHistogram: statRangeObject(afterStats.macdHistogram),
        volumeRatio: statRangeObject(afterStats.volumeRatio),
        adx: statRangeObject(afterStats.adx)
      }
    },
    indicatorRoles: summarizeIndicatorRoles(leadLag),
    readableRule: buildReadableIndicatorRule({ pattern, beforeStats, anchorStats, afterStats, before, anchor })
  };
}

function collectBestIndicatorConfigurations(assetReports = []) {
  return (assetReports || [])
    .flatMap(report => (report.bestIndicatorConfigurations || []).map(item => ({
      ...item,
      market: item.market || report.market,
      symbol: item.symbol || report.symbol,
      assetClass: item.assetClass || report.assetClass
    })))
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
}

function summarizeIndicatorRoles(leadLag = {}) {
  return Object.entries(leadLag).map(([indicator, stats]) => {
    const total = Number(stats?.total || 0);
    return {
      indicator,
      anticipatedRate: total ? Number(stats?.anticipated || 0) / total : 0,
      confirmedRate: total ? Number(stats?.confirmed || 0) / total : 0,
      laggedRate: total ? Number(stats?.lagged || 0) / total : 0,
      failedRate: total ? Number(stats?.failed || 0) / total : 0,
      total
    };
  }).sort((a, b) => (b.anticipatedRate + b.confirmedRate) - (a.anticipatedRate + a.confirmedRate));
}

function buildReadableIndicatorRule({ pattern, beforeStats, anchorStats, afterStats, before, anchor }) {
  return [
    `${pattern.symbol || 'Ativo'} ${pattern.timeframe || ''} ${pattern.eventType || 'movimento'}: melhor configuracao observada teve ${Number(pattern.occurrences || 0)} ocorrencias e ${Math.round(Number(pattern.confirmationRate || 0) * 100)}% de acerto.`,
    `Antes do movimento: RSI ${formatStatRangeText(beforeStats.rsi)}, MACD hist ${formatStatRangeText(beforeStats.macdHistogram)}, volume ${formatStatRangeText(beforeStats.volumeRatio)}x, EMA ${before.emaState || '-'}, estrutura ${before.structureBias || '-'}.`,
    `Candle/trigger: ${anchor.candleMove || '-'}, RSI ${formatStatRangeText(anchorStats.rsi)}, ADX ${formatStatRangeText(anchorStats.adx)}, volume ${formatStatRangeText(anchorStats.volumeRatio)}x.`,
    `Depois confirmou melhor quando RSI ficou ${formatStatRangeText(afterStats.rsi)} e MACD ${formatStatRangeText(afterStats.macdHistogram)}.`
  ].join(' ');
}

function statRangeObject(stat) {
  if (!stat) return null;
  return {
    p25: numberOrNullReport(stat.p25),
    median: numberOrNullReport(stat.median),
    p75: numberOrNullReport(stat.p75),
    avg: numberOrNullReport(stat.avg),
    min: numberOrNullReport(stat.min),
    max: numberOrNullReport(stat.max)
  };
}

function formatStatRangeText(stat) {
  if (!stat || !Number.isFinite(Number(stat.p25)) || !Number.isFinite(Number(stat.p75))) return '-';
  return `${Number(stat.p25).toFixed(2)}-${Number(stat.p75).toFixed(2)}`;
}

function numberOrNullReport(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeRate(part, total) {
  const numerator = Number(part || 0);
  const denominator = Number(total || 0);
  return denominator > 0 ? Number((numerator / denominator).toFixed(4)) : 0;
}

function sampleStageLabel(stage) {
  if (stage === 'forming_hypothesis') return 'Hipotese em formacao';
  if (stage === 'probable_pattern') return 'Padrao provavel';
  if (stage === 'strong_pattern') return 'Padrao forte';
  if (stage === 'consolidated_pattern') return 'Padrao consolidado';
  return 'Amostra inicial';
}

function sampleStageExplanation(stage, occurrences = 0) {
  const count = Number(occurrences || 0);
  if (stage === 'consolidated_pattern') return `${count} ocorrencias. Amostra consolidada para estudo estatistico, ainda sem executar trades automaticamente.`;
  if (stage === 'strong_pattern') return `${count} ocorrencias. Padrao forte para auditoria, mas ainda isolado do motor principal.`;
  if (stage === 'probable_pattern') return `${count} ocorrencias. Padrao provavel, precisa continuar acumulando antes de calibrar o motor.`;
  if (stage === 'forming_hypothesis') return `${count} ocorrencias. Hipotese em formacao, util para acompanhamento, nao para decisao operacional.`;
  return `${count} ocorrencias. Amostra inicial; nao tratar como aprendizado confiavel.`;
}

function compactSymbolPattern(pattern = {}) {
  return {
    name: pattern.name,
    eventType: pattern.eventType,
    timeframe: pattern.timeframe,
    occurrences: Number(pattern.occurrences || 0),
    confirmations: Number(pattern.confirmations || 0),
    failures: Number(pattern.failures || 0),
    inconclusive: Number(pattern.inconclusive || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    confidence: pattern.confidence,
    sampleStage: classifySampleStage(pattern.occurrences),
    sampleStageLabel: sampleStageLabel(classifySampleStage(pattern.occurrences)),
    avgMFE: numberOrNull(pattern.avgMFE),
    avgMAE: numberOrNull(pattern.avgMAE),
    lastUpdatedAt: pattern.lastUpdatedAt
  };
}

function compactAggregatePattern(pattern = {}) {
  return {
    scopeType: pattern.scopeType,
    market: pattern.market,
    symbol: pattern.symbol,
    assetClass: pattern.assetClass,
    timeframe: pattern.timeframe,
    eventType: pattern.eventType,
    expectedDirection: pattern.expectedDirection,
    regime: pattern.regime,
    occurrences: Number(pattern.occurrences || 0),
    confirmedOutcomes: Number(pattern.confirmedOutcomes || 0),
    failedOutcomes: Number(pattern.failedOutcomes || 0),
    inconclusiveOutcomes: Number(pattern.inconclusiveOutcomes || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    sampleStage: pattern.sampleStage || classifySampleStage(pattern.occurrences),
    sampleStageLabel: sampleStageLabel(pattern.sampleStage || classifySampleStage(pattern.occurrences)),
    confidence: pattern.confidence,
    indicatorStats: pattern.indicatorStats || {},
    sequenceStats: pattern.sequenceStats || {},
    lastUpdatedAt: pattern.lastUpdatedAt
  };
}

function buildSimilarityCandidateFilter(baseTimeline = {}, scope = 'event') {
  const filter = {
    _id: { $ne: baseTimeline._id },
    expectedDirection: baseTimeline.expectedDirection || 'neutral'
  };
  if (scope === 'symbol') {
    filter.market = baseTimeline.market;
    filter.symbol = baseTimeline.symbol;
    filter.primaryTimeframe = baseTimeline.primaryTimeframe;
    filter.eventType = baseTimeline.eventType;
  } else if (scope === 'market') {
    filter.market = baseTimeline.market;
  } else if (scope === 'global') {
    // Mantem apenas a direcao esperada para ampliar a amostra global.
  } else {
    filter.market = baseTimeline.market;
    filter.primaryTimeframe = baseTimeline.primaryTimeframe;
    filter.eventType = baseTimeline.eventType;
  }
  return filter;
}

function compactTimelineForSimilarity(timeline = {}) {
  return {
    id: timeline._id ? String(timeline._id) : null,
    market: timeline.market,
    symbol: timeline.symbol,
    timeframe: timeline.primaryTimeframe,
    eventType: timeline.eventType,
    expectedDirection: timeline.expectedDirection,
    anchorTime: timeline.anchorTime,
    outcomeLabel: timeline.outcomeLabel,
    confirmed: Boolean(timeline.confirmed),
    failed: Boolean(timeline.failed),
    inconclusive: Boolean(timeline.inconclusive),
    movePct: numberOrNull(timeline.movePct),
    maxFavorableMovePct: numberOrNull(timeline.maxFavorableMovePct),
    maxAdverseMovePct: numberOrNull(timeline.maxAdverseMovePct),
    summary: timeline.summary || null
  };
}

function buildSimilarityInterpretation({ matches = [], outcomeStats = {}, baseTimeline = {} }) {
  if (!matches.length) {
    return 'Nao ha historicos suficientemente parecidos para esta leitura. Isso deve continuar como observacao, nao como aprendizado confiavel.';
  }
  const sample = Number(outcomeStats.total || 0);
  const confirmationPct = Math.round(Number(outcomeStats.confirmationRate || 0) * 100);
  const failurePct = Math.round(Number(outcomeStats.failureRate || 0) * 100);
  const inconclusivePct = Math.round(Number(outcomeStats.inconclusiveRate || 0) * 100);
  const stage = sampleStageLabel(outcomeStats.sampleStage);
  return `${baseTimeline.symbol || 'Ativo'} ${baseTimeline.eventType || 'evento'} encontrou ${sample} historicos similares. Confirmou ${confirmationPct}%, falhou ${failurePct}% e ficou inconclusivo ${inconclusivePct}%. Estagio da amostra: ${stage}. Usar apenas como memoria estatistica do Andros IA, sem decisao operacional automatica.`;
}

function summarizeOutcomeLabelsByEvent(rows = []) {
  const map = new Map();
  for (const row of rows || []) {
    const label = String(row._id || 'unknown');
    const eventType = label.replace(/_(confirmed|failed|inconclusive)$/i, '');
    if (!map.has(eventType)) map.set(eventType, { eventType, confirmed: 0, failed: 0, inconclusive: 0, total: 0 });
    const item = map.get(eventType);
    if (/_confirmed$/i.test(label)) item.confirmed += Number(row.count || 0);
    else if (/_failed$/i.test(label)) item.failed += Number(row.count || 0);
    else if (/_inconclusive$/i.test(label)) item.inconclusive += Number(row.count || 0);
    item.total += Number(row.count || 0);
  }
  return [...map.values()]
    .map(item => ({
      ...item,
      confirmationRate: safeRate(item.confirmed, item.total),
      failureRate: safeRate(item.failed, item.total),
      inconclusiveRate: safeRate(item.inconclusive, item.total)
    }))
    .sort((a, b) => b.total - a.total);
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function compactReportPattern(pattern = {}) {
  return {
    eventType: pattern.eventType,
    timeframe: pattern.timeframe,
    expectedDirection: pattern.expectedDirection,
    occurrences: Number(pattern.occurrences || 0),
    confirmationRate: Number(pattern.confirmationRate || 0),
    failureRate: Number(pattern.failureRate || 0),
    mismatchRate: Number(pattern.mismatchRate || 0),
    sequenceSimilarityRate: Math.max(0, 1 - Number(pattern.mismatchRate || 0)),
    indicatorSimilarityRate: calculateIndicatorAgreement(pattern),
    adaptiveStatus: pattern.adaptiveStatus || 'collecting',
    sampleStage: pattern.sampleStage,
    before: pattern.state?.before || {},
    anchor: pattern.state?.anchor || {},
    sequenceStats: {
      before: pattern.sequenceStats?.before || {},
      anchor: pattern.sequenceStats?.anchor || {},
      after: pattern.sequenceStats?.after || {},
      leadLag: pattern.sequenceStats?.leadLag || {}
    },
    learnedSummary: pattern.learnedSummary,
    reorganizationNote: pattern.lastReorganizationNote || null
  };
}

function buildAssetReportSummary({ symbol, assetClass, analysesToday, resolvedMovementsToday, similarity, patterns }) {
  const top = patterns[0];
  if (!patterns.length) {
    return `${symbol} (${assetClass}) teve ${analysesToday} analises hoje e ${resolvedMovementsToday} movimentos resolvidos, mas ainda nao tem sequencias aprendidas suficientes para comparar indicadores parecidos.`;
  }
  return `${symbol} (${assetClass}) teve ${analysesToday} analises hoje, ${resolvedMovementsToday} movimentos resolvidos e ${patterns.length} sequencias aprendidas. Similaridade das sequencias: ${Math.round((similarity.sequenceSimilarityRate || 0) * 100)}%; indicadores parecidos: ${Math.round((similarity.indicatorSimilarityRate || 0) * 100)}%. Sequencia mais forte: ${top.eventType}/${top.timeframe} com ${top.occurrences} ocorrencias e ${Math.round((top.confirmationRate || 0) * 100)}% de confirmacao.`;
}

function aggregateReportLeadLag(timelines = []) {
  const stats = {};
  for (const timeline of timelines || []) {
    for (const item of timeline.leadLag || []) {
      const key = item.indicator || 'unknown';
      if (!stats[key]) stats[key] = { anticipated: 0, confirmed: 0, lagged: 0, failed: 0, neutral: 0, total: 0 };
      if (stats[key][item.status] == null) stats[key][item.status] = 0;
      stats[key][item.status] += 1;
      stats[key].total += 1;
    }
  }
  return stats;
}

function classifyReportAssetClass(market, symbol, tags = []) {
  const normalizedMarket = String(market || 'unknown').toLowerCase();
  const value = String(symbol || '').toUpperCase();
  const tagSet = new Set((tags || []).map(tag => String(tag).toLowerCase()));
  if (normalizedMarket !== 'crypto') return normalizedMarket;
  if (value === 'BTC/USDT' || tagSet.has('btc')) return 'crypto_btc';
  if (value === 'ETH/USDT' || tagSet.has('eth')) return 'crypto_eth';
  if (tagSet.has('memecoin') || ['DOGE/USDT', 'WIF/USDT', 'PEPE/USDT', 'FLOKI/USDT'].includes(value)) return 'crypto_memecoin';
  if (tagSet.has('large_cap')) return 'crypto_large_cap';
  if (tagSet.has('ai')) return 'crypto_ai';
  return 'crypto_altcoin';
}

function countBy(values = []) {
  const map = new Map();
  for (const value of values.filter(Boolean)) map.set(value, Number(map.get(value) || 0) + 1);
  return [...map.entries()].map(([eventType, count]) => ({ eventType, count })).sort((a, b) => b.count - a.count);
}

function weightedAverage(items = [], valueKey, weightKey) {
  return averageWeighted(items.map(item => ({ value: item[valueKey], weight: item[weightKey] })));
}

function averageWeighted(items = []) {
  let totalWeight = 0;
  let total = 0;
  for (const item of items) {
    const value = Number(item.value);
    const weight = Math.max(0, Number(item.weight || 0));
    if (!Number.isFinite(value) || weight <= 0) continue;
    total += value * weight;
    totalWeight += weight;
  }
  return totalWeight > 0 ? total / totalWeight : 0;
}

function sum(values = []) {
  return values.reduce((total, value) => total + Number(value || 0), 0);
}

function rangeText(stat) {
  if (!stat || !Number.isFinite(Number(stat.p25)) || !Number.isFinite(Number(stat.p75))) return '-';
  const avg = Number.isFinite(Number(stat.avg)) ? ` med ${Number(stat.avg).toFixed(2)}` : '';
  return `${Number(stat.p25).toFixed(2)}-${Number(stat.p75).toFixed(2)}${avg}`;
}

function normalizeMarkets(value) {
  const list = Array.isArray(value) ? value : [value];
  return list.map(v => String(v || '').toLowerCase()).filter(v => ANDROS_INTELLIGENT_FIXED_ASSETS[v]);
}

function choosePrimaryTimeframe(market) {
  return market === 'crypto' ? '15m' : '1h';
}

function filterClosedCandles(candles, timeframe) {
  const duration = timeframeToMs(timeframe);
  const now = Date.now();
  return (candles || []).filter(c => {
    const openTime = Number(c.openTime || c.time);
    return Number.isFinite(openTime) && openTime + duration <= now;
  });
}

async function persistCandles({ market, symbol, provider, timeframe, candles }) {
  const operations = candles.map(c => ({
    updateOne: {
      filter: { market, symbol, provider, timeframe, openTime: new Date(c.openTime || c.time) },
      update: {
        market,
        symbol,
        provider,
        timeframe,
        openTime: new Date(c.openTime || c.time),
        closeTime: new Date(Number(c.openTime || c.time) + timeframeToMs(timeframe)),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume || 0,
        isClosed: true,
        fetchedAt: new Date()
      },
      upsert: true
    }
  }));
  if (operations.length) await AndrosIntelligentCandle.bulkWrite(operations, { ordered: false });
}

function fromMongoCandle(c) {
  return {
    time: new Date(c.openTime).getTime(),
    openTime: new Date(c.openTime).getTime(),
    closeTime: c.closeTime ? new Date(c.closeTime).getTime() : null,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
    isClosed: c.isClosed !== false
  };
}

function buildAssetTags(market, symbol) {
  if (market !== 'crypto') return [market];
  if (['BTC/USDT', 'ETH/USDT', 'BNB/USDT', 'SOL/USDT'].includes(symbol)) return ['crypto', 'large_cap'];
  if (['DOGE/USDT', 'WIF/USDT', 'PEPE/USDT', 'FLOKI/USDT'].includes(symbol)) return ['crypto', 'memecoin'];
  if (['FET/USDT'].includes(symbol)) return ['crypto', 'ai'];
  return ['crypto', 'altcoin'];
}

function buildPatternName(observation) {
  return `${observation.eventType}_${observation.primaryTimeframe}`.toUpperCase();
}

function extractCommonIndicatorClues(records) {
  const sample = records.slice(0, 10).map(r => r.observation.evidence?.indicators || {});
  return ['rsi', 'macd', 'adx', 'volumeRatio'].map(key => ({ key, samples: sample.map(s => s[key]).filter(v => v != null).length }));
}

function average(values) {
  const nums = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  return nums.length ? nums.reduce((sum, v) => sum + v, 0) / nums.length : 0;
}

async function runWithConcurrency(items = [], concurrency = 1, worker) {
  const queue = [...items];
  const size = Math.max(1, Math.min(Number(concurrency) || 1, queue.length || 1));
  const runners = Array.from({ length: size }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) continue;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

function startOfDay() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function toDateKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function summarizeAssets(observations) {
  const counts = new Map();
  for (const obs of observations) {
    const key = `${obs.market}:${obs.symbol}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([key, count]) => ({ key, count }));
}

function summarizeOpenObservationHealth(openObservations = [], now = new Date()) {
  const byTimeframe = {};
  const examplesOlderThanExpected = [];
  let olderThanExpected = 0;

  for (const observation of openObservations || []) {
    const timeframe = observation.primaryTimeframe || 'unknown';
    if (!byTimeframe[timeframe]) byTimeframe[timeframe] = { total: 0, olderThanExpected: 0 };
    byTimeframe[timeframe].total += 1;

    const createdAt = new Date(observation.createdAt || observation.timestamp);
    const ageHours = (now.getTime() - createdAt.getTime()) / 3_600_000;
    const maxHours = expectedOpenObservationHours(timeframe);
    if (Number.isFinite(ageHours) && ageHours > maxHours) {
      olderThanExpected += 1;
      byTimeframe[timeframe].olderThanExpected += 1;
      if (examplesOlderThanExpected.length < 8) {
        examplesOlderThanExpected.push({
          market: observation.market,
          symbol: observation.symbol,
          timeframe,
          eventType: observation.eventType,
          createdAt: observation.createdAt,
          ageHours: Number(ageHours.toFixed(2)),
          expectedMaxHours: maxHours
        });
      }
    }
  }

  return { olderThanExpected, byTimeframe, examplesOlderThanExpected };
}

function expectedOpenObservationHours(timeframe) {
  const value = String(timeframe || '').toLowerCase();
  if (value === '1m') return 0.5;
  if (value === '5m') return 2;
  if (value === '15m') return 4;
  if (value === '1h') return 12;
  if (value === '4h') return 48;
  if (value === '1d') return 168;
  return 8;
}

function buildAuditRecommendations(audit) {
  const recommendations = [];
  if (audit.totals.snapshots24h === 0) {
    recommendations.push('Pouca coleta: nenhum snapshot foi criado nas ultimas 24h. Verificar scheduler, providers e ANDROS_INTELLIGENT_ENABLED.');
  }
  if (audit.totals.observations24h === 0 && audit.totals.snapshots24h > 0) {
    recommendations.push('Snapshots existem, mas observacoes nao foram criadas. Revisar thresholds/event classifiers para movimentos do mercado atual.');
  }
  if (audit.totals.outcomes24h === 0 && audit.totals.observationsOpen > 0) {
    recommendations.push('Observacoes abertas nao estao virando outcomes nas ultimas 24h. Verificar candles futuros/cache e backlog de resolveOpenOutcomes.');
  }
  if (audit.openObservationHealth.olderThanExpected > 0) {
    recommendations.push(`${audit.openObservationHealth.olderThanExpected} observacoes abertas passaram da janela esperada; priorizar resolucao por mercado/timeframe.`);
  }
  if (audit.qualityFlags?.tooManySingleOccurrencePatterns) {
    recommendations.push('Andros IA ainda esta em fase de observacao: muitos padroes por ativo tem amostra inicial. Priorizar leitura por agregados de classe/mercado/global.');
  }
  if (audit.qualityFlags?.insufficientSampleForLearning) {
    recommendations.push('Amostra insuficiente para aprendizado consolidado. Nao usar Andros IA para decisao operacional; continuar coletando historico.');
  }
  if (audit.totals.aggregatesTotal > 0 && audit.totals.aggregatesWithAtLeast10 === 0) {
    recommendations.push('Agregacao ja existe, mas ainda esta pequena. Nao promover hipoteses a regra ate atingir pelo menos 10 ocorrencias por agregado.');
  }
  if (audit.detectionHealth.inconclusiveRate24h >= 0.65 && audit.totals.outcomes24h >= 10) {
    recommendations.push('Taxa de inconclusivos alta. Revisar thresholds por mercado/timeframe ou janela de avaliacao posterior.');
  }
  if (!recommendations.length) {
    recommendations.push('Funil operacional sem bloqueio obvio neste snapshot. Continuar acumulando amostras e acompanhar agregados por classe/mercado.');
  }
  return recommendations;
}

export const androsIntelligentService = new AndrosIntelligentService();
