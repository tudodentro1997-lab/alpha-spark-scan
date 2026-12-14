import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import ccxt from 'ccxt';
import { analyzeAsset } from '../services/analysis/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../..');
const OUTPUT_DIR = path.join(ROOT, 'audit_results', 'btc_direction_2025');
const CACHE_DIR = path.join(OUTPUT_DIR, 'cache');

const SYMBOL = 'BTC/USDT';
const MARKET_SYMBOL = 'BTCUSDT';
const BASE_TIMEFRAME = '5m';
const FETCH_START = Date.parse(process.env.AUDIT_FETCH_START || '2024-05-01T00:00:00.000Z');
const TEST_START = Date.parse(process.env.AUDIT_TEST_START || '2025-01-01T00:00:00.000Z');
const TEST_END = Date.parse(process.env.AUDIT_TEST_END || '2026-01-01T00:00:00.000Z');
const STEP_MINUTES = Math.max(15, Number(process.env.AUDIT_STEP_MINUTES || 60));
const EVENT_COOLDOWN_HOURS = Math.max(1, Number(process.env.AUDIT_EVENT_COOLDOWN_HOURS || 12));
const MAX_CANDLES_PER_TF = Math.max(250, Number(process.env.AUDIT_MAX_CANDLES_PER_TF || 600));
const BATCH_LIMIT = 1500;

const TF_MS = Object.freeze({
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
});

const HORIZONS = Object.freeze([
  { key: '4h', hours: 4, meaningfulPct: 0.5 },
  { key: '12h', hours: 12, meaningfulPct: 0.75 },
  { key: '24h', hours: 24, meaningfulPct: 1.0 },
  { key: '72h', hours: 72, meaningfulPct: 2.0 },
]);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function iso(ms) {
  return new Date(ms).toISOString();
}

function round(value, decimals = 4) {
  if (!Number.isFinite(Number(value))) return null;
  return Number(Number(value).toFixed(decimals));
}

function pct(value, decimals = 2) {
  if (!Number.isFinite(Number(value))) return '0.00%';
  return `${Number(value).toFixed(decimals)}%`;
}

function median(values = []) {
  const clean = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!clean.length) return 0;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

function avg(values = []) {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
}

function normalizeDirection(value) {
  const text = String(value || '').trim().toUpperCase();
  if (text.includes('LONG') || text.includes('COMPRA') || text === 'BULLISH') return 'LONG';
  if (text.includes('SHORT') || text.includes('VENDA') || text === 'BEARISH') return 'SHORT';
  return 'NO_TRADE';
}

function extractOfficialDirection(analysis = {}) {
  const candidates = [
    analysis.rawSignal,
    analysis.signal,
    analysis.finalSignal,
    analysis.manualEntryVerdict?.direction,
    analysis.directionalDecision?.signal,
  ];
  for (const candidate of candidates) {
    const direction = normalizeDirection(candidate);
    if (direction !== 'NO_TRADE') return direction;
  }
  return 'NO_TRADE';
}

function extractBiasDirection(analysis = {}) {
  const candidates = [
    analysis.directionalDecision?.preferredDirection,
    analysis.preMoveIntelligence?.directionBias,
    analysis.movementLifecycle?.direction,
    analysis.marketRegime?.direction,
    analysis.multiTimeframeComposite?.direction,
  ];
  for (const candidate of candidates) {
    const direction = normalizeDirection(candidate);
    if (direction !== 'NO_TRADE') return direction;
  }
  return 'NO_TRADE';
}

function classifySetup(analysis = {}) {
  const haystack = [
    analysis.setupType,
    analysis.setup?.name,
    analysis.tradeContext?.setupType,
    analysis.marketRegime?.dominantRegime,
    analysis.marketRegime?.action,
    analysis.movementLifecycle?.phase,
    analysis.preMoveIntelligence?.phase,
    analysis.entryTiming?.phase,
  ].filter(Boolean).join(' ').toUpperCase();

  if (/REVERS|CHOCH|TURNING/.test(haystack)) return 'REVERSAL';
  if (/PULLBACK|RETEST/.test(haystack)) return 'PULLBACK';
  if (/BREAKOUT|ROMP|IGNITION|DISPLACEMENT/.test(haystack)) return 'BREAKOUT';
  if (/CONTINUATION|TREND/.test(haystack)) return 'CONTINUATION';
  if (/SQUEEZE|PRE_EXPLOSION|COMPRESSION|ACCUMULATION|DISTRIBUTION/.test(haystack)) return 'PRE_MOVEMENT';
  if (/RANGE|NO_EDGE|SIDEWAYS|CHOP/.test(haystack)) return 'RANGE';
  return 'OTHER';
}

function extractStatus(analysis = {}) {
  return String(
    analysis.publicStatus ||
    analysis.manualEntryVerdict?.status ||
    analysis.opportunityState ||
    analysis.signalStage ||
    analysis.entryTiming?.action ||
    'UNKNOWN'
  ).toUpperCase();
}

function cachePath() {
  const start = iso(FETCH_START).slice(0, 10);
  const end = iso(TEST_END).slice(0, 10);
  return path.join(CACHE_DIR, `${MARKET_SYMBOL}_${BASE_TIMEFRAME}_${start}_${end}.json.gz`);
}

async function fetchHistorical5m() {
  ensureDir(CACHE_DIR);
  const file = cachePath();
  if (fs.existsSync(file)) {
    console.log(`[BTC AUDIT] Carregando cache ${file}`);
    return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  }

  const exchange = new ccxt.binance({
    enableRateLimit: true,
    options: { defaultType: 'future' },
  });

  console.log(`[BTC AUDIT] Baixando ${SYMBOL} ${BASE_TIMEFRAME}: ${iso(FETCH_START)} -> ${iso(TEST_END)}`);
  await exchange.loadMarkets();

  const all = [];
  let since = FETCH_START;
  let emptyBatches = 0;

  while (since < TEST_END) {
    const batch = await exchange.fetchOHLCV(SYMBOL, BASE_TIMEFRAME, since, BATCH_LIMIT);
    if (!Array.isArray(batch) || batch.length === 0) {
      emptyBatches += 1;
      if (emptyBatches >= 3) break;
      since += TF_MS[BASE_TIMEFRAME] * BATCH_LIMIT;
      continue;
    }

    emptyBatches = 0;
    for (const row of batch) {
      const openTime = Number(row[0]);
      if (openTime < FETCH_START || openTime >= TEST_END) continue;
      all.push({
        time: openTime,
        openTime,
        closeTime: openTime + TF_MS[BASE_TIMEFRAME],
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      });
    }

    const lastTime = Number(batch.at(-1)?.[0]);
    if (!Number.isFinite(lastTime) || lastTime < since) break;
    since = lastTime + TF_MS[BASE_TIMEFRAME];

    if (all.length % 30_000 < BATCH_LIMIT) {
      console.log(`[BTC AUDIT] ${all.length} candles; até ${iso(lastTime)}`);
    }
  }

  const unique = [...new Map(all.map(candle => [candle.openTime, candle])).values()]
    .sort((a, b) => a.openTime - b.openTime);

  if (unique.length < 100_000) {
    throw new Error(`HISTORICAL_DATA_INCOMPLETE: apenas ${unique.length} candles de 5m`);
  }

  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(unique)));
  console.log(`[BTC AUDIT] Cache salvo com ${unique.length} candles.`);
  return unique;
}

function aggregateCandles(baseCandles, timeframeMs) {
  const result = [];
  let current = null;

  for (const candle of baseCandles) {
    const bucket = Math.floor(candle.openTime / timeframeMs) * timeframeMs;
    if (!current || current.openTime !== bucket) {
      if (current) result.push(current);
      current = {
        time: bucket,
        openTime: bucket,
        closeTime: bucket + timeframeMs,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      };
      continue;
    }

    current.high = Math.max(current.high, candle.high);
    current.low = Math.min(current.low, candle.low);
    current.close = candle.close;
    current.volume += candle.volume;
  }

  if (current) result.push(current);
  return result;
}

function upperBoundClosed(candles, timeMs) {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (candles[mid].closeTime <= timeMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function lowerBoundOpen(candles, timeMs) {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (candles[mid].openTime < timeMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function sliceClosed(candles, timeMs, limit = MAX_CANDLES_PER_TF) {
  const end = upperBoundClosed(candles, timeMs);
  return candles.slice(Math.max(0, end - limit), end);
}

function closeAtOrAfter(candles, targetTime) {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (candles[mid].closeTime < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return candles[lo]?.close ?? null;
}

function pathExcursion(candles5m, fromTime, toTime, entryPrice, direction) {
  const start = lowerBoundOpen(candles5m, fromTime);
  const end = lowerBoundOpen(candles5m, toTime);
  const window = candles5m.slice(start, end);
  if (!window.length || !Number.isFinite(entryPrice) || entryPrice <= 0) {
    return { mfePct: null, maePct: null };
  }

  const maxHigh = Math.max(...window.map(c => c.high));
  const minLow = Math.min(...window.map(c => c.low));
  if (direction === 'LONG') {
    return {
      mfePct: ((maxHigh - entryPrice) / entryPrice) * 100,
      maePct: ((entryPrice - minLow) / entryPrice) * 100,
    };
  }
  return {
    mfePct: ((entryPrice - minLow) / entryPrice) * 100,
    maePct: ((maxHigh - entryPrice) / entryPrice) * 100,
  };
}

function buildTicker(closed5m) {
  const last = closed5m.at(-1);
  const previous24h = closed5m[Math.max(0, closed5m.length - 289)];
  const quoteVolume = closed5m.slice(-288).reduce((sum, candle) => sum + candle.volume * candle.close, 0);
  return {
    lastPrice: last.close,
    last: last.close,
    close: last.close,
    priceChangePercent: previous24h?.close
      ? ((last.close - previous24h.close) / previous24h.close) * 100
      : 0,
    quoteVolume,
  };
}

function buildRecord({ timeMs, analysis, direction, biasDirection, price, candles5m }) {
  const horizons = {};
  for (const horizon of HORIZONS) {
    const targetTime = timeMs + horizon.hours * 60 * 60_000;
    const futureClose = closeAtOrAfter(candles5m, targetTime);
    if (!Number.isFinite(futureClose)) continue;
    const returnPct = ((futureClose - price) / price) * 100;
    const alignedReturnPct = direction === 'LONG' ? returnPct : -returnPct;
    horizons[horizon.key] = {
      hours: horizon.hours,
      thresholdPct: horizon.meaningfulPct,
      futureClose: round(futureClose, 2),
      returnPct: round(returnPct),
      alignedReturnPct: round(alignedReturnPct),
      correctSign: alignedReturnPct > 0,
      meaningful: Math.abs(returnPct) >= horizon.meaningfulPct,
      correctMeaningful: Math.abs(returnPct) >= horizon.meaningfulPct ? alignedReturnPct > 0 : null,
    };
  }

  const excursion = pathExcursion(
    candles5m,
    timeMs,
    timeMs + 24 * 60 * 60_000,
    price,
    direction,
  );

  return {
    timestamp: timeMs,
    date: iso(timeMs),
    month: iso(timeMs).slice(0, 7),
    price: round(price, 2),
    direction,
    biasDirection,
    score100: round(analysis.score100 ?? analysis.confidenceScore ?? analysis.score ?? 0, 2),
    directionalScore: round(analysis.directionalDecision?.selectedScore ?? 0, 2),
    edgeDelta: round(analysis.directionalDecision?.edgeDelta ?? 0, 2),
    setup: classifySetup(analysis),
    setupRaw: analysis.setupType || analysis.setup?.name || null,
    status: extractStatus(analysis),
    isExecutable: analysis.isExecutable === true,
    blocked: analysis.blockedByGuard === true || (analysis.executionBlockers || []).length > 0,
    primaryBlocker: analysis.executionBlockers?.[0] || analysis.noTradeReason || null,
    regime: analysis.marketRegime?.dominantRegime || null,
    lifecycle: analysis.movementLifecycle?.phase || null,
    preMovePhase: analysis.preMoveIntelligence?.phase || null,
    mfe24hPct: round(excursion.mfePct),
    mae24hPct: round(excursion.maePct),
    horizons,
  };
}

function selectIndependentEvents(records) {
  const cooldownMs = EVENT_COOLDOWN_HOURS * 60 * 60_000;
  const events = [];
  let previous = null;

  for (const record of records) {
    const changed = !previous ||
      previous.direction !== record.direction ||
      previous.setup !== record.setup ||
      previous.isExecutable !== record.isExecutable ||
      record.timestamp - previous.timestamp >= cooldownMs;

    if (changed) {
      events.push(record);
      previous = record;
    }
  }
  return events;
}

function horizonMetrics(records, horizonKey) {
  const available = records.filter(record => record.horizons?.[horizonKey]);
  const meaningful = available.filter(record => record.horizons[horizonKey].meaningful);
  const correct = available.filter(record => record.horizons[horizonKey].correctSign).length;
  const correctMeaningful = meaningful.filter(record => record.horizons[horizonKey].correctMeaningful).length;

  return {
    samples: available.length,
    signAccuracyPct: available.length ? (correct / available.length) * 100 : 0,
    meaningfulSamples: meaningful.length,
    meaningfulCoveragePct: available.length ? (meaningful.length / available.length) * 100 : 0,
    meaningfulAccuracyPct: meaningful.length ? (correctMeaningful / meaningful.length) * 100 : 0,
    avgAlignedReturnPct: avg(available.map(record => record.horizons[horizonKey].alignedReturnPct)),
    medianAlignedReturnPct: median(available.map(record => record.horizons[horizonKey].alignedReturnPct)),
    avgMfe24hPct: avg(available.map(record => record.mfe24hPct)),
    avgMae24hPct: avg(available.map(record => record.mae24hPct)),
  };
}

function groupMetrics(records, keyFn, horizonKey = '24h') {
  const groups = new Map();
  for (const record of records) {
    const key = keyFn(record) || 'UNKNOWN';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return Object.fromEntries(
    [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([key, values]) => [key, {
        total: values.length,
        executable: values.filter(value => value.isExecutable).length,
        ...horizonMetrics(values, horizonKey),
      }])
  );
}

function summarize({ evaluations, records, biasRecords, failures }) {
  const events = selectIndependentEvents(records);
  const biasEvents = selectIndependentEvents(biasRecords);
  return {
    metadata: {
      symbol: SYMBOL,
      market: 'Binance USDT-M Futures',
      baseTimeframe: BASE_TIMEFRAME,
      testStart: iso(TEST_START),
      testEndExclusive: iso(TEST_END),
      warmupStart: iso(FETCH_START),
      stepMinutes: STEP_MINUTES,
      eventCooldownHours: EVENT_COOLDOWN_HOURS,
      generatedAt: new Date().toISOString(),
      historicalDerivatives: 'unavailable_not_mocked',
    },
    coverage: {
      evaluations,
      failures,
      officialDirectionalSnapshots: records.length,
      officialDirectionalCoveragePct: evaluations ? (records.length / evaluations) * 100 : 0,
      officialIndependentEvents: events.length,
      executableSnapshots: records.filter(record => record.isExecutable).length,
      executableEvents: events.filter(record => record.isExecutable).length,
      directionalBiasSnapshots: biasRecords.length,
      directionalBiasEvents: biasEvents.length,
      abstentionPct: evaluations ? ((evaluations - records.length) / evaluations) * 100 : 0,
    },
    officialSnapshots: Object.fromEntries(HORIZONS.map(h => [h.key, horizonMetrics(records, h.key)])),
    officialIndependentEvents: Object.fromEntries(HORIZONS.map(h => [h.key, horizonMetrics(events, h.key)])),
    executableIndependentEvents: Object.fromEntries(HORIZONS.map(h => [h.key, horizonMetrics(events.filter(r => r.isExecutable), h.key)])),
    biasIndependentEvents: Object.fromEntries(HORIZONS.map(h => [h.key, horizonMetrics(biasEvents, h.key)])),
    bySetup24h: groupMetrics(events, record => record.setup, '24h'),
    byMonth24h: groupMetrics(events, record => record.month, '24h'),
    byDirection24h: groupMetrics(events, record => record.direction, '24h'),
    events,
    biasEvents,
  };
}

function metricLine(label, metric) {
  return `| ${label} | ${metric.samples} | ${pct(metric.signAccuracyPct)} | ${metric.meaningfulSamples} | ${pct(metric.meaningfulAccuracyPct)} | ${pct(metric.avgAlignedReturnPct)} |`;
}

function groupTable(groups = {}) {
  const lines = [
    '| Grupo | Eventos | Executáveis | Acerto sinal 24h | Movimentos relevantes | Acerto relevante | Retorno alinhado médio |',
    '|---|---:|---:|---:|---:|---:|---:|',
  ];
  for (const [key, value] of Object.entries(groups)) {
    lines.push(`| ${key} | ${value.total} | ${value.executable} | ${pct(value.signAccuracyPct)} | ${value.meaningfulSamples} | ${pct(value.meaningfulAccuracyPct)} | ${pct(value.avgAlignedReturnPct)} |`);
  }
  return lines.join('\n');
}

function buildMarkdown(summary) {
  const official = summary.officialIndependentEvents;
  const executable = summary.executableIndependentEvents;
  const bias = summary.biasIndependentEvents;
  const coverage = summary.coverage;

  return `# Auditoria de Direção BTC — Motor Oficial do Andros — 2025\n\n` +
`## Escopo\n\n` +
`- Período avaliado: **1º de janeiro a 31 de dezembro de 2025**.\n` +
`- Aquecimento: candles desde **1º de maio de 2024**.\n` +
`- Mercado: **BTC/USDT Binance Futures**.\n` +
`- Motor: \`backend/src/services/analysis/index.js\`.\n` +
`- Avaliação: a cada **${STEP_MINUTES} minutos**, usando somente candles já fechados.\n` +
`- OI, funding histórico detalhado e CVD histórico não foram inventados; ficaram indisponíveis.\n` +
`- Este teste mede **direção**, não lucratividade de uma estratégia completa.\n\n` +
`## Cobertura\n\n` +
`- Avaliações processadas: **${coverage.evaluations}**\n` +
`- Falhas de análise: **${coverage.failures}**\n` +
`- Leituras oficiais LONG/SHORT: **${coverage.officialDirectionalSnapshots}** (${pct(coverage.officialDirectionalCoveragePct)})\n` +
`- Eventos independentes oficiais: **${coverage.officialIndependentEvents}**\n` +
`- Eventos executáveis: **${coverage.executableEvents}**\n` +
`- Taxa de abstenção: **${pct(coverage.abstentionPct)}**\n\n` +
`## Acerto da direção — eventos independentes oficiais\n\n` +
`| Horizonte | Amostras | Acerto do sinal | Movimentos relevantes | Acerto nos relevantes | Retorno alinhado médio |\n` +
`|---|---:|---:|---:|---:|---:|\n` +
HORIZONS.map(h => metricLine(h.key, official[h.key])).join('\n') + '\n\n' +
`## Somente eventos que o motor considerou executáveis\n\n` +
`| Horizonte | Amostras | Acerto do sinal | Movimentos relevantes | Acerto nos relevantes | Retorno alinhado médio |\n` +
`|---|---:|---:|---:|---:|---:|\n` +
HORIZONS.map(h => metricLine(h.key, executable[h.key])).join('\n') + '\n\n' +
`## Viés direcional, inclusive quando a entrada não foi liberada\n\n` +
`| Horizonte | Amostras | Acerto do sinal | Movimentos relevantes | Acerto nos relevantes | Retorno alinhado médio |\n` +
`|---|---:|---:|---:|---:|---:|\n` +
HORIZONS.map(h => metricLine(h.key, bias[h.key])).join('\n') + '\n\n' +
`## Resultado por tipo de movimento — 24h\n\n${groupTable(summary.bySetup24h)}\n\n` +
`## Resultado por mês — 24h\n\n${groupTable(summary.byMonth24h)}\n\n` +
`## Interpretação obrigatória\n\n` +
`1. Acerto de direção acima de 50% só é útil quando existe amostra suficiente e retorno alinhado positivo.\n` +
`2. Muitos registros horários do mesmo movimento não são tratados como oportunidades independentes; por isso existe a visão de eventos com cooldown.\n` +
`3. Um motor pode acertar a direção e ainda perder dinheiro por entrada atrasada, stop, alvo, taxas ou gestão.\n` +
`4. Este relatório não deve ser usado para afirmar precisão ou rentabilidade sem revisar os eventos e executar um backtest de trade separado.\n`;
}

async function run() {
  ensureDir(OUTPUT_DIR);
  const candles5m = await fetchHistorical5m();
  const market = {
    '5m': candles5m,
    '15m': aggregateCandles(candles5m, TF_MS['15m']),
    '1h': aggregateCandles(candles5m, TF_MS['1h']),
    '4h': aggregateCandles(candles5m, TF_MS['4h']),
    '1d': aggregateCandles(candles5m, TF_MS['1d']),
  };

  const records = [];
  const biasRecords = [];
  let evaluations = 0;
  let failures = 0;
  const stepMs = STEP_MINUTES * 60_000;

  console.log(`[BTC AUDIT] Iniciando replay: ${iso(TEST_START)} -> ${iso(TEST_END)}`);

  for (let timeMs = TEST_START; timeMs < TEST_END; timeMs += stepMs) {
    const klines5m = sliceClosed(market['5m'], timeMs);
    const klines15m = sliceClosed(market['15m'], timeMs);
    const klines1h = sliceClosed(market['1h'], timeMs);
    const klines4h = sliceClosed(market['4h'], timeMs);
    const klines1d = sliceClosed(market['1d'], timeMs);

    if (klines5m.length < 250 || klines15m.length < 200 || klines1h.length < 200 || klines4h.length < 100 || klines1d.length < 150) {
      continue;
    }

    evaluations += 1;
    const ticker = buildTicker(klines5m);
    const input = {
      ticker,
      klines5m,
      klines15m,
      klines1h,
      klines4h,
      klines1d,
      derivatives: {
        available: false,
        fundingRate: null,
        openInterest: null,
        openInterestUsd: null,
        oiHistory: [],
        orderFlow: { available: false },
      },
      symbol: SYMBOL,
    };

    try {
      const analysis = await analyzeAsset(
        SYMBOL,
        input,
        'binance',
        'futures',
        '1h',
        {
          skipAI: true,
          backtestMode: true,
          requestedTimeframe: '1h',
          manualSelectedTimeframe: '1h',
          source: 'btc_direction_audit_2025',
          skipAutoLearner: true,
          skipDnaProfile: true,
          auditTrace: false,
        },
      );

      if (!analysis) continue;
      const price = Number(klines5m.at(-1)?.close);
      const officialDirection = extractOfficialDirection(analysis);
      const biasDirection = extractBiasDirection(analysis);

      if (officialDirection !== 'NO_TRADE') {
        records.push(buildRecord({
          timeMs,
          analysis,
          direction: officialDirection,
          biasDirection,
          price,
          candles5m,
        }));
      }

      const effectiveBias = biasDirection !== 'NO_TRADE' ? biasDirection : officialDirection;
      if (effectiveBias !== 'NO_TRADE') {
        biasRecords.push(buildRecord({
          timeMs,
          analysis,
          direction: effectiveBias,
          biasDirection: effectiveBias,
          price,
          candles5m,
        }));
      }
    } catch (error) {
      failures += 1;
      if (failures <= 20) {
        console.error(`[BTC AUDIT] Falha em ${iso(timeMs)}: ${error.message}`);
      }
    }

    if (evaluations % 168 === 0) {
      console.log(`[BTC AUDIT] Progresso: ${iso(timeMs)} | avaliações=${evaluations} sinais=${records.length} falhas=${failures}`);
    }
  }

  const summary = summarize({ evaluations, records, biasRecords, failures });
  const report = buildMarkdown(summary);
  const reportPath = path.join(OUTPUT_DIR, 'btc_direction_audit_2025.md');
  const jsonPath = path.join(OUTPUT_DIR, 'btc_direction_audit_2025.json');
  const eventsPath = path.join(OUTPUT_DIR, 'btc_direction_events_2025.json');

  fs.writeFileSync(reportPath, report);
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2));
  fs.writeFileSync(eventsPath, JSON.stringify(summary.events, null, 2));

  console.log(report);
  console.log(`[BTC AUDIT] Relatório: ${reportPath}`);
  console.log(`[BTC AUDIT] JSON: ${jsonPath}`);
}

run().catch(error => {
  console.error('[BTC AUDIT] ERRO FATAL', error);
  process.exitCode = 1;
});
