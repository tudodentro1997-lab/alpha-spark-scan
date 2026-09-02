import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { geminiService } from '../src/services/analysis/geminiService.js';

const outputDir = path.resolve('audit_results', 'signals_audit_2026-06-12', 'vision_fixtures');

function buildCloses(kind) {
  const closes = [];
  for (let i = 0; i < 48; i++) {
    if (kind === 'uptrend') closes.push(100 + (i * 0.8) + Math.sin(i * 0.7) * 0.6);
    if (kind === 'downtrend') closes.push(140 - (i * 0.8) + Math.sin(i * 0.7) * 0.6);
    if (kind === 'range') closes.push(110 + Math.sin(i * 0.8) * 3);
    if (kind === 'false_breakout') {
      if (i < 40) closes.push(110 + Math.sin(i * 0.8) * 3);
      else closes.push([112, 114, 118, 116, 112, 109, 110, 111][i - 40]);
    }
    if (kind === 'breakout_pullback') {
      if (i < 34) closes.push(108 + Math.sin(i * 0.8) * 2);
      else closes.push([110, 112, 115, 118, 121, 123, 122, 120, 119, 120, 122, 124, 126, 128][i - 34]);
    }
  }
  return closes;
}

function buildCandles(closes) {
  return closes.map((close, index) => {
    const open = index === 0 ? close - 0.3 : closes[index - 1];
    const high = Math.max(open, close) + 0.8 + ((index % 3) * 0.15);
    const low = Math.min(open, close) - 0.8 - ((index % 2) * 0.15);
    const volume = 30 + Math.abs(close - open) * 25 + ((index % 5) * 4);
    return { open, high, low, close, volume };
  });
}

function renderCandles(candles) {
  const min = Math.min(...candles.map((c) => c.low));
  const max = Math.max(...candles.map((c) => c.high));
  const maxVolume = Math.max(...candles.map((c) => c.volume));
  const priceY = (value) => 70 + ((max - value) / (max - min)) * 410;
  const xStep = 860 / candles.length;

  const candleMarkup = candles.map((candle, index) => {
    const x = 45 + index * xStep;
    const color = candle.close >= candle.open ? '#20d99a' : '#ff5c72';
    const bodyY = Math.min(priceY(candle.open), priceY(candle.close));
    const bodyHeight = Math.max(2, Math.abs(priceY(candle.open) - priceY(candle.close)));
    const volumeHeight = (candle.volume / maxVolume) * 100;
    return `
      <line x1="${x + xStep * 0.38}" x2="${x + xStep * 0.38}" y1="${priceY(candle.high)}" y2="${priceY(candle.low)}" stroke="${color}" stroke-width="2"/>
      <rect x="${x}" y="${bodyY}" width="${xStep * 0.75}" height="${bodyHeight}" fill="${color}"/>
      <rect x="${x}" y="${610 - volumeHeight}" width="${xStep * 0.75}" height="${volumeHeight}" fill="${color}" opacity="0.55"/>`;
  }).join('');

  const priceLabels = [min, (min + max) / 2, max].map((price, index) => `
    <text x="935" y="${[480, 275, 75][index]}" fill="#9eb1d6" font-size="14">${price.toFixed(2)}</text>
  `).join('');

  return `${candleMarkup}${priceLabels}`;
}

function chartHtml(title, candles) {
  return `<!doctype html>
<html>
<body style="margin:0;background:#070b16;color:#dce7ff;font-family:Arial,sans-serif">
<svg id="chart" width="1000" height="650" viewBox="0 0 1000 650" xmlns="http://www.w3.org/2000/svg">
  <rect width="1000" height="650" fill="#070b16"/>
  <text x="38" y="38" fill="#ffffff" font-size="20" font-weight="700">BTC/USDT - 1h - ${title}</text>
  <g stroke="#182138" stroke-width="1">
    ${[100, 180, 260, 340, 420, 500].map((y) => `<line x1="35" y1="${y}" x2="925" y2="${y}"/>`).join('')}
  </g>
  ${renderCandles(candles)}
</svg>
</body>
</html>`;
}

const scenarios = [
  { id: '01_uptrend', context: 'Tendencia de alta limpa', kind: 'uptrend' },
  { id: '02_downtrend', context: 'Tendencia de baixa limpa', kind: 'downtrend' },
  { id: '03_range', context: 'Mercado lateral', kind: 'range' },
  { id: '04_false_breakout', context: 'Falso rompimento', kind: 'false_breakout' },
  { id: '05_breakout_pullback', context: 'Pullback apos rompimento', kind: 'breakout_pullback' }
];

await fs.mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 650 }, deviceScaleFactor: 1 });
const results = [];

for (const scenario of scenarios) {
  const candles = buildCandles(buildCloses(scenario.kind));
  await page.setContent(chartHtml(scenario.context, candles));
  const imagePath = path.join(outputDir, `${scenario.id}.png`);
  const image = await page.locator('#chart').screenshot({ path: imagePath });
  const response = await geminiService.analyzeChartScreenshot({
    image: `data:image/png;base64,${image.toString('base64')}`,
    symbol: 'BTC/USDT',
    timeframe: '1h'
  });

  results.push({
    image: path.relative(process.cwd(), imagePath),
    expectedContext: scenario.context,
    available: response.available,
    decision: response.decision,
    bias: response.bias,
    regime: response.regime,
    setup: response.setup,
    confidence: response.confidence,
    summary: response.summary,
    warnings: response.warnings
  });
}

await browser.close();
await fs.writeFile(
  path.join(outputDir, 'results.json'),
  `${JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2)}\n`,
  'utf8'
);

console.log(JSON.stringify(results, null, 2));
