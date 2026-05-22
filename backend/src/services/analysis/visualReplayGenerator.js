/**
 * Visual Replay Generator
 * Motor de renderização gráfica premium de setups de trading em SVG de alta fidelidade.
 * Desenha os candles recentes, caixas de Order Blocks, zonas operacionais e linhas de Entrada/SL/TPs.
 * Zero dependências externas (compatível com qualquer ambiente Node.js).
 */

const WIDTH = 800;
const HEIGHT = 400;
const PADDING = { top: 40, right: 100, bottom: 40, left: 20 };
const CHART_W = WIDTH - PADDING.left - PADDING.right;
const CHART_H = HEIGHT - PADDING.top - PADDING.bottom;

function escapeSvg(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateVisualReplaySvg({
  symbol,
  timeframe = '1H',
  signal,
  entry,
  stopLoss,
  takeProfit1,
  takeProfit2,
  takeProfit3,
  score,
  scenario = '',
  klines = [],
  orderBlocks = []
}) {
  if (!Array.isArray(klines) || klines.length < 10) {
    return null;
  }

  // Pegar os últimos 45 candles para dar zoom ideal no setup
  const candles = klines.slice(-45);
  const n = candles.length;

  const entryVal = Number(entry);
  const slVal = Number(stopLoss);
  const tp1 = Number(takeProfit1);
  const tp2 = Number(takeProfit2);
  const tp3 = Number(takeProfit3);

  // Agrupar todos os níveis importantes de preços para calcular limites do gráfico
  const priceLevels = [entryVal, slVal].filter(v => Number.isFinite(v) && v > 0);
  if (tp1 > 0) priceLevels.push(tp1);
  if (tp2 > 0) priceLevels.push(tp2);
  if (tp3 > 0) priceLevels.push(tp3);

  // Incluir também os midpoints dos Order Blocks que intersectam o tempo visualizado
  for (const ob of orderBlocks || []) {
    if (ob && Number.isFinite(ob.top)) priceLevels.push(ob.top);
    if (ob && Number.isFinite(ob.bottom)) priceLevels.push(ob.bottom);
  }

  const highs = [...candles.map(c => c.high), ...priceLevels];
  const lows = [...candles.map(c => c.low), ...priceLevels];

  const priceMax = Math.max(...highs) * 1.002;
  const priceMin = Math.min(...lows) * 0.998;
  const priceRange = priceMax - priceMin || 1;

  // Mapeamento de coordenadas
  const x = (i) => PADDING.left + (i / (n - 1)) * CHART_W;
  const y = (price) => PADDING.top + (1 - (price - priceMin) / priceRange) * CHART_H;
  const candleWidth = Math.max(3, Math.floor((CHART_W / n) * 0.65));

  const dir = String(signal || 'LONG').toUpperCase().trim();
  const dirColor = dir === 'LONG' ? '#00ff88' : dir === 'SHORT' ? '#ff3366' : '#94a3b8';

  // ── INICIALIZAR SVG DESIGN PREMIUM DARK ──
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" style="background:#090d14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;border-radius:16px;border:1px solid #162030">
    <defs>
      <!-- Efeito Glassmorphism & Shadow -->
      <filter id="glass-glow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity="0.5"/>
      </filter>
      <linearGradient id="bull-glow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#00ff88" stop-opacity="0.15"/>
        <stop offset="100%" stop-color="#00ff88" stop-opacity="0.0"/>
      </linearGradient>
      <linearGradient id="bear-glow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ff3366" stop-opacity="0.15"/>
        <stop offset="100%" stop-color="#ff3366" stop-opacity="0.0"/>
      </linearGradient>
      <linearGradient id="card-grad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#141c2c" stop-opacity="0.8"/>
        <stop offset="100%" stop-color="#0b101b" stop-opacity="0.95"/>
      </linearGradient>
    </defs>`;

  // ── GRID LINES SUTIS ──
  const gridLevels = 5;
  for (let i = 0; i <= gridLevels; i++) {
    const price = priceMin + (priceRange * i) / gridLevels;
    const yPos = y(price);
    svg += `<line x1="${PADDING.left}" y1="${yPos}" x2="${WIDTH - PADDING.right}" y2="${yPos}" stroke="#161f30" stroke-width="0.75" stroke-dasharray="3,6"/>`;
    
    // Label de preço na direita
    const label = price < 1 ? price.toFixed(5) : price < 100 ? price.toFixed(2) : price.toFixed(1);
    svg += `<text x="${WIDTH - PADDING.right + 8}" y="${yPos + 3}" fill="#6b7c96" font-size="9" font-family="monospace" font-weight="bold">${label}</text>`;
  }

  // ── ORDER BLOCKS DETECTADOS ──
  for (const ob of orderBlocks || []) {
    if (ob && ob.top && ob.bottom) {
      const topY = y(ob.top);
      const botY = y(ob.bottom);
      const obH = Math.max(2, botY - topY);
      const obColor = ob.type === 'bullish' ? '#00ff88' : '#ff3366';
      const obFill = ob.type === 'bullish' ? 'url(#bull-glow)' : 'url(#bear-glow)';
      
      svg += `<rect x="${PADDING.left}" y="${topY}" width="${CHART_W}" height="${obH}" fill="${obFill}" stroke="${obColor}" stroke-width="1.2" stroke-dasharray="2,4" opacity="0.4"/>`;
      svg += `<text x="${PADDING.left + 8}" y="${topY + 12}" fill="${obColor}" font-size="8" font-weight="bold" opacity="0.6">${ob.type === 'bullish' ? '+OB (Bullish Block)' : '-OB (Bearish Block)'}</text>`;
    }
  }

  // ── CANDLESTICKS NEON ──
  for (let i = 0; i < n; i++) {
    const c = candles[i];
    const cx = x(i);
    const isBullish = c.close >= c.open;
    const bodyTop = y(Math.max(c.open, c.close));
    const bodyBot = y(Math.min(c.open, c.close));
    const bodyH = Math.max(1, bodyBot - bodyTop);
    
    // Cores sutilmente brilhantes
    const color = isBullish ? '#00ff88' : '#ff3366';
    const fill = isBullish ? '#00e676' : '#ff1744';

    // Wick (sombra sutil)
    svg += `<line x1="${cx}" y1="${y(c.high)}" x2="${cx}" y2="${y(c.low)}" stroke="${color}" stroke-width="1.2" opacity="0.8"/>`;
    // Body com pontas arredondadas e glow sutil
    svg += `<rect x="${cx - candleWidth / 2}" y="${bodyTop}" width="${candleWidth}" height="${bodyH}" fill="${fill}" rx="1" opacity="0.95"/>`;
  }

  // ── DESENHAR ROTEIRO DO TRADE ──
  const lineRight = WIDTH - PADDING.right;
  const labelOffset = 6;

  // Linha de Entrada
  if (entryVal > 0) {
    const entryY = y(entryVal);
    svg += `<line x1="${PADDING.left}" y1="${entryY}" x2="${lineRight}" y2="${entryY}" stroke="#00b0ff" stroke-width="2" opacity="0.95"/>`;
    svg += `<rect x="${lineRight - 90}" y="${entryY - 9}" width="85" height="18" fill="#00b0ff" rx="4" filter="url(#shadow)"/>`;
    svg += `<text x="${lineRight - 47}" y="${entryY + 4}" fill="#ffffff" font-size="9" font-weight="extrabold" text-anchor="middle">ENTRADA: ${entryVal < 1 ? entryVal.toFixed(4) : entryVal.toFixed(2)}</text>`;
  }

  // Linha de Stop Loss
  if (slVal > 0) {
    const slY = y(slVal);
    svg += `<line x1="${PADDING.left}" y1="${slY}" x2="${lineRight}" y2="${slY}" stroke="#ff1744" stroke-width="2" stroke-dasharray="4,4" opacity="0.95"/>`;
    svg += `<rect x="${lineRight - 90}" y="${slY - 9}" width="85" height="18" fill="#ff1744" rx="4" filter="url(#shadow)"/>`;
    svg += `<text x="${lineRight - 47}" y="${slY + 4}" fill="#ffffff" font-size="9" font-weight="extrabold" text-anchor="middle">STOP LOSS: ${slVal < 1 ? slVal.toFixed(4) : slVal.toFixed(2)}</text>`;
  }

  // Níveis de Take Profit
  const tps = [
    { label: 'TP1', val: tp1, color: '#00e676' },
    { label: 'TP2', val: tp2, color: '#00c853' },
    { label: 'TP3', val: tp3, color: '#1b5e20' }
  ];

  for (const tp of tps) {
    if (tp.val > 0) {
      const tpY = y(tp.val);
      svg += `<line x1="${PADDING.left}" y1="${tpY}" x2="${lineRight}" y2="${tpY}" stroke="${tp.color}" stroke-width="1.5" stroke-dasharray="2,2" opacity="0.8"/>`;
      svg += `<rect x="${lineRight - 90}" y="${tpY - 9}" width="85" height="18" fill="${tp.color}" rx="4" filter="url(#shadow)"/>`;
      svg += `<text x="${lineRight - 47}" y="${tpY + 4}" fill="#ffffff" font-size="9" font-weight="extrabold" text-anchor="middle">${tp.label}: ${tp.val < 1 ? tp.val.toFixed(4) : tp.val.toFixed(2)}</text>`;
    }
  }

  // ── HEADER PREMIUM GLASSMORPHISM ──
  // Caixa lateral superior esquerda translúcida
  svg += `<g transform="translate(15, 15)" filter="url(#glass-glow)">
    <rect width="260" height="60" fill="url(#card-grad)" rx="8" stroke="#1f2d44" stroke-width="1.2"/>
    <text x="12" y="24" fill="#ffffff" font-size="14" font-weight="extrabold" tracking="0.5">${escapeSvg(symbol)}</text>
    <rect x="120" y="10" width="55" height="18" fill="${dirColor}" rx="4"/>
    <text x="147" y="22" fill="#0d1117" font-size="9" font-weight="black" text-anchor="middle">${dir}</text>
    
    <!-- Score de Confluência -->
    <text x="190" y="23" fill="#6b7c96" font-size="9" font-weight="bold">CONF:</text>
    <text x="225" y="24" fill="#00ff88" font-size="13" font-weight="extrabold">${score || 0}%</text>
    
    <!-- Cenário Técnico -->
    <text x="12" y="46" fill="#8ca0ba" font-size="9" font-weight="semibold">${escapeSvg(scenario.length > 45 ? scenario.substring(0, 45) + '...' : scenario)}</text>
  </g>`;

  // ── INDICADOR DE LOGO DA PLATAFORMA ──
  svg += `<text x="${WIDTH - PADDING.right - 10}" y="${HEIGHT - 12}" fill="#334663" font-size="8" font-weight="bold" letter-spacing="1">ALPHA SPARK SCAN</text>`;

  svg += '</svg>';
  return svg;
}
