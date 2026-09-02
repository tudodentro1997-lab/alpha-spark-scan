import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeChartScreenshotAnalysis } from '../services/analysis/geminiService.js';

const unsafeModelOutput = {
  decision: 'COMPRAR',
  bias: 'ALTA',
  confidence: 92,
  entryStyle: 'entrada forte',
  entryZone: '100.00',
  stopLoss: '95.00',
  takeProfits: ['110.00', '120.00'],
  riskReward: '2:1',
  supportResistance: ['Suporte 95.00'],
  regime: 'Alta confirmada pelo RSI',
  setup: 'Compra com MACD positivo',
  summary: 'Volume, RSI e EMA confirmam compra forte',
  observations: ['RSI em 72', 'MACD positivo', 'Volume forte', 'Acima da EMA 21'],
  warnings: ['Volume confirma a entrada']
};

const readableVisibility = {
  chartReadable: true,
  candlesVisible: true,
  priceScaleVisible: true,
  symbolVisible: true,
  timeframeVisible: true,
  volumeVisible: false,
  rsiVisible: false,
  macdVisible: false,
  otherIndicatorsVisible: false
};

test('screenshot analysis removes invented levels and indicators when visibility is unconfirmed', () => {
  const result = normalizeChartScreenshotAnalysis(unsafeModelOutput, {
    symbol: 'BTC/USDT',
    timeframe: '1h'
  });
  assert.equal(result.decision, 'AGUARDAR');
  assert.equal(result.bias, 'NEUTRO');
  assert.ok(result.confidence <= 35);
  assert.equal(result.entryZone, null);
  assert.equal(result.stopLoss, null);
  assert.deepEqual(result.takeProfits, []);
  assert.equal(result.riskReward, null);
  assert.deepEqual(result.supportResistance, []);
  assert.equal(result.regime, 'Contexto indefinido');
  assert.equal(result.setup, 'Sem setup confirmavel pela imagem');
  assert.ok(!/RSI|MACD|Volume|EMA/i.test(result.summary));
  assert.deepEqual(result.observations, []);
  assert.equal(result.symbol, 'BTC/USDT');
  assert.equal(result.timeframe, '1h');
  assert.ok(result.warnings.some((item) => item.includes('confirmar esse dado pela imagem.')));
});

test('screenshot analysis preserves trade levels only when chart, candles and price scale are visible', () => {
  const result = normalizeChartScreenshotAnalysis({
    ...unsafeModelOutput,
    visibility: readableVisibility
  }, {
    symbol: 'BTC/USDT',
    timeframe: '1h'
  });
  assert.equal(result.decision, 'COMPRAR');
  assert.equal(result.entryZone, '100.00');
  assert.equal(result.stopLoss, '95.00');
  assert.deepEqual(result.takeProfits, ['110.00', '120.00']);
  assert.deepEqual(result.observations, []);
});

test('screenshot analysis ignores model-invented symbol and timeframe when they are not visible', () => {
  const result = normalizeChartScreenshotAnalysis({
    decision: 'AGUARDAR',
    bias: 'NEUTRO',
    symbol: 'ETH/USDT',
    timeframe: '5m',
    visibility: { ...readableVisibility, symbolVisible: false, timeframeVisible: false }
  }, {
    symbol: 'BTC/USDT',
    timeframe: '1h'
  });
  assert.equal(result.symbol, 'BTC/USDT');
  assert.equal(result.timeframe, '1h');
});

test('screenshot analysis downgrades conflicting visual direction', () => {
  const result = normalizeChartScreenshotAnalysis({
    decision: 'COMPRAR',
    bias: 'BAIXA',
    confidence: 95,
    entryZone: '100',
    stopLoss: '95',
    takeProfits: ['110'],
    visibility: readableVisibility
  });
  assert.equal(result.decision, 'AGUARDAR');
  assert.equal(result.bias, 'NEUTRO');
  assert.ok(result.confidence <= 35);
  assert.equal(result.entryZone, null);
  assert.equal(result.stopLoss, null);
  assert.deepEqual(result.takeProfits, []);
  assert.ok(result.warnings.some((item) => item.includes('Contrato visual invalido ou direcao conflitante')));
});

test('screenshot analysis requires directional bias for an actionable decision', () => {
  const result = normalizeChartScreenshotAnalysis({
    decision: 'COMPRAR',
    bias: 'NEUTRO',
    confidence: 90,
    entryZone: '100',
    stopLoss: '95',
    takeProfits: ['110'],
    visibility: readableVisibility
  });
  assert.equal(result.decision, 'AGUARDAR');
  assert.equal(result.bias, 'NEUTRO');
  assert.equal(result.entryZone, null);
  assert.equal(result.stopLoss, null);
  assert.deepEqual(result.takeProfits, []);
});

test('screenshot analysis rejects unsupported decision values and timeframes', () => {
  const result = normalizeChartScreenshotAnalysis({
    decision: 'ENTRAR_AGORA',
    bias: 'ALTA',
    confidence: 99,
    timeframe: '7m',
    entryZone: '100',
    visibility: readableVisibility
  }, {
    timeframe: '1h'
  });
  assert.equal(result.decision, 'AGUARDAR');
  assert.equal(result.timeframe, '1h');
  assert.equal(result.entryZone, null);
});

test('screenshot analysis prioritizes system safety warnings over model warnings', () => {
  const result = normalizeChartScreenshotAnalysis({
    warnings: Array.from({ length: 8 }, (_, index) => `Aviso do modelo ${index + 1}`)
  });
  assert.ok(result.warnings[0].includes('confirmar esse dado pela imagem.'));
  assert.ok(result.needsConfirmation[0].includes('Confirmar no grafico/API'));
});
