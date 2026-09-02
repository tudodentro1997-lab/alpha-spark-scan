import test from 'node:test';
import assert from 'node:assert';
import { renderPatternChart } from '../services/analysis/patternChartRenderer.js';
import { generateVisualReplaySvg } from '../services/analysis/visualReplayGenerator.js';

function buildCandles(count = 60) {
  return Array.from({ length: count }, (_, index) => {
    const open = 100 + index * 0.16;
    const close = open + (index % 4 === 0 ? -0.22 : 0.28);
    return {
      open,
      high: Math.max(open, close) + 0.35,
      low: Math.min(open, close) - 0.35,
      close,
      volume: 1000 + index * 15,
      time: index * 60000
    };
  });
}

test('renderPatternChart distinguishes a forming pattern from an executable setup', () => {
  const svg = renderPatternChart(buildCandles(), {
    name: 'Double Bottom',
    direction: 'LONG',
    confidence: 7.4,
    confirmed: false,
    tradable: false,
    lifecycle: { requiresBreak: true, breakLevel: 109.8 },
    details: {
      annotations: [{ type: 'hline', price: 109.8, label: 'NECKLINE' }]
    }
  }, 'BTC', '15M');

  assert.match(svg, /viewBox="0 0 980 520"/);
  assert.match(svg, /Fundo Duplo/);
  assert.match(svg, /EM FORMACAO/);
  assert.match(svg, /NIVEL DE CONFIRMACAO/);
});

test('generateVisualReplaySvg lists the plan levels in a readable side panel', () => {
  const svg = generateVisualReplaySvg({
    symbol: 'BTC',
    timeframe: '15M',
    signal: 'LONG',
    entry: 106,
    stopLoss: 104,
    takeProfit1: 108,
    takeProfit2: 110,
    takeProfit3: 112,
    score: 78,
    scenario: 'Pullback confirmado com retomada compradora.',
    klines: buildCandles()
  });

  assert.match(svg, /PLANO VISUAL DA OPERACAO/);
  assert.match(svg, /ROTEIRO DO TRADE/);
  assert.match(svg, /ENTRADA PLANEJADA/);
  assert.match(svg, /STOP LOSS/);
  assert.match(svg, /ALVO 3/);
  assert.match(svg, /RISCO \/ RETORNO DO ALVO 1/);
  assert.doesNotMatch(svg, /url\(#shadow\)/);
});

test('visual renderers preserve significant digits for low-price assets', () => {
  const scale = 0.0000004;
  const candles = buildCandles().map((candle) => ({
    ...candle,
    open: candle.open * scale,
    high: candle.high * scale,
    low: candle.low * scale,
    close: candle.close * scale,
  }));
  const entry = 0.00004196;

  const replay = generateVisualReplaySvg({
    symbol: 'BONK',
    timeframe: '15M',
    signal: 'LONG',
    entry,
    stopLoss: 0.00004082,
    takeProfit1: 0.00004310,
    takeProfit2: 0.00004424,
    takeProfit3: 0.00004538,
    score: 78,
    scenario: 'Teste de precisao para ativo de baixo preco.',
    klines: candles,
  });

  assert.match(replay, /0\.00004196/);
  assert.match(replay, /0\.00004082/);
  assert.match(replay, /0\.00004310/);
});
