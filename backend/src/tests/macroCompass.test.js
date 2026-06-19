import test from 'node:test';
import assert from 'node:assert/strict';
import { macroCompassTestables } from '../services/analysis/macroCompass.js';

const { buildTimeframeReading, dropOpenCandle } = macroCompassTestables;

function scenario(overrides = {}) {
  return {
    met: false,
    condition: 'Aguardar fechamento confirmado',
    trigger: 105,
    target: 112,
    invalidation: 96,
    ...overrides,
  };
}

function analysis(overrides = {}) {
  return {
    direction: 'ALTA',
    strength: 68,
    lastClose: 100,
    ema: { ema21: 98, ema50: 94, ema200: 80 },
    rsi: 58,
    macd: { value: 2, signal: 1, histogram: 1 },
    volume: 'NORMAL',
    volumeRatio: 1.1,
    structure: 'HH/HL',
    structureDetails: 'Topos e fundos ascendentes confirmados por pivots',
    support: 95,
    resistance: 105,
    atr: 4,
    ...overrides,
  };
}

test('BTC Compass removes the still-open 4H candle', () => {
  const now = Date.UTC(2026, 5, 18, 18, 30);
  const candles = [
    { time: Date.UTC(2026, 5, 18, 12), close: 100 },
    { time: Date.UTC(2026, 5, 18, 16), close: 101 },
  ];

  const closed = dropOpenCandle(candles, '4h', now);

  assert.equal(closed.length, 1);
  assert.equal(closed[0].time, Date.UTC(2026, 5, 18, 12));
});

test('bullish reading asks for a defended zone or confirmed close', () => {
  const reading = buildTimeframeReading({
    config: { label: '4H' },
    analysis: analysis(),
    bullishScenario: scenario(),
    bearishScenario: scenario({ target: 90, invalidation: 106 }),
  });

  assert.equal(reading.bias, 'LONG');
  assert.equal(reading.status, 'EM_OBSERVACAO');
  assert.match(reading.action, /Esperar defesa da zona/);
  assert.match(reading.narrative, /RSI esta em 58\.0/);
  assert.ok(reading.interestZone.low < reading.interestZone.high);
});

test('active scenario says the trigger is confirmed and avoids chasing price', () => {
  const reading = buildTimeframeReading({
    config: { label: '4H' },
    analysis: analysis(),
    bullishScenario: scenario({ met: true }),
    bearishScenario: scenario({ target: 90, invalidation: 106 }),
  });

  assert.equal(reading.status, 'CENARIO_ATIVO');
  assert.match(reading.action, /gatilho de alta fechou confirmado/);
  assert.doesNotMatch(reading.action, /nao esta confirmado/);
});

test('bearish reading warns against selling directly on support', () => {
  const reading = buildTimeframeReading({
    config: { label: 'semanal' },
    analysis: analysis({
      direction: 'BAIXA',
      lastClose: 90,
      ema: { ema21: 94, ema50: 98, ema200: 110 },
      rsi: 39,
      macd: { value: -2, signal: -1, histogram: -1 },
      structure: 'LH/LL',
      structureDetails: 'Topos e fundos descendentes confirmados por pivots',
      support: 86,
      resistance: 96,
    }),
    bullishScenario: scenario(),
    bearishScenario: scenario({ trigger: 86, target: 78, invalidation: 96 }),
  });

  assert.equal(reading.bias, 'SHORT');
  assert.match(reading.narrative, /vender diretamente sobre suporte aumenta o risco de repique/);
  assert.match(reading.action, /fechamento abaixo/);
});

test('bearish momentum against HH/HL is labeled as a correction', () => {
  const reading = buildTimeframeReading({
    config: { label: 'diario' },
    analysis: analysis({
      direction: 'BAIXA',
      rsi: 42,
      macd: { value: -1, signal: -0.5, histogram: -0.5 },
    }),
    bullishScenario: scenario(),
    bearishScenario: scenario({ trigger: 95, target: 88, invalidation: 105 }),
  });

  assert.match(reading.title, /movimento corretivo/);
  assert.match(reading.risk, /Movimento contra a estrutura HH\/HL/);
});

test('range reading does not publish a directional target', () => {
  const reading = buildTimeframeReading({
    config: { label: 'diario' },
    analysis: analysis({
      direction: 'LATERAL',
      structure: 'RANGE',
      structureDetails: 'Sem sequencia limpa de pivots no macro',
    }),
    bullishScenario: scenario(),
    bearishScenario: scenario({ target: 90, invalidation: 106 }),
  });

  assert.equal(reading.bias, 'NEUTRO');
  assert.equal(reading.target, null);
  assert.equal(reading.invalidation, null);
  assert.match(reading.action, /Esperar fechamento fora do range/);
});
