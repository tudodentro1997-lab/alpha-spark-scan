import { AndrosIntelligentAsset } from '../../models/AndrosIntelligentAsset.js';
import { AndrosIntelligentCandle } from '../../models/AndrosIntelligentCandle.js';
import { AndrosIntelligentSnapshot } from '../../models/AndrosIntelligentSnapshot.js';
import { AndrosIntelligentObservation } from '../../models/AndrosIntelligentObservation.js';
import { AndrosIntelligentOutcome } from '../../models/AndrosIntelligentOutcome.js';
import { AndrosIntelligentPattern } from '../../models/AndrosIntelligentPattern.js';
import { AndrosIntelligentReport } from '../../models/AndrosIntelligentReport.js';
import { AndrosIntelligentTimeline } from '../../models/AndrosIntelligentTimeline.js';
import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import {
  ANDROS_INTELLIGENT_FIXED_ASSETS,
  ANDROS_INTELLIGENT_MARKET_TYPE,
  ANDROS_INTELLIGENT_PROVIDER_PRIORITY,
  ANDROS_INTELLIGENT_TIMEFRAMES,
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
  evaluateAndrosIntelligentOutcome
} from './androsIntelligentBrain.js';
import { buildAndrosMovementTimeline } from './androsIntelligentTimeline.js';
import {
  listLearningStats,
  updateLearningStatsFromTimeline
} from './androsIntelligentStatsService.js';

class AndrosIntelligentService {
  constructor() {
    this.running = false;
    this.lastCycle = null;
    this.lastError = null;
  }

  getStatus() {
    return {
      enabled: isAndrosIntelligentEnabled(),
      running: this.running,
      lastCycle: this.lastCycle,
      lastError: this.lastError,
      providerHealth: androsIntelligentRateLimiter.getHealth(),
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
    const summary = { startedAt, markets, assetsProcessed: 0, snapshots: 0, observations: 0, outcomes: 0, patternsUpdated: 0, errors: [] };

    try {
      await this.ensureFixedAssets();
      await this.resolveOpenOutcomes({ limit: 80 });

      const assets = await AndrosIntelligentAsset.find({ enabled: true, market: { $in: markets } })
        .sort({ fixed: -1, updatedAt: 1 })
        .limit(Math.max(1, maxAssets))
        .lean();

      for (const asset of assets) {
        try {
          const result = await this.observeAsset(asset);
          summary.assetsProcessed += 1;
          summary.snapshots += result.snapshot ? 1 : 0;
          summary.observations += result.observations;
        } catch (error) {
          summary.errors.push({ symbol: asset.symbol, market: asset.market, error: error.message });
          logger.warn(`[ANDROS-IA-INTELIGENTE] Falha ao observar ${asset.market}:${asset.symbol}: ${error.message}`);
        }
      }

      const learning = await this.updateLearnedPatterns({ limit: 200 });
      summary.patternsUpdated = learning.updated;
      summary.outcomes = await AndrosIntelligentOutcome.countDocuments({ createdAt: { $gte: startedAt } });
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
    for (const timeframe of ANDROS_INTELLIGENT_TIMEFRAMES) {
      const candles = await this.fetchCandlesWithCache(asset, timeframe, 220);
      if (candles.length >= 35) candlesByTimeframe[timeframe] = candles;
    }

    const snapshotPayload = buildAndrosIntelligentSnapshot({
      market: asset.market,
      symbol: asset.symbol,
      candlesByTimeframe,
      primaryTimeframe: choosePrimaryTimeframe(asset.market),
      timestamp: new Date()
    });

    if (Object.keys(snapshotPayload.timeframes).length === 0) {
      return { snapshot: null, observations: 0 };
    }

    const snapshot = await AndrosIntelligentSnapshot.create(snapshotPayload);
    const events = detectAndrosIntelligentObservations(snapshotPayload)
      .map(event => ({ ...event, snapshotId: snapshot._id }));

    let inserted = 0;
    for (const event of events) {
      const exists = await AndrosIntelligentObservation.findOne({
        market: event.market,
        symbol: event.symbol,
        primaryTimeframe: event.primaryTimeframe,
        eventType: event.eventType,
        status: 'open',
        createdAt: { $gte: new Date(Date.now() - timeframeToMs(event.primaryTimeframe) * 3) }
      }).lean();
      if (exists) continue;
      await AndrosIntelligentObservation.create(event);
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
      const observationTime = new Date(observation.timestamp).getTime();
      const futureCandles = candles.filter(c => Number(c.openTime || c.time) > observationTime).slice(0, 8);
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
      await updateLearningStatsFromTimeline(timeline);
      resolved += 1;
    }
    return resolved;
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
    const [enabled, assets, observationsOpen, observationsToday, timelinesToday, patterns, reports, recentTimelines] = await Promise.all([
      getAndrosIntelligentEnabledSetting(),
      AndrosIntelligentAsset.countDocuments({ enabled: true }),
      AndrosIntelligentObservation.countDocuments({ status: 'open' }),
      AndrosIntelligentObservation.countDocuments({ createdAt: { $gte: startOfDay() } }),
      AndrosIntelligentTimeline.countDocuments({ createdAt: { $gte: startOfDay() } }),
      AndrosIntelligentPattern.find({}).sort({ occurrences: -1, confirmationRate: -1 }).limit(10).lean(),
      AndrosIntelligentReport.find({}).sort({ createdAt: -1 }).limit(3).lean(),
      AndrosIntelligentTimeline.find({}).sort({ anchorTime: -1 }).limit(5).lean()
    ]);
    return { status: { ...this.getStatus(), enabled, settingEnabled: enabled }, assets, observationsOpen, observationsToday, timelinesToday, topPatterns: patterns, recentReports: reports, recentTimelines };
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
      const [observationStats, timelineStats, topEvents, lastObservation, lastTimeline] = await Promise.all([
        AndrosIntelligentObservation.aggregate([
          { $match: match },
          { $group: { _id: '$status', count: { $sum: 1 } } }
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
        AndrosIntelligentObservation.aggregate([
          { $match: match },
          { $group: { _id: '$eventType', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 }
        ]),
        AndrosIntelligentObservation.findOne(match).sort({ timestamp: -1 }).lean(),
        AndrosIntelligentTimeline.findOne(match).sort({ anchorTime: -1 }).lean()
      ]);

      const observationCounts = observationStats.reduce((acc, item) => {
        acc[item._id || 'unknown'] = item.count;
        acc.total += item.count;
        return acc;
      }, { total: 0, open: 0, resolved: 0, inconclusive: 0 });
      const timelineCounts = timelineStats[0] || { total: 0, confirmed: 0, failed: 0, inconclusive: 0, avgMovePct: null };
      const resolvedTimelines = Number(timelineCounts.confirmed || 0) + Number(timelineCounts.failed || 0);
      const confirmationRate = resolvedTimelines > 0 ? Number(timelineCounts.confirmed || 0) / resolvedTimelines : null;

      return {
        market: asset.market,
        symbol: asset.symbol,
        tags: asset.tags || [],
        fixed: Boolean(asset.fixed),
        enabled: Boolean(asset.enabled),
        lastObservedAt: asset.updatedAt || null,
        observations: observationCounts,
        timelines: {
          total: Number(timelineCounts.total || 0),
          confirmed: Number(timelineCounts.confirmed || 0),
          failed: Number(timelineCounts.failed || 0),
          inconclusive: Number(timelineCounts.inconclusive || 0),
          confirmationRate,
          avgMovePct: Number.isFinite(Number(timelineCounts.avgMovePct)) ? Number(timelineCounts.avgMovePct) : null
        },
        topEvents: topEvents.map(item => ({ eventType: item._id, count: item.count })),
        lastObservation: lastObservation ? {
          eventType: lastObservation.eventType,
          status: lastObservation.status,
          timeframe: lastObservation.primaryTimeframe,
          hypothesis: lastObservation.hypothesis,
          timestamp: lastObservation.timestamp
        } : null,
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
    const [observations, outcomes, patterns] = await Promise.all([
      AndrosIntelligentObservation.find({ createdAt: { $gte: start, $lt: end } }).lean(),
      AndrosIntelligentOutcome.find({ createdAt: { $gte: start, $lt: end } }).lean(),
      AndrosIntelligentPattern.find({ lastUpdatedAt: { $gte: start, $lt: end } }).sort({ confirmations: -1 }).limit(20).lean()
    ]);

    const bestTeachingAssets = summarizeAssets(observations);
    const summary = [
      `Andros IA Inteligente observou ${observations.length} eventos e resolveu ${outcomes.length} desfechos.`,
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
        indicatorLeadLagStats: {},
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
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume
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

export const androsIntelligentService = new AndrosIntelligentService();
