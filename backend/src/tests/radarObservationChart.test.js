import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRadarObservationChartForAnalysis,
  generateRadarObservationSvg,
  isRadarObservationChartArtifact,
  normalizeRadarDetailList,
  registerRadarObservationCandles
} from '../services/analysis/radarObservationChart.js';

test('Radar chart details accept arrays, text and objects without breaking the Radar handoff', () => {
  assert.deepEqual(normalizeRadarDetailList(null), []);
  assert.deepEqual(normalizeRadarDetailList('waiting'), ['waiting']);
  assert.deepEqual(normalizeRadarDetailList({ reason: 'waiting' }), [{ reason: 'waiting' }]);
  assert.deepEqual(normalizeRadarDetailList(['first', 'second']), ['first', 'second']);
});

function candles(count = 24) {
  return Array.from({ length: count }, (_, index) => {
    const open = 100 + index * 0.25;
    const close = open + (index % 2 ? -0.15 : 0.35);
    return { open, close, high: Math.max(open, close) + 0.4, low: Math.min(open, close) - 0.4 };
  });
}

test('Radar observation chart uses validated candles and only a labelled directional illustration', () => {
  const svg = generateRadarObservationSvg({
    symbol: '<BTC & ETH>', timeframe: '15m', direction: 'LONG', marketType: 'futures', observedAt: '2026-11-27T13:00:00.000Z',
    setupType: 'TREND_CONTINUATION', nextAction: 'Aguardar candle fechado',
    qualityScore: 72, change24h: 2.5, volume24h: 1000000,
    timeframeConsensus: { m5: 'Comprar', m15: 'Comprar', h1: 'Aguardar' },
    reasons: ['higher lows'], blockers: ['volume confirmation'], klines: candles()
  });

  assert.match(svg, /&lt;BTC &amp; ETH&gt;/);
  assert.match(svg, /VIÉS OBSERVADO: LONG/);
  assert.match(svg, /27\/11\/2026.*BRT/);
  assert.match(svg, /seta direcional ilustrativa, sem alvo ou gatilho/);
  assert.match(svg, /text-anchor="end" font-family="monospace" font-size="10"/);
  assert.match(svg, /Continua/);
  assert.match(svg, /Aguardar candle fechado/);
  assert.match(svg, /CONFLUÊNCIA ENTRE PERÍODOS/);
  assert.match(svg, /VOLUME 24H/);
  assert.doesNotMatch(svg, /<script|ENTRADA PLANEJADA|STOP LOSS|TAKE PROFIT|ALVO 1/);
});

test('Radar chart turns imperative execution text into a separate-plan wait instruction', () => {
  const svg = generateRadarObservationSvg({
    direction: 'SHORT', nextAction: 'Executar agora', klines: candles()
  });
  assert.match(svg, /Aguardar aviso separado de entrada/);
  assert.match(svg, /liberada pelo plano oficial/);
  assert.doesNotMatch(svg, />Executar agora</);

  const english = generateRadarObservationSvg({ direction: 'LONG', nextAction: 'Enter now', klines: candles() });
  assert.match(english, /Aguardar aviso separado de entrada/);
  assert.doesNotMatch(english, />Enter now</);
});

test('Radar chart bounds a long unbroken observation string to the side panel width', () => {
  const svg = generateRadarObservationSvg({
    direction: 'LONG', nextAction: 'X'.repeat(1000), klines: candles()
  });
  assert.ok(svg.includes(`${'X'.repeat(34)}...`));
  assert.ok(svg.length < 14000);
});

test('Radar observation chart fails closed for missing, malformed, or directionless candles', () => {
  assert.equal(generateRadarObservationSvg({ direction: 'LONG', klines: candles(9) }), null);
  assert.equal(generateRadarObservationSvg({ direction: 'NO_TRADE', klines: candles() }), null);
  const malformed = candles();
  malformed[12] = { open: 10, high: 8, low: 9, close: 11 };
  assert.equal(generateRadarObservationSvg({ direction: 'SHORT', klines: malformed }), null);
  const extreme = candles();
  extreme[0] = { open: 1.7e308, high: 1.79e308, low: 1.6e308, close: 1.75e308 };
  assert.equal(generateRadarObservationSvg({ direction: 'LONG', klines: extreme }), null);
});

test('analysis candle snapshot stays private and is not serialized with analysis results', () => {
  const analysis = {};
  registerRadarObservationCandles(analysis, candles());
  const chart = createRadarObservationChartForAnalysis(analysis, { direction: 'SHORT', symbol: 'SOL/USDT' });
  assert.match(chart.content, /VIÉS OBSERVADO: SHORT/);
  assert.equal(chart.mimeType, 'image/svg+xml');
  assert.equal(isRadarObservationChartArtifact(chart), true);
  assert.equal(JSON.stringify(analysis), '{}');
  assert.equal(isRadarObservationChartArtifact({ content: '<svg></svg>' }), false);
  assert.equal(createRadarObservationChartForAnalysis({}, { direction: 'SHORT' }), null);
});

test('analysis candle snapshot is not attached after its validity window ends', () => {
  const analysis = { validUntil: Date.now() - 1000 };
  registerRadarObservationCandles(analysis, candles());
  assert.equal(createRadarObservationChartForAnalysis(analysis, { direction: 'LONG' }), null);
});

test('Radar chart parses ISO timestamps and safely labels out-of-range timestamps unavailable', () => {
  const svg = generateRadarObservationSvg({ direction: 'LONG', observedAt: 1e100, klines: candles() });
  assert.match(svg, /horário da análise indisponível/);
});
