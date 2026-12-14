import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The production analysis import transitively instantiates CVD. Disable its
// transport before dynamic imports so this historical audit has no live feed.
process.env.CVD_DISABLE_AUTOSTART = 'true';

const [
  { analyzeAsset },
  { calcADX },
  { buildAutoSignalFeedItem },
  { tickerPrefilter, structurePrefilter },
  { shouldPublishScannerSetup },
] = await Promise.all([
  import('../../backend/src/services/analysis/index.js'),
  import('../../backend/src/services/analysis/indicators.js'),
  import('../../backend/src/services/autoSignalFeedService.js'),
  import('../../backend/src/services/scanner/prefilter.js'),
  import('../../backend/src/services/scanner/scannerQualityPolicy.js'),
]);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AS_OF = Date.parse('2026-06-30T23:55:00.000Z');
const BASE_PRICE = 100;

const timeframeMs = {
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000,
};

function round(value, digits = 8) {
  return Number(Number(value).toFixed(digits));
}

function makeCandles({
  timeframe,
  count,
  slope = 0,
  noise = 0.003,
  volume = 1_000_000,
  volumeFactor = 1,
  zeroVolume = false,
  transform = null,
}) {
  const interval = timeframeMs[timeframe];
  const candles = [];
  let previousClose = BASE_PRICE;

  for (let index = 0; index < count; index += 1) {
    const cycle = Math.sin(index * 0.71) * noise + Math.cos(index * 0.19) * noise * 0.45;
    const drift = slope + cycle * 0.18;
    const open = previousClose;
    const close = Math.max(0.000001, open * (1 + drift));
    const range = Math.max(open * noise, Math.abs(close - open) * 1.35, open * 0.0002);
    const high = Math.max(open, close) + range * (0.42 + ((index % 5) * 0.03));
    const low = Math.min(open, close) - range * (0.38 + ((index % 7) * 0.02));
    const candle = {
      time: AS_OF - ((count - index) * interval),
      open: round(open),
      high: round(high),
      low: round(Math.max(0.000001, low)),
      close: round(close),
      volume: zeroVolume ? 0 : round(volume * volumeFactor * (1 + ((index % 9) * 0.025))),
    };
    candles.push(candle);
    previousClose = close;
  }

  return typeof transform === 'function' ? transform(candles) : candles;
}

function rewriteTail(candles, changes, { volumeMultiplier = 1.4, wick = null } = {}) {
  const output = candles.map(candle => ({ ...candle }));
  let previous = output[output.length - changes.length - 1].close;
  changes.forEach((change, offset) => {
    const index = output.length - changes.length + offset;
    const original = output[index];
    const open = previous;
    const close = open * (1 + change);
    const body = Math.max(Math.abs(close - open), open * 0.0003);
    let high = Math.max(open, close) + body * 0.45;
    let low = Math.min(open, close) - body * 0.45;
    if (wick === 'upper' && offset === changes.length - 1) high += body * 3.8;
    if (wick === 'lower' && offset === changes.length - 1) low -= body * 3.8;
    output[index] = {
      ...original,
      open: round(open),
      high: round(high),
      low: round(Math.max(0.000001, low)),
      close: round(close),
      volume: round(Math.max(0, original.volume * volumeMultiplier)),
    };
    previous = close;
  });
  return output;
}

function makeSnapshot(config = {}) {
  const slope = config.slope ?? 0;
  const noise = config.noise ?? 0.003;
  const volume = config.volume ?? 1_000_000;
  const zeroVolume = config.zeroVolume === true;
  const tfSlope = config.tfSlope || {};
  const tfNoise = config.tfNoise || {};
  // Keep the fixture above every production minimum while avoiding a slow,
  // misleading performance test inside this consistency characterization.
  const counts = { '5m': 80, '15m': 80, '1h': 80, '4h': 60, '1d': 40, '1w': 15 };
  const output = {};

  for (const timeframe of Object.keys(counts)) {
    let candles = makeCandles({
      timeframe,
      count: counts[timeframe],
      slope: tfSlope[timeframe] ?? slope,
      noise: tfNoise[timeframe] ?? noise,
      volume,
      zeroVolume,
    });
    const tail = config.tailByTimeframe?.[timeframe] || config.tail;
    if (tail) candles = rewriteTail(candles, tail.changes, tail);
    output[`klines${timeframe}`] = candles;
  }

  const lastClosed = output.klines1h.at(-1);
  output.ticker = {
    lastPrice: lastClosed.close,
    priceChangePercent: round(((lastClosed.close / output.klines1h.at(-25).close) - 1) * 100, 4),
    quoteVolume: volume * 24,
  };
  output.derivatives = {
    available: false,
    source: 'DISABLED_FOR_AUDIT',
    fundingRate: null,
    openInterest: null,
    openInterestUsd: null,
    oiChangePct: null,
    orderFlow: { available: false, source: 'DISABLED_FOR_AUDIT' },
  };
  return output;
}

function findAdxThresholdSlope() {
  let best = { slope: 0, distance: Number.POSITIVE_INFINITY, adx: null };
  for (let step = 0; step <= 240; step += 1) {
    const slope = step * 0.00001;
    const candles = makeCandles({ timeframe: '15m', count: 80, slope, noise: 0.0045 });
    const value = Number(calcADX(candles)?.value ?? calcADX(candles)?.adx ?? NaN);
    const distance = Math.abs(value - 20);
    if (Number.isFinite(value) && distance < best.distance) best = { slope, distance, adx: value };
  }
  return best;
}

const adxThreshold = findAdxThresholdSlope();

const scenarios = [
  { id: 'strong_uptrend', label: 'tendencia forte de alta', config: { slope: 0.0022, noise: 0.0024 } },
  { id: 'strong_downtrend', label: 'tendencia forte de baixa', config: { slope: -0.0022, noise: 0.0024 } },
  { id: 'clean_range', label: 'lateralizacao limpa', config: { slope: 0, noise: 0.0018 } },
  { id: 'chop', label: 'chop', config: { slope: 0, noise: 0.006 } },
  { id: 'confirmed_breakout', label: 'breakout confirmado', config: { slope: 0.00015, noise: 0.0025, tail: { changes: [0.002, 0.003, 0.009, 0.006], volumeMultiplier: 2.2 } } },
  { id: 'fake_breakout', label: 'fake breakout', config: { slope: 0.0001, noise: 0.0025, tail: { changes: [0.002, 0.011, -0.012, -0.004], volumeMultiplier: 1.8, wick: 'upper' } } },
  { id: 'healthy_pullback', label: 'pullback saudavel', config: { slope: 0.0015, noise: 0.0024, tail: { changes: [-0.002, -0.0025, -0.0015, 0.001, 0.002], volumeMultiplier: 0.85 } } },
  { id: 'pullback_to_reversal', label: 'pullback que vira reversao', config: { slope: 0.0012, noise: 0.0025, tail: { changes: [-0.004, -0.006, -0.008, -0.009, -0.006], volumeMultiplier: 1.9 } } },
  { id: 'top_exhaustion', label: 'topo em exaustao', config: { slope: 0.0018, noise: 0.0025, tail: { changes: [0.004, 0.005, 0.002, -0.001], volumeMultiplier: 2.4, wick: 'upper' } } },
  { id: 'bottom_exhaustion', label: 'fundo em exaustao', config: { slope: -0.0018, noise: 0.0025, tail: { changes: [-0.004, -0.005, -0.002, 0.001], volumeMultiplier: 2.4, wick: 'lower' } } },
  { id: 'low_liquidity', label: 'baixa liquidez', config: { slope: 0.0008, noise: 0.003, volume: 10_000 } },
  { id: 'missing_volume', label: 'volume ausente', config: { slope: 0.0008, noise: 0.003, zeroVolume: true } },
  { id: 'adx_at_threshold', label: 'ADX exatamente no threshold', config: { slope: adxThreshold.slope, noise: 0.0045 }, metadata: { closestAdx: adxThreshold.adx, targetAdx: 20 } },
  { id: 'score_at_threshold', label: 'score exatamente no threshold', config: { slope: 0.001, noise: 0.0025 }, policyProbe: { score: 70 } },
  { id: 'score_below_threshold', label: 'score um ponto abaixo', config: { slope: 0.001, noise: 0.0025 }, policyProbe: { score: 69 } },
  { id: 'score_above_threshold', label: 'score um ponto acima', config: { slope: 0.001, noise: 0.0025 }, policyProbe: { score: 71 } },
  { id: 'hard_blocker_high_score', label: 'hard blocker com score alto', config: { slope: 0.0015, noise: 0.0025 }, policyProbe: { score: 95, hardBlocker: 'AUDIT_HARD_BLOCKER' } },
  { id: 'unconfirmed_visual_pattern', label: 'padrao visual nao confirmado', config: { slope: 0, noise: 0.002, tail: { changes: [-0.004, 0.003, -0.0038, 0.001], volumeMultiplier: 0.7 } } },
  { id: 'countertrend_candlestick', label: 'candlestick contra tendencia forte', config: { slope: 0.0018, noise: 0.0023, tail: { changes: [0.003, 0.003, -0.009], volumeMultiplier: 1.4, wick: 'lower' } } },
  { id: 'mtf_conflict', label: 'conflito 15m contra 1h/4h', config: { slope: 0.0012, noise: 0.0025, tfSlope: { '15m': -0.0015, '5m': -0.001 }, tfNoise: { '15m': 0.0025 } } },
  { id: 'same_symbol_spot_futures', label: 'mesmo simbolo em Spot e Futures', config: { slope: 0.001, noise: 0.0025 }, markets: ['spot', 'futures'] },
];

const analysisOptions = source => ({
  source,
  backtestMode: true,
  skipAI: true,
  skipAutoLearner: true,
  skipDnaProfile: true,
  skipOrderBookFetch: true,
  disableNexusAgentsShadow: true,
  btcBias: { trend1h: 'neutral', trend4h: 'neutral', change24h: 0, timestamp: AS_OF },
});

function withPolicyProbe(result, probe) {
  if (!result || !probe) return result;
  const direction = 'LONG';
  const entry = Number(result.analysisPrice || result.price || BASE_PRICE);
  const stop = entry * 0.99;
  const tp1 = entry * 1.02;
  const blockers = probe.hardBlocker ? [probe.hardBlocker] : [];
  return {
    ...result,
    rawSignal: direction,
    signal: 'Long',
    confidenceScore: probe.score,
    score100: probe.score,
    signalStage: 'ENTRY',
    isExecutable: blockers.length === 0,
    executionBlockers: blockers,
    entryPrice: entry,
    stopLoss: stop,
    takeProfit1: tp1,
    takeProfit2: entry * 1.03,
    takeProfit3: entry * 1.04,
    riskReward: 2,
    tradeStrategy: {
      ...(result.tradeStrategy || {}),
      entry,
      plannedEntry: entry,
      stopLoss: stop,
      takeProfit: tp1,
      takeProfit1: tp1,
      takeProfit2: entry * 1.03,
      takeProfit3: entry * 1.04,
      riskReward: '1:2.0',
    },
  };
}

function summarize(result) {
  if (!result) return null;
  const plan = result.executionPlan?.levels || result.executionPlan || {};
  const strategy = result.tradeStrategy || {};
  return {
    rawSignal: result.rawSignal ?? null,
    score: Number(result.confidenceScore ?? result.score100 ?? 0),
    stage: result.signalStage ?? null,
    isExecutable: result.isExecutable === true,
    blockers: result.executionBlockers || [],
    warnings: result.executionWarnings || [],
    entry: Number(result.entryPrice || strategy.plannedEntry || strategy.entry || plan.entry || 0) || null,
    stop: Number(result.stopLoss || strategy.stopLoss || plan.stopLoss || 0) || null,
    targets: [
      result.takeProfit1 || strategy.takeProfit1 || strategy.takeProfit || plan.takeProfit1,
      result.takeProfit2 || strategy.takeProfit2 || plan.takeProfit2,
      result.takeProfit3 || strategy.takeProfit3 || plan.takeProfit3,
    ].map(value => Number(value) || null),
    riskReward: Number(result.riskRewardRatio || result.riskReward || strategy.riskRewardRatio || 0) || null,
    executionTF: result.executionTF || null,
    requestedTimeframe: result.requestedTimeframe || null,
    analyzedUntil: result.antiRepaintLedger?.maxCandleUsed ?? result.antiRepaintLedger?.asOfTime ?? null,
    closedCandles: result.marketSnapshot?.closedCandles || null,
    noTradeReason: result.noTradeReason || null,
  };
}

function classifyDivergence({ manual, autoscan, autoSignal, prefilter, policyProbe }) {
  const classes = [];
  if (!autoscan && prefilter?.pass === false) classes.push('EXPECTED_PRODUCT_DIFFERENCE');
  if (manual?.rawSignal !== autoscan?.rawSignal && autoscan) classes.push('UNEXPLAINED_DIVERGENCE');
  if (manual?.score !== autoscan?.score && autoscan) classes.push('SCORE_DRIFT');
  if (manual?.stage !== autoscan?.stage && autoscan) classes.push('STAGE_DRIFT');
  if (autoscan && autoSignal && autoscan.rawSignal !== autoSignal.direction) classes.push('DIRECTION_OVERRIDE');
  if (autoscan && autoSignal && (autoscan.entry !== autoSignal.entry || autoscan.stop !== autoSignal.stopLoss)) classes.push('PLAN_DRIFT');
  if (policyProbe) classes.push('EXPECTED_PRODUCT_DIFFERENCE');
  return [...new Set(classes.length ? classes : ['EXPECTED_PRODUCT_DIFFERENCE'])];
}

async function runMarketScenario(scenario, marketType) {
  const snapshot = makeSnapshot(scenario.config);
  const asset = {
    symbol: 'BTC/USDT',
    base: 'BTC',
    marketType,
    source: 'binance',
    price: snapshot.ticker.lastPrice,
    volume24h: scenario.id === 'low_liquidity' ? 10_000 : snapshot.ticker.quoteVolume,
    change24h: snapshot.ticker.priceChangePercent,
    spreadPct: 0.05,
  };

  const manualRaw = await analyzeAsset('BTC/USDT', snapshot, 'binance', marketType, '1h', analysisOptions('manual'));
  const tickerGate = tickerPrefilter(asset, { marketType, mode: 'safe' });
  const structureGate = tickerGate.pass
    ? structurePrefilter(asset, snapshot.klines1h, { marketType, mode: 'safe', timeframe: '1h' })
    : { pass: false, reason: 'NOT_REACHED_AFTER_TICKER_PREFILTER' };

  let autoscanRaw = null;
  if (tickerGate.pass && structureGate.pass) {
    autoscanRaw = await analyzeAsset('BTC/USDT', snapshot, 'binance', marketType, 'multi', analysisOptions('scanner_deep'));
  }

  const manualResult = withPolicyProbe(manualRaw, scenario.policyProbe);
  const autoscanResult = withPolicyProbe(autoscanRaw, scenario.policyProbe);
  const autoSignal = autoscanResult
    ? buildAutoSignalFeedItem(autoscanResult, { market: marketType, generatedAt: new Date(AS_OF).toISOString() })
    : null;
  const manual = summarize(manualResult);
  const autoscan = summarize(autoscanResult);
  const autoSummary = autoSignal ? {
    direction: autoSignal.direction,
    score: autoSignal.score,
    stage: autoSignal.stage,
    readyToTrade: autoSignal.readyToTrade,
    blockers: autoSignal.blockers || [],
    warnings: autoSignal.warnings || [],
    entry: autoSignal.entry,
    stopLoss: autoSignal.stopLoss,
    targets: [autoSignal.takeProfit1, autoSignal.takeProfit2, autoSignal.takeProfit3],
    riskReward: autoSignal.riskReward,
  } : null;

  return {
    scenario: scenario.id,
    label: scenario.label,
    marketType,
    deterministicAsOf: new Date(AS_OF).toISOString(),
    metadata: scenario.metadata || null,
    controlledPolicyProbe: scenario.policyProbe || null,
    prefilter: {
      ticker: tickerGate,
      structure: structureGate,
      publishable: autoscanResult ? shouldPublishScannerSetup(autoscanResult) : false,
    },
    manual,
    autoscan,
    autoSignal: autoSummary,
    inputIntegrity: {
      allCandlesDeclaredClosed: true,
      lastRaw1hTimestamp: snapshot.klines1h.at(-1).time,
      manualAnalyzedUntil: manual?.analyzedUntil ?? null,
      autoscanAnalyzedUntil: autoscan?.analyzedUntil ?? null,
      liveNewsUsed: false,
      liveOrderBookUsed: false,
      generativeAiUsed: false,
      derivativesSource: snapshot.derivatives.source,
    },
    divergenceClasses: classifyDivergence({ manual, autoscan, autoSignal: autoSummary, prefilter: structureGate, policyProbe: scenario.policyProbe }),
  };
}

export async function runCharacterization() {
  const tasks = [];
  for (const scenario of scenarios) {
    for (const marketType of scenario.markets || ['spot']) {
      tasks.push(runMarketScenario(scenario, marketType));
    }
  }
  const results = await Promise.all(tasks);
  return {
    auditVersion: 'motor-consistency-characterization-v1',
    baseCommit: 'daffaa2600c24cc3530e4c972e5a031c80470a64',
    generatedFromDeterministicSnapshot: true,
    generatedAt: new Date().toISOString(),
    deterministicAsOf: new Date(AS_OF).toISOString(),
    scenarioDefinitions: scenarios.length,
    observations: results.length,
    adxThresholdSearch: adxThreshold,
    results,
  };
}

function toMarkdown(report) {
  const lines = [
    '# Comparacao de snapshots fechados',
    '',
    `- Motor base: \`${report.baseCommit}\``,
    `- Instante fechado: \`${report.deterministicAsOf}\``,
    `- Cenarios: ${report.scenarioDefinitions}`,
    `- Observacoes: ${report.observations}`,
    `- ADX mais proximo do threshold 20: ${round(report.adxThresholdSearch.adx, 4)} (slope ${report.adxThresholdSearch.slope})`,
    '',
    '> Os cenarios de score sao probes controlados da politica posterior ao motor. Eles nao afirmam que os candles produziriam naturalmente aquele score.',
    '',
    '| Cenario | Mercado | Manual | Autoscan | Auto Signal | Score M/A/S | Stage M/A/S | Divergencia |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const row of report.results) {
    lines.push(`| ${row.label} | ${row.marketType} | ${row.manual?.rawSignal || 'null'} | ${row.autoscan?.rawSignal || 'PRE_FILTERED'} | ${row.autoSignal?.direction || 'NAO_PUBLICADO'} | ${row.manual?.score ?? '-'} / ${row.autoscan?.score ?? '-'} / ${row.autoSignal?.score ?? '-'} | ${row.manual?.stage || '-'} / ${row.autoscan?.stage || '-'} / ${row.autoSignal?.stage || '-'} | ${row.divergenceClasses.join(', ')} |`);
  }
  lines.push('', '## Observacoes objetivas', '');
  lines.push('- Manual chama o motor em `1h`; Autoscan normal chama em `multi`, cuja execucao interna e `1h`, mas o trigger e `15m` quando ha dados suficientes.');
  lines.push('- O prefilter do Autoscan remove o ultimo candle e o motor central remove novamente o ultimo candle. Manual passa apenas pela remocao central.');
  lines.push('- Todos os arrays deste teste continham somente candles declarados fechados; portanto a remocao incondicional do ultimo candle introduziu atraso de um candle em todos os caminhos, e de dois no prefilter do Autoscan.');
  lines.push('- Sinais Automaticos nao analisam candles: transformam o resultado do Autoscan e recusam WATCHING, blockers, score abaixo de 70 e geometria invalida.');
  lines.push('- O teste nao usou noticia, order book, CVD, derivativos reais ou IA generativa.');
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await runCharacterization();
  const deterministic = { ...report, generatedAt: null };
  await fs.writeFile(path.join(HERE, 'snapshot_comparison.json'), `${JSON.stringify(deterministic, null, 2)}\n`, 'utf8');
  await fs.writeFile(path.join(HERE, 'snapshot_comparison.md'), toMarkdown(report), 'utf8');
  process.stdout.write(`${JSON.stringify({ scenarios: report.scenarioDefinitions, observations: report.observations, output: HERE })}\n`);
}
