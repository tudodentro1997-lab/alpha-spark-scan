/**
 * Visual trade-plan renderer.
 * Levels are summarized in a dedicated side panel so price labels never hide
 * the candles that explain the decision.
 */

const WIDTH = 1080;
const HEIGHT = 600;
const PADDING = { top: 102, right: 306, bottom: 48, left: 54 };
const CHART_W = WIDTH - PADDING.left - PADDING.right;
const CHART_H = HEIGHT - PADDING.top - PADDING.bottom;

function escapeSvg(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function validPrice(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function formatPrice(value) {
  if (!value) return 'A DEFINIR';
  if (value < 1) return value.toFixed(6);
  if (value < 100) return value.toFixed(3);
  return value.toFixed(2);
}

function limitText(value, maxLength) {
  const text = String(value || '');
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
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
  if (!Array.isArray(klines) || klines.length < 10) return null;

  const candles = klines.slice(-56);
  const count = candles.length;
  const entryPrice = validPrice(entry);
  const stopPrice = validPrice(stopLoss);
  const targets = [takeProfit1, takeProfit2, takeProfit3].map(validPrice).filter(Boolean);
  const levels = [entryPrice, stopPrice, ...targets].filter(Boolean);

  for (const block of orderBlocks || []) {
    const top = validPrice(block?.top);
    const bottom = validPrice(block?.bottom);
    if (top) levels.push(top);
    if (bottom) levels.push(bottom);
  }

  const highs = [...candles.map(candle => candle.high), ...levels];
  const lows = [...candles.map(candle => candle.low), ...levels];
  const rawMax = Math.max(...highs);
  const rawMin = Math.min(...lows);
  const pricePadding = Math.max((rawMax - rawMin) * 0.08, Math.abs(rawMax) * 0.001, 1e-9);
  const priceMax = rawMax + pricePadding;
  const priceMin = rawMin - pricePadding;
  const priceRange = priceMax - priceMin || 1;
  const chartRight = PADDING.left + CHART_W;
  const panelX = chartRight + 60;
  const direction = String(signal || '').toUpperCase().includes('SHORT') ? 'VENDA / SHORT' : 'COMPRA / LONG';
  const isShort = direction.includes('SHORT');
  const directionColor = isShort ? '#ff6675' : '#26d49b';

  const x = index => PADDING.left + (index / Math.max(1, count - 1)) * CHART_W;
  const y = price => PADDING.top + (1 - (price - priceMin) / priceRange) * CHART_H;
  const candleWidth = Math.max(4, Math.min(11, Math.floor((CHART_W / count) * 0.64)));

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" style="background:#070b12;border-radius:18px;font-family:Inter,Arial,sans-serif">
    <defs>
      <linearGradient id="replayHeader" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#101a2a"/>
        <stop offset="100%" stop-color="#090f19"/>
      </linearGradient>
      <linearGradient id="buyZone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#26d49b" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#26d49b" stop-opacity="0.03"/>
      </linearGradient>
      <linearGradient id="sellZone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ff6675" stop-opacity="0.17"/>
        <stop offset="100%" stop-color="#ff6675" stop-opacity="0.03"/>
      </linearGradient>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" rx="18" fill="#070b12"/>
    <rect x="0" y="0" width="${WIDTH}" height="74" rx="18" fill="url(#replayHeader)"/>
    <line x1="0" y1="74" x2="${WIDTH}" y2="74" stroke="#1a2638"/>
    <text x="30" y="31" fill="#ffffff" font-size="19" font-weight="700">${escapeSvg(symbol)} / USDT</text>
    <text x="30" y="54" fill="#788aa6" font-size="11" font-weight="600">${escapeSvg(timeframe)}  |  PLANO VISUAL DA OPERACAO</text>
    <rect x="${WIDTH - 265}" y="18" width="146" height="36" rx="9" fill="${directionColor}" opacity="0.14" stroke="${directionColor}" stroke-opacity="0.48"/>
    <text x="${WIDTH - 192}" y="41" fill="${directionColor}" text-anchor="middle" font-size="12" font-weight="700">${direction}</text>
    <text x="${WIDTH - 98}" y="30" fill="#718198" font-size="9" font-weight="700">CONFIANCA</text>
    <text x="${WIDTH - 98}" y="50" fill="#ffffff" font-size="19" font-weight="700">${Number(score) || 0}/100</text>
    <rect x="${PADDING.left}" y="${PADDING.top}" width="${CHART_W}" height="${CHART_H}" fill="#080d16" stroke="#172234" rx="10"/>`;

  for (let index = 0; index <= 5; index += 1) {
    const price = priceMin + (priceRange * index / 5);
    const yPosition = y(price);
    svg += `<line x1="${PADDING.left}" y1="${yPosition}" x2="${chartRight}" y2="${yPosition}" stroke="#142033" stroke-width="1" stroke-dasharray="3 6"/>
      <text x="${chartRight + 10}" y="${yPosition + 4}" fill="#718198" font-family="monospace" font-size="10">${formatPrice(price)}</text>`;
  }

  for (const block of orderBlocks || []) {
    const top = validPrice(block?.top);
    const bottom = validPrice(block?.bottom);
    if (!top || !bottom) continue;
    const high = Math.max(top, bottom);
    const low = Math.min(top, bottom);
    const bullish = block.type === 'bullish';
    const zoneColor = bullish ? '#26d49b' : '#ff6675';
    svg += `<rect x="${PADDING.left}" y="${y(high)}" width="${CHART_W}" height="${Math.max(2, y(low) - y(high))}" fill="${bullish ? 'url(#buyZone)' : 'url(#sellZone)'}" stroke="${zoneColor}" stroke-opacity="0.3" stroke-dasharray="4 4"/>
      <text x="${PADDING.left + 10}" y="${Math.max(PADDING.top + 14, y(high) + 13)}" fill="${zoneColor}" font-size="9" font-weight="700">${bullish ? 'ZONA DE COMPRA' : 'ZONA DE VENDA'}</text>`;
  }

  for (let index = 0; index < count; index += 1) {
    const candle = candles[index];
    const center = x(index);
    const bullish = candle.close >= candle.open;
    const color = bullish ? '#20c997' : '#f15468';
    const bodyTop = y(Math.max(candle.open, candle.close));
    const bodyHeight = Math.max(1.5, y(Math.min(candle.open, candle.close)) - bodyTop);
    svg += `<line x1="${center}" y1="${y(candle.high)}" x2="${center}" y2="${y(candle.low)}" stroke="${color}" stroke-width="1.25" opacity="0.84"/>
      <rect x="${center - candleWidth / 2}" y="${bodyTop}" width="${candleWidth}" height="${bodyHeight}" fill="${color}" rx="1.2"/>`;
  }

  const levelLines = [
    { price: entryPrice, color: '#4ea9ff', width: 2, dash: '', label: 'ENTRADA' },
    { price: stopPrice, color: '#ff6675', width: 2, dash: '7 4', label: 'STOP LOSS' },
    ...targets.map((price, index) => ({ price, color: index === 0 ? '#22c994' : '#5fd8a8', width: index === 0 ? 2 : 1.5, dash: '5 4', label: `ALVO ${index + 1}` }))
  ].filter(level => level.price);

  for (const level of levelLines) {
    svg += `<line x1="${PADDING.left}" y1="${y(level.price)}" x2="${chartRight}" y2="${y(level.price)}" stroke="${level.color}" stroke-width="${level.width}" stroke-dasharray="${level.dash}" opacity="0.92"/>`;
  }

  svg += `<rect x="${panelX - 14}" y="${PADDING.top}" width="236" height="${CHART_H}" fill="#0b111d" stroke="#172234" rx="11"/>
    <text x="${panelX}" y="${PADDING.top + 27}" fill="#7789a5" font-size="10" font-weight="700">ROTEIRO DO TRADE</text>`;

  const rows = [
    { label: 'ENTRADA PLANEJADA', value: entryPrice, color: '#4ea9ff' },
    { label: 'STOP LOSS', value: stopPrice, color: '#ff6675' },
    { label: 'ALVO 1', value: targets[0], color: '#22c994' },
    { label: 'ALVO 2', value: targets[1], color: '#5fd8a8' },
    { label: 'ALVO 3', value: targets[2], color: '#90e4bc' }
  ].filter(row => row.value);

  rows.forEach((row, index) => {
    const rowY = PADDING.top + 54 + index * 50;
    svg += `<rect x="${panelX}" y="${rowY}" width="194" height="39" rx="7" fill="${row.color}" fill-opacity="0.08" stroke="${row.color}" stroke-opacity="0.24"/>
      <text x="${panelX + 10}" y="${rowY + 15}" fill="${row.color}" font-size="9" font-weight="700">${row.label}</text>
      <text x="${panelX + 10}" y="${rowY + 31}" fill="#ffffff" font-family="monospace" font-size="13" font-weight="700">${formatPrice(row.value)}</text>`;
  });

  const risk = entryPrice && stopPrice ? Math.abs(entryPrice - stopPrice) : null;
  const reward = entryPrice && targets[0] ? Math.abs(targets[0] - entryPrice) : null;
  const riskReward = risk && reward ? reward / risk : null;
  const summaryY = PADDING.top + 54 + rows.length * 50 + 18;
  if (riskReward) {
    svg += `<text x="${panelX}" y="${summaryY}" fill="#7789a5" font-size="10" font-weight="700">RISCO / RETORNO DO ALVO 1</text>
      <text x="${panelX}" y="${summaryY + 27}" fill="${riskReward >= 1 ? '#22c994' : '#fbbf24'}" font-size="22" font-weight="700">1 : ${riskReward.toFixed(2)}</text>`;
  }

  svg += `<text x="${PADDING.left}" y="${HEIGHT - 22}" fill="#718198" font-size="10" font-weight="700">TESE</text>
    <text x="${PADDING.left + 38}" y="${HEIGHT - 22}" fill="#b7c3d7" font-size="10" font-weight="500">${escapeSvg(limitText(scenario, 94))}</text>
    <text x="${WIDTH - 28}" y="${HEIGHT - 22}" fill="#52627a" text-anchor="end" font-size="10" font-weight="700">ALPHA SPARK</text>
  </svg>`;

  return svg;
}
