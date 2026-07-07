import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

import { AndrosIntelligentTimeline } from '../src/models/AndrosIntelligentTimeline.js';
import { AndrosIntelligentObservation } from '../src/models/AndrosIntelligentObservation.js';
import { AndrosIntelligentOutcome } from '../src/models/AndrosIntelligentOutcome.js';
import { AndrosIntelligentCandle } from '../src/models/AndrosIntelligentCandle.js';
import { AndrosIntelligentSnapshot } from '../src/models/AndrosIntelligentSnapshot.js';
import { AndrosIntelligentPatternAggregate } from '../src/models/AndrosIntelligentPatternAggregate.js';
import { evaluateAndrosIntelligentOutcome } from '../src/services/androsIntelligent/androsIntelligentBrain.js';
import { calcADX, calcEMA, calcMACD, calcRSI } from '../src/services/analysis/indicators.js';

const AUDIT_DATE = '2026-07-06';
const OUT_DIR = path.join(process.cwd(), 'audit_results', `andros_reality_audit_${AUDIT_DATE}`);
const EVENTS = ['start_up_move', 'pullback_trend_up', 'reversal_attempt_up', 'reversal_attempt_down'];
const PROMISING_EVENTS = new Set(['start_up_move', 'pullback_trend_up']);

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round(value, digits = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(digits));
}

function pct(count, total) {
  return total ? round((count / total) * 100, 2) : 0;
}

function candleTime(candle) {
  return new Date(candle.openTime || candle.time || candle.timestamp).getTime();
}

function fromMongoCandle(candle) {
  return {
    time: candleTime(candle),
    openTime: candle.openTime,
    closeTime: candle.closeTime,
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: Number(candle.volume || 0),
  };
}

function lastFinite(values = []) {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (Number.isFinite(values[i])) return values[i];
  }
  return null;
}

function avg(values = []) {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : null;
}

function classifyMotor15mProxy(candles, t0Window) {
  if (!Array.isArray(candles) || candles.length < 60) {
    return { available: false, reason: 'LESS_THAN_60_DECISION_CANDLES' };
  }

  const closes = candles.map(c => c.close);
  const last = candles[candles.length - 1];
  const rsi = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const ema21 = lastFinite(calcEMA(closes, 21) || []);
  const ema50 = lastFinite(calcEMA(closes, 50) || []);
  const adx = calcADX(candles, 14);
  const avgVol20 = avg(candles.slice(-20).map(c => c.volume));
  const volumeRatio = avgVol20 ? last.volume / avgVol20 : null;
  const structureBias = t0Window?.structureBias || 'unknown';

  const checks = {
    rsiLongZone: rsi != null && rsi >= 55 && rsi <= 72,
    rsiOverheatedStillLong: rsi != null && rsi > 72,
    macdPositive: num(macd?.histogram) != null && macd.histogram > 0,
    emaStackLong: last.close > ema21 && ema21 > ema50,
    adxTrend: num(adx?.value) != null && adx.value >= 25,
    volumeConfirms: num(volumeRatio) != null && volumeRatio > 1.15,
    structureBullish: /bullish/i.test(String(structureBias)),
  };

  let points = 0;
  if (checks.structureBullish) points += 34;
  if (checks.rsiLongZone) points += 10;
  else if (checks.rsiOverheatedStillLong) points += 4;
  if (checks.macdPositive) points += 9;
  if (checks.emaStackLong) points += 12;
  if (checks.adxTrend && checks.structureBullish) points += 8;
  if (checks.volumeConfirms) points += 4;

  return {
    available: true,
    note: 'Proxy dos blocos objetivos do motor oficial 15m: estrutura, RSI, MACD, EMA, ADX e volume. Nao substitui analyzeAsset completo.',
    points,
    checks,
    values: {
      close: round(last.close, 8),
      rsi: round(rsi, 4),
      macdHistogram: round(macd?.histogram, 8),
      ema21: round(ema21, 8),
      ema50: round(ema50, 8),
      adx: round(adx?.value, 4),
      volumeRatio: round(volumeRatio, 4),
      structureBias,
    },
  };
}

function sameOutcome(saved, recalculated) {
  if (!recalculated) return false;
  return Boolean(saved.confirmed) === Boolean(recalculated.confirmed)
    && Boolean(saved.failed) === Boolean(recalculated.failed)
    && Boolean(saved.inconclusive) === Boolean(recalculated.inconclusive)
    && String(saved.outcomeLabel || '') === String(recalculated.outcomeLabel || '');
}

function summarizeRows(rows) {
  const total = rows.length;
  const savedConfirmed = rows.filter(r => r.saved?.confirmed).length;
  const savedFailed = rows.filter(r => r.saved?.failed).length;
  const savedInconclusive = rows.filter(r => r.saved?.inconclusive).length;
  const recalculated = rows.filter(r => r.recalculated).length;
  const recConfirmed = rows.filter(r => r.recalculated?.confirmed).length;
  const recFailed = rows.filter(r => r.recalculated?.failed).length;
  const recInconclusive = rows.filter(r => r.recalculated?.inconclusive).length;
  const matches = rows.filter(r => r.recalculationMatchesSaved).length;
  const antiLookaheadPass = rows.filter(r => r.antiLookahead.pass).length;
  const motorAvailable = rows.filter(r => r.motor15mProxy?.available).length;
  const motorVolumeWouldConfirm = rows.filter(r => r.motor15mProxy?.checks?.volumeConfirms).length;
  const lowVolumeConfirmed = rows.filter(r => r.saved?.confirmed && num(r.anchor?.volumeRatio) != null && r.anchor.volumeRatio < 0.75).length;
  const emaNotStackedConfirmed = rows.filter(r => r.saved?.confirmed && !r.motor15mProxy?.checks?.emaStackLong).length;
  const motorHighConfluenceConfirmed = rows.filter(r => r.saved?.confirmed && Number(r.motor15mProxy?.points || 0) >= 65).length;

  return {
    total,
    saved: {
      confirmed: savedConfirmed,
      failed: savedFailed,
      inconclusive: savedInconclusive,
      confirmationRatePct: pct(savedConfirmed, total),
      failureRatePct: pct(savedFailed, total),
    },
    recalculated: {
      available: recalculated,
      confirmed: recConfirmed,
      failed: recFailed,
      inconclusive: recInconclusive,
      confirmationRatePct: pct(recConfirmed, recalculated),
      failureRatePct: pct(recFailed, recalculated),
      matchesSaved: matches,
      matchRatePct: pct(matches, recalculated),
    },
    antiLookahead: {
      pass: antiLookaheadPass,
      passRatePct: pct(antiLookaheadPass, total),
    },
    motor15mProxy: {
      available: motorAvailable,
      volumeWouldConfirm: motorVolumeWouldConfirm,
      volumeConfirmRatePct: pct(motorVolumeWouldConfirm, motorAvailable),
      confirmedWithLowVolume: lowVolumeConfirmed,
      confirmedWithEmaNotStacked: emaNotStackedConfirmed,
      confirmedWithHighProxyConfluence: motorHighConfluenceConfirmed,
    },
  };
}

function compactRow(row) {
  return {
    timelineId: row.timelineId,
    observationId: row.observationId,
    outcomeId: row.outcomeId,
    symbol: row.symbol,
    eventType: row.eventType,
    anchorTime: row.anchorTime,
    saved: row.saved,
    recalculated: row.recalculated,
    recalculationMatchesSaved: row.recalculationMatchesSaved,
    antiLookahead: row.antiLookahead,
    anchor: row.anchor,
    before: row.before,
    motor15mProxy: row.motor15mProxy,
  };
}

async function main() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGO_URI/MONGODB_URI ausente.');

  await fs.mkdir(OUT_DIR, { recursive: true });
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 20_000 });

  const generatedAt = new Date();
  const [timelineTotal, observationTotal, outcomeTotal, candleTotal, snapshotTotal] = await Promise.all([
    AndrosIntelligentTimeline.countDocuments({}),
    AndrosIntelligentObservation.countDocuments({}),
    AndrosIntelligentOutcome.countDocuments({}),
    AndrosIntelligentCandle.countDocuments({}),
    AndrosIntelligentSnapshot.countDocuments({}),
  ]);

  const aggregates = await AndrosIntelligentPatternAggregate.find({
    market: 'crypto',
    timeframe: '15m',
    eventType: { $in: EVENTS },
    scopeType: { $in: ['market', 'asset_class', 'global_event'] },
  }).sort({ occurrences: -1, confirmationRate: -1 }).lean();

  const timelines = await AndrosIntelligentTimeline.find({
    market: 'crypto',
    primaryTimeframe: '15m',
    eventType: { $in: EVENTS },
  }).sort({ anchorTime: 1 }).lean();

  const observationIds = [...new Set(timelines.map(t => String(t.observationId || '')).filter(Boolean))];
  const outcomeIds = [...new Set(timelines.map(t => String(t.outcomeId || '')).filter(Boolean))];
  const observations = await AndrosIntelligentObservation.find({ _id: { $in: observationIds } }).lean();
  const outcomes = await AndrosIntelligentOutcome.find({ _id: { $in: outcomeIds } }).lean();
  const snapshotIds = [...new Set(observations.map(o => String(o.snapshotId || '')).filter(Boolean))];
  const snapshots = await AndrosIntelligentSnapshot.find({ _id: { $in: snapshotIds } }).lean();
  const observationById = new Map(observations.map(item => [String(item._id), item]));
  const outcomeById = new Map(outcomes.map(item => [String(item._id), item]));
  const snapshotById = new Map(snapshots.map(item => [String(item._id), item]));

  const candleCache = new Map();
  const rows = [];
  for (const timeline of timelines) {
    const observation = timeline.observationId
      ? observationById.get(String(timeline.observationId))
      : null;
    const savedOutcome = timeline.outcomeId
      ? outcomeById.get(String(timeline.outcomeId))
      : null;
    const observationSnapshot = observation?.snapshotId
      ? snapshotById.get(String(observation.snapshotId))
      : null;

    const cacheKey = `${timeline.market}:${timeline.symbol}:${timeline.primaryTimeframe}`;
    if (!candleCache.has(cacheKey)) {
      const candles = await AndrosIntelligentCandle.find({
        market: timeline.market,
        symbol: timeline.symbol,
        timeframe: timeline.primaryTimeframe,
        isClosed: true,
      }).sort({ openTime: 1 }).lean();
      candleCache.set(cacheKey, candles.map(fromMongoCandle));
    }
    const candles = candleCache.get(cacheKey);
    const anchorMs = new Date(observation?.timestamp || timeline.anchorTime).getTime();
    const savedFutureCandleCount = Math.max(2, Number(savedOutcome?.evaluatedAfterCandles || 8));
    const futureCandles = candles.filter(c => candleTime(c) > anchorMs).slice(0, savedFutureCandleCount);
    const decisionCandles = candles.filter(c => candleTime(c) <= anchorMs);
    const recalculated = observation
      ? evaluateAndrosIntelligentOutcome(observation, futureCandles, { afterCandles: 5 })
      : null;

    const anchor = (timeline.windows || []).find(w => w.offsetMinutes === 0)
      || (timeline.windows || []).find(w => w.offsetMinutes > 0)
      || null;
    const before = [...(timeline.windows || [])].filter(w => w.offsetMinutes < 0 && w.available).at(-1) || null;
    const motor15mProxy = classifyMotor15mProxy(decisionCandles, anchor);
    const futureWindowUsedForDecision = (timeline.windows || [])
      .filter(w => w.offsetMinutes <= 0 && w.snapshotTime)
      .some(w => new Date(w.snapshotTime).getTime() > anchorMs + 12 * 60_000);
    const observationSnapshotOk = observationSnapshot?.timestamp
      ? new Date(observationSnapshot.timestamp).getTime() <= anchorMs + 1_000
      : false;
    const futureCandlesStrictlyAfterAnchor = futureCandles.every(c => candleTime(c) > anchorMs);

    const saved = {
      outcomeLabel: timeline.outcomeLabel,
      confirmed: Boolean(timeline.confirmed),
      failed: Boolean(timeline.failed),
      inconclusive: Boolean(timeline.inconclusive),
      movePct: round(timeline.movePct),
      maxFavorableMovePct: round(timeline.maxFavorableMovePct),
      maxAdverseMovePct: round(timeline.maxAdverseMovePct),
    };

    rows.push({
      timelineId: String(timeline._id),
      observationId: String(timeline.observationId || ''),
      outcomeId: String(timeline.outcomeId || ''),
      symbol: timeline.symbol,
      eventType: timeline.eventType,
      expectedDirection: timeline.expectedDirection,
      anchorTime: timeline.anchorTime,
      observationTimestamp: observation?.timestamp || null,
      saved,
      savedOutcome: savedOutcome ? {
        outcomeId: String(savedOutcome._id),
        outcomeLabel: savedOutcome.outcomeLabel,
        evaluatedAfterCandles: savedOutcome.evaluatedAfterCandles,
        priceAtObservation: round(savedOutcome.priceAtObservation, 8),
        priceAfter: round(savedOutcome.priceAfter, 8),
      } : null,
      recalculated: recalculated ? {
        outcomeLabel: recalculated.outcomeLabel,
        confirmed: Boolean(recalculated.confirmed),
        failed: Boolean(recalculated.failed),
        inconclusive: Boolean(recalculated.inconclusive),
        evaluatedAfterCandles: recalculated.evaluatedAfterCandles,
        priceAtObservation: round(recalculated.priceAtObservation, 8),
        priceAfter: round(recalculated.priceAfter, 8),
        movePct: round(recalculated.movePct),
        maxFavorableMovePct: round(recalculated.maxFavorableMovePct),
        maxAdverseMovePct: round(recalculated.maxAdverseMovePct),
      } : null,
      recalculationMatchesSaved: sameOutcome(saved, recalculated),
      antiLookahead: {
        pass: Boolean(observationSnapshotOk && futureCandlesStrictlyAfterAnchor && !futureWindowUsedForDecision),
        observationSnapshotOk,
        futureCandlesStrictlyAfterAnchor,
        futureWindowUsedForDecision,
        decisionCandlesAvailable: decisionCandles.length,
        futureCandlesUsed: futureCandles.length,
      },
      before: before ? {
        label: before.label,
        snapshotTime: before.snapshotTime,
        rsi: round(before.rsi),
        macdHistogram: round(before.macdHistogram, 8),
        adx: round(before.adx),
        emaState: before.emaState,
        volumeRatio: round(before.volumeRatio),
        candleMove: before.candleMove,
        structureBias: before.structureBias,
      } : null,
      anchor: anchor ? {
        label: anchor.label,
        snapshotTime: anchor.snapshotTime,
        rsi: round(anchor.rsi),
        macdHistogram: round(anchor.macdHistogram, 8),
        adx: round(anchor.adx),
        emaState: anchor.emaState,
        volumeRatio: round(anchor.volumeRatio),
        candleMove: anchor.candleMove,
        structureBias: anchor.structureBias,
      } : null,
      leadLag: (timeline.leadLag || []).map(item => ({
        indicator: item.indicator,
        status: item.status,
        firstOffsetMinutes: item.firstOffsetMinutes,
      })),
      motor15mProxy,
    });
  }

  const byEvent = Object.fromEntries(
    EVENTS.map(eventType => {
      const eventRows = rows.filter(r => r.eventType === eventType);
      return [eventType, summarizeRows(eventRows)];
    })
  );
  const promisingRows = rows.filter(r => PROMISING_EVENTS.has(r.eventType));
  const allSummary = summarizeRows(rows);
  const promisingSummary = summarizeRows(promisingRows);
  const mismatches = rows.filter(r => r.recalculated && !r.recalculationMatchesSaved).map(compactRow);
  const antiLookaheadFailures = rows.filter(r => !r.antiLookahead.pass).map(compactRow);

  const report = {
    generatedAt,
    methodology: {
      hypothesis: 'Verificar se os numeros do Andros IA sao reais e reproduziveis a partir de Mongo + candles fechados.',
      baseline: 'Motor oficial preservado; comparacao usa proxy dos blocos objetivos 15m do motor atual, sem alterar score.',
      sourceCollections: [
        'AndrosIntelligentTimeline',
        'AndrosIntelligentObservation',
        'AndrosIntelligentOutcome',
        'AndrosIntelligentCandle',
        'AndrosIntelligentSnapshot',
        'AndrosIntelligentPatternAggregate',
      ],
      period: {
        firstAnchorTime: rows[0]?.anchorTime || null,
        lastAnchorTime: rows.at(-1)?.anchorTime || null,
      },
      market: 'crypto',
      timeframe: '15m',
      events: EVENTS,
      antiLookaheadRule: 'Indicadores de decisao usam observation.snapshotId/T0 e candles com openTime <= timestamp da observacao; outcomes sao recalculados somente com candles openTime > timestamp da observacao.',
      approvalCriteria: 'Numeros sao confiaveis se IDs existem, recalc bate com outcome salvo e nao ha uso de candle futuro na decisao.',
    },
    databaseTotals: {
      timelines: timelineTotal,
      observations: observationTotal,
      outcomes: outcomeTotal,
      candles: candleTotal,
      snapshots: snapshotTotal,
    },
    aggregateSourceRows: aggregates.map(item => ({
      aggregateId: String(item._id),
      scopeType: item.scopeType,
      market: item.market,
      assetClass: item.assetClass,
      symbol: item.symbol,
      timeframe: item.timeframe,
      eventType: item.eventType,
      expectedDirection: item.expectedDirection,
      regime: item.regime,
      occurrences: item.occurrences,
      confirmedOutcomes: item.confirmedOutcomes,
      failedOutcomes: item.failedOutcomes,
      inconclusiveOutcomes: item.inconclusiveOutcomes,
      confirmationRate: round(item.confirmationRate),
      failureRate: round(item.failureRate),
      avgMFEPct: round(item.avgMFEPct),
      avgMAEPct: round(item.avgMAEPct),
      confidence: item.confidence,
      sampleStage: item.sampleStage,
    })),
    summary: {
      allAuditedTimelines: allSummary,
      promisingLongPatterns: promisingSummary,
      byEvent,
      mismatches: {
        count: mismatches.length,
        rows: mismatches.slice(0, 50),
      },
      antiLookaheadFailures: {
        count: antiLookaheadFailures.length,
        rows: antiLookaheadFailures.slice(0, 50),
      },
    },
    samples: {
      confirmedPromising: promisingRows.filter(r => r.saved.confirmed).slice(0, 30).map(compactRow),
      failedPromising: promisingRows.filter(r => r.saved.failed).slice(0, 20).map(compactRow),
      reversalSamples: rows.filter(r => /^reversal_attempt/.test(r.eventType)).slice(0, 20).map(compactRow),
    },
    rows: rows.map(compactRow),
  };

  const jsonPath = path.join(OUT_DIR, 'andros_reality_audit.json');
  await fs.writeFile(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  const md = [
    '# Auditoria de realidade dos numeros do Andros IA',
    '',
    `Gerado em: ${generatedAt.toISOString()}`,
    '',
    '## Metodologia',
    '',
    '- Fonte: MongoDB, colecoes AndrosIntelligent* em modo somente leitura.',
    '- Recorte: cripto 15m; eventos start_up_move, pullback_trend_up, reversal_attempt_up e reversal_attempt_down.',
    '- Recalculo: cada outcome foi recalculado usando somente candles com openTime posterior ao timestamp da observacao.',
    '- Anti-lookahead: indicadores de decisao usam snapshot da observacao/T0; candles futuros entram apenas na medicao posterior.',
    '- Comparacao com motor atual: proxy dos blocos objetivos do motor oficial 15m, sem chamar ordem, executor ou rede externa.',
    '',
    '## Totais do banco',
    '',
    `- Timelines: ${timelineTotal}`,
    `- Observacoes: ${observationTotal}`,
    `- Outcomes: ${outcomeTotal}`,
    `- Candles: ${candleTotal}`,
    `- Snapshots: ${snapshotTotal}`,
    '',
    '## Resultado geral',
    '',
    `- Timelines auditadas no recorte: ${allSummary.total}`,
    `- Recalculo disponivel: ${allSummary.recalculated.available}`,
    `- Recalculo bateu com salvo: ${allSummary.recalculated.matchesSaved}/${allSummary.recalculated.available} (${allSummary.recalculated.matchRatePct}%)`,
    `- Anti-lookahead PASS: ${allSummary.antiLookahead.pass}/${allSummary.total} (${allSummary.antiLookahead.passRatePct}%)`,
    `- Divergencias salvas vs recalculadas: ${mismatches.length}`,
    '',
    '## Padroes longs promissores',
    '',
    `- Timelines start_up_move/pullback_trend_up: ${promisingSummary.total}`,
    `- Confirmados salvos: ${promisingSummary.saved.confirmed} (${promisingSummary.saved.confirmationRatePct}%)`,
    `- Falhas salvas: ${promisingSummary.saved.failed} (${promisingSummary.saved.failureRatePct}%)`,
    `- Recalculo bateu com salvo: ${promisingSummary.recalculated.matchesSaved}/${promisingSummary.recalculated.available} (${promisingSummary.recalculated.matchRatePct}%)`,
    `- Confirmados com volume baixo (<0.75x): ${promisingSummary.motor15mProxy.confirmedWithLowVolume}`,
    `- Confirmados sem EMA21>EMA50 plenamente empilhada no proxy: ${promisingSummary.motor15mProxy.confirmedWithEmaNotStacked}`,
    `- Confirmados com confluencia classica alta no proxy (>=65 pts): ${promisingSummary.motor15mProxy.confirmedWithHighProxyConfluence}`,
    '',
    '## Por evento',
    '',
    '| Evento | Total | Conf salvo | Falha salvo | Match recalc | Anti-lookahead | Volume confirmaria no motor |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...EVENTS.map(eventType => {
      const s = byEvent[eventType];
      return `| ${eventType} | ${s.total} | ${s.saved.confirmed} (${s.saved.confirmationRatePct}%) | ${s.saved.failed} (${s.saved.failureRatePct}%) | ${s.recalculated.matchesSaved}/${s.recalculated.available} (${s.recalculated.matchRatePct}%) | ${s.antiLookahead.pass}/${s.total} (${s.antiLookahead.passRatePct}%) | ${s.motor15mProxy.volumeWouldConfirm}/${s.motor15mProxy.available} (${s.motor15mProxy.volumeConfirmRatePct}%) |`;
    }),
    '',
    '## Veredito',
    '',
    mismatches.length === 0 && antiLookaheadFailures.length === 0
      ? 'Os numeros auditados neste recorte sao reproduziveis: todos os outcomes recalculados bateram com o salvo e a checagem anti-lookahead passou.'
      : 'Os numeros exigem cautela: ha divergencias de recalc ou falhas anti-lookahead listadas no JSON.',
    '',
    'Mesmo quando os numeros sao reais, eles ainda sao evidencia observacional. Nao autorizam trocar o motor oficial sem replay pareado e walk-forward.',
    '',
    '## Arquivos',
    '',
    `- JSON completo: ${jsonPath}`,
    '',
  ].join('\n');

  const mdPath = path.join(OUT_DIR, 'andros_reality_audit.md');
  await fs.writeFile(mdPath, md, 'utf8');

  console.log(JSON.stringify({
    ok: true,
    output: { jsonPath, mdPath },
    summary: report.summary,
  }, null, 2));
}

main().catch(async error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect().catch(() => {});
});
