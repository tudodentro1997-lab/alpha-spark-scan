/**
 * Pattern Chart Renderer — SVG
 * Gera gráficos candlestick com padrões gráficos desenhados em cima.
 * Zero dependências externas (SVG puro).
 */

const WIDTH = 600;
const HEIGHT = 300;
const PADDING = { top: 20, right: 60, bottom: 30, left: 10 };
const CHART_W = WIDTH - PADDING.left - PADDING.right;
const CHART_H = HEIGHT - PADDING.top - PADDING.bottom;

const LOOKBACK_BY_TF = { '1m': 3, '5m': 4, '15m': 5, '1h': 5, '4h': 7, '1d': 10 };

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function escapeSvg(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function annotationPrices(annotations, offset, lastLocalIndex) {
  const prices = [];
  for (const ann of annotations || []) {
    const localX = (idx) => idx - offset;
    if (ann.type === 'line') {
      const x1 = localX(ann.x1);
      const x2 = localX(ann.x2);
      if (x1 <= lastLocalIndex && x2 >= 0) {
        if (isFiniteNumber(ann.y1)) prices.push(ann.y1);
        if (isFiniteNumber(ann.y2)) prices.push(ann.y2);
      }
    }
    if (ann.type === 'hline' && isFiniteNumber(ann.price)) prices.push(ann.price);
    if ((ann.type === 'circle' || ann.type === 'label') && isFiniteNumber(ann.y)) {
      const x = localX(ann.x);
      if (x >= 0 && x <= lastLocalIndex) prices.push(ann.y);
    }
    if (ann.type === 'arrow') {
      const x = localX(ann.x);
      if (x >= 0 && x <= lastLocalIndex) {
        if (isFiniteNumber(ann.y1)) prices.push(ann.y1);
        if (isFiniteNumber(ann.y2)) prices.push(ann.y2);
      }
    }
    if (ann.type === 'zone') {
      if (isFiniteNumber(ann.top)) prices.push(ann.top);
      if (isFiniteNumber(ann.bottom)) prices.push(ann.bottom);
    }
  }
  return prices;
}

function clipLineToViewport(ann, offset, lastLocalIndex) {
  let x1 = ann.x1 - offset;
  let x2 = ann.x2 - offset;
  let y1 = ann.y1;
  let y2 = ann.y2;

  if (![x1, x2, y1, y2].every(isFiniteNumber)) return null;
  if ((x1 < 0 && x2 < 0) || (x1 > lastLocalIndex && x2 > lastLocalIndex) || x1 === x2) return null;

  const interpolate = (targetX) => y1 + ((y2 - y1) * (targetX - x1)) / (x2 - x1);

  if (x1 < 0) {
    y1 = interpolate(0);
    x1 = 0;
  }
  if (x2 < 0) {
    y2 = interpolate(0);
    x2 = 0;
  }
  if (x1 > lastLocalIndex) {
    y1 = interpolate(lastLocalIndex);
    x1 = lastLocalIndex;
  }
  if (x2 > lastLocalIndex) {
    y2 = interpolate(lastLocalIndex);
    x2 = lastLocalIndex;
  }

  return { x1, y1, x2, y2 };
}

/**
 * Renderiza um SVG com candlesticks + anotações do padrão
 * @param {Array} klines - Array de candles { open, high, low, close, time }
 * @param {Object} pattern - Padrão detectado pelo patternEngine
 * @param {string} symbol - Ex: 'BTC'
 * @param {string} timeframe - Ex: '1H'
 * @returns {string} SVG string completa
 */
export function renderPatternChart(klines, pattern, symbol = '', timeframe = '1H') {
  if (!klines || klines.length < 10 || !pattern) return null;

  const annotations = getPatternAnnotations(klines, pattern, timeframe);

  // 🚀 DYNAMIC WINDOWING (Auto-Zoom Institucional)
  // Lê as coordenadas das anotações e define a janela perfeitamente para o padrão não ser cortado
  let minIndex = klines.length - 40; // Fallback mínimo
  for (const ann of annotations) {
    if (typeof ann.x1 === 'number') minIndex = Math.min(minIndex, ann.x1);
    if (typeof ann.x === 'number') minIndex = Math.min(minIndex, ann.x);
  }
  const startIdx = Math.max(0, minIndex - 12); // Adiciona 12 candles de respiro/padding para a esquerda
  const candles = klines.slice(startIdx);
  const n = candles.length;
  const offset = klines.length - n;

  // Calcular range de preço ignorando outliers extremos (pavios de 5% distantes) para evitar "esmagamento" do SVG
  const annotationLevels = annotationPrices(annotations, offset, n - 1);
  const allHighs = [...candles.map(c => c.high), ...annotationLevels];
  const allLows = [...candles.map(c => c.low), ...annotationLevels];

  const sortedHighs = [...allHighs].sort((a, b) => a - b);
  const sortedLows = [...allLows].sort((a, b) => a - b);
  const rawMax = sortedHighs[Math.floor(sortedHighs.length * 0.98)] || Math.max(...allHighs);
  const rawMin = sortedLows[Math.floor(sortedLows.length * 0.02)] || Math.min(...allLows);

  const pad = Math.max((rawMax - rawMin) * 0.05, Math.abs(rawMax) * 0.001, 1e-9);
  const priceMax = rawMax + pad;
  const priceMin = rawMin - pad;
  const priceRange = priceMax - priceMin || 1;

  // Helpers de coordenadas
  const x = (i) => PADDING.left + (i / (n - 1)) * CHART_W;
  const y = (price) => PADDING.top + (1 - (price - priceMin) / priceRange) * CHART_H;
  const candleWidth = Math.max(2, Math.floor(CHART_W / n * 0.65));

  // Iniciar SVG
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" style="background:#0d1117;border-radius:12px">
    <defs>
      <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="1" dy="1" stdDeviation="1.5" flood-color="#000" flood-opacity="0.8"/>
      </filter>
    </defs>`;

  // Grid lines (3 linhas horizontais)
  const gridLevels = 4;
  for (let i = 0; i <= gridLevels; i++) {
    const price = priceMin + (priceRange * i / gridLevels);
    const yPos = y(price);
    svg += `<line x1="${PADDING.left}" y1="${yPos}" x2="${WIDTH - PADDING.right}" y2="${yPos}" stroke="#1f2937" stroke-width="0.5" stroke-dasharray="4,4"/>`;
    // Price label
    const label = price < 1 ? price.toFixed(6) : price < 100 ? price.toFixed(2) : price.toFixed(0);
    svg += `<text x="${WIDTH - PADDING.right + 5}" y="${yPos + 3}" fill="#6b7280" font-size="8" font-family="monospace">${label}</text>`;
  }

  // Candlesticks
  for (let i = 0; i < n; i++) {
    const c = candles[i];
    const cx = x(i);
    const isBullish = c.close >= c.open;
    const bodyTop = y(Math.max(c.open, c.close));
    const bodyBot = y(Math.min(c.open, c.close));
    const bodyH = Math.max(1, bodyBot - bodyTop);
    const color = isBullish ? '#22c55e' : '#ef4444';
    const fillColor = isBullish ? '#22c55e' : '#ef4444';

    // Wick
    svg += `<line x1="${cx}" y1="${y(c.high)}" x2="${cx}" y2="${y(c.low)}" stroke="${color}" stroke-width="1" opacity="0.7"/>`;
    // Body
    svg += `<rect x="${cx - candleWidth / 2}" y="${bodyTop}" width="${candleWidth}" height="${bodyH}" fill="${fillColor}" rx="0.5" opacity="0.9"/>`;
  }

  // Desenhar anotações do padrão (usa klines completos para achar os pontos certos)
  // Offset para mapear índices de klines (ex: 150) para candles (ex: 60)
  const mapX = (idx) => idx - offset;

  for (const ann of annotations) {
    if (ann.type === 'line') {
      const clipped = clipLineToViewport(ann, offset, n - 1);
      if (!clipped) continue;
      svg += `<line x1="${x(clipped.x1)}" y1="${y(clipped.y1)}" x2="${x(clipped.x2)}" y2="${y(clipped.y2)}" stroke="${ann.color || '#fbbf24'}" stroke-width="${ann.width || 1.5}" stroke-dasharray="${ann.dash || ''}" opacity="0.85"/>`;
      if (ann.label) {
        svg += `<text x="${x(clipped.x2)}" y="${y(clipped.y2) - 5}" fill="${ann.color || '#fbbf24'}" font-size="8" font-family="sans-serif" font-weight="bold" text-anchor="end" filter="url(#shadow)">${escapeSvg(ann.label)}</text>`;
      }
    }
    if (ann.type === 'hline') {
      svg += `<line x1="${PADDING.left}" y1="${y(ann.price)}" x2="${WIDTH - PADDING.right}" y2="${y(ann.price)}" stroke="${ann.color || '#fbbf24'}" stroke-width="1" stroke-dasharray="6,3" opacity="0.7"/>`;
      svg += `<text x="${PADDING.left + 4}" y="${y(ann.price) - 4}" fill="${ann.color || '#fbbf24'}" font-size="8" font-family="sans-serif" font-weight="bold" filter="url(#shadow)">${escapeSvg(ann.label || '')}</text>`;
    }
    if (ann.type === 'circle') {
      const cx = mapX(ann.x);
      if (cx >= 0 && cx <= n - 1) {
        svg += `<circle cx="${x(cx)}" cy="${y(ann.y)}" r="${ann.r || 4}" fill="none" stroke="${ann.color || '#60a5fa'}" stroke-width="1.5" opacity="0.9"/>`;
      }
    }
    if (ann.type === 'label') {
      const lx = mapX(ann.x);
      if (lx >= 0 && lx <= n - 1) {
        svg += `<text x="${x(lx)}" y="${y(ann.y) - 8}" fill="${ann.color || '#94a3b8'}" font-size="8" font-family="sans-serif" font-weight="bold" text-anchor="middle" filter="url(#shadow)">${escapeSvg(ann.text)}</text>`;
      }
    }
    if (ann.type === 'arrow') {
      const localX = mapX(ann.x);
      if (localX < 0 || localX > n - 1) continue;
      const ax = x(localX);
      const ay1 = y(ann.y1);
      const ay2 = y(ann.y2);
      const arrowColor = ann.color || (ann.y2 > ann.y1 ? '#22c55e' : '#ef4444');
      svg += `<line x1="${ax}" y1="${ay1}" x2="${ax}" y2="${ay2}" stroke="${arrowColor}" stroke-width="2" opacity="0.8"/>`;
      // Arrow head
      const dir = ay2 < ay1 ? -1 : 1;
      svg += `<polygon points="${ax},${ay2} ${ax - 4},${ay2 - dir * 8} ${ax + 4},${ay2 - dir * 8}" fill="${arrowColor}" opacity="0.8"/>`;
    }
    if (ann.type === 'zone') {
      const zx1 = isFiniteNumber(ann.x1) ? Math.max(0, mapX(ann.x1)) : 0;
      const zx2 = isFiniteNumber(ann.x2) ? Math.min(n - 1, mapX(ann.x2)) : n - 1;
      if (zx2 < 0 || zx1 > n - 1) continue;
      const top = Math.max(ann.top, ann.bottom);
      const bottom = Math.min(ann.top, ann.bottom);
      svg += `<rect x="${x(zx1)}" y="${y(top)}" width="${Math.max(2, x(zx2) - x(zx1))}" height="${Math.max(1, y(bottom) - y(top))}" fill="${ann.color || '#3b82f6'}" opacity="0.08" rx="2"/>`;
    }
  }

  // Header: Symbol + Timeframe + Pattern name
  const statusColor = pattern.confirmed ? '#22c55e' : '#fbbf24';
  const statusText = pattern.confirmed ? 'CONFIRMADO' : 'EM FORMACAO';
  const dirColor = pattern.direction === 'LONG' ? '#22c55e' : pattern.direction === 'SHORT' ? '#ef4444' : '#94a3b8';

  svg += `<text x="${PADDING.left + 4}" y="14" fill="#94a3b8" font-size="10" font-family="sans-serif" font-weight="bold">${escapeSvg(symbol)} - ${escapeSvg(timeframe)}</text>`;
  svg += `<text x="${WIDTH / 2}" y="14" fill="${dirColor}" font-size="10" font-family="sans-serif" font-weight="bold" text-anchor="middle">${escapeSvg(pattern.name)}</text>`;
  svg += `<text x="${WIDTH - PADDING.right}" y="14" fill="${statusColor}" font-size="9" font-family="sans-serif" font-weight="bold" text-anchor="end">${statusText}</text>`;

  svg += '</svg>';
  return svg;
}

/**
 * Gera anotações visuais baseadas no tipo de padrão
 */
function getPatternAnnotations(candles, pattern, timeframe) {
  if (Array.isArray(pattern?.details?.annotations) && pattern.details.annotations.length) {
    return pattern.details.annotations.filter(Boolean);
  }

  const n = candles.length;
  const annotations = [];

  const findSwings = (type, count = 5) => {
    const swings = [];
    const lookback = LOOKBACK_BY_TF[timeframe.toLowerCase()] || 5;
    for (let i = lookback; i < candles.length - lookback; i++) {
      let isMatch = true;
      for (let j = 1; j <= lookback; j++) {
        if (type === 'high') {
          if (candles[i - j].high >= candles[i].high || candles[i + j].high > candles[i].high) isMatch = false;
        } else {
          if (candles[i - j].low <= candles[i].low || candles[i + j].low < candles[i].low) isMatch = false;
        }
      }
      if (isMatch) swings.push({ price: type === 'high' ? candles[i].high : candles[i].low, index: i });
    }
    return swings.slice(-count);
  };

  const highs = findSwings('high');
  const lows = findSwings('low');

  const name = pattern.name;

  // ── TRIANGLES ──
  if (name.includes('Triangle')) {
    if (highs.length >= 2 && lows.length >= 2) {
      // Resistance trendline
      annotations.push({ type: 'line', x1: highs[0].index, y1: highs[0].price, x2: highs[highs.length - 1].index, y2: highs[highs.length - 1].price, color: '#ef4444', dash: '4,2' });
      // Support trendline
      annotations.push({ type: 'line', x1: lows[0].index, y1: lows[0].price, x2: lows[lows.length - 1].index, y2: lows[lows.length - 1].price, color: '#22c55e', dash: '4,2' });
      // Swing points
      for (const h of highs) annotations.push({ type: 'circle', x: h.index, y: h.price, color: '#ef4444', r: 3 });
      for (const l of lows) annotations.push({ type: 'circle', x: l.index, y: l.price, color: '#22c55e', r: 3 });
    }
  }

  // ── FLAGS ──
  else if (name.includes('Flag')) {
    const split = n - 20; // Foca nas últimas 20 candles para a bandeira
    const consHigh = Math.max(...candles.slice(split).map(c => c.high));
    const consLow = Math.min(...candles.slice(split).map(c => c.low));
    // Channel zone
    annotations.push({ type: 'zone', top: consHigh, bottom: consLow, color: '#8b5cf6' });
    // Channel lines
    annotations.push({ type: 'line', x1: split, y1: consHigh, x2: n - 1, y2: consHigh, color: '#8b5cf6', dash: '4,2' });
    annotations.push({ type: 'line', x1: split, y1: consLow, x2: n - 1, y2: consLow, color: '#8b5cf6', dash: '4,2' });
    annotations.push({ type: 'label', x: Math.floor((split + n) / 2), y: consHigh, text: 'Consolidação', color: '#8b5cf6' });
    // Impulse label
    annotations.push({ type: 'label', x: Math.floor(split - 10), y: candles[Math.max(0, split - 10)].high, text: 'Impulso', color: '#60a5fa' });
  }

  // ── DOUBLE TOP / BOTTOM ──
  else if (name === 'Double Top') {
    if (highs.length >= 2) {
      const p1 = highs[highs.length - 2];
      const p2 = highs[highs.length - 1];
      annotations.push({ type: 'circle', x: p1.index, y: p1.price, color: '#ef4444', r: 5 });
      annotations.push({ type: 'circle', x: p2.index, y: p2.price, color: '#ef4444', r: 5 });
      annotations.push({ type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#ef4444', dash: '6,3' });
      annotations.push({ type: 'label', x: p1.index, y: p1.price + (rawMax * 0.01), text: 'Topo 1', color: '#ef4444' });
      annotations.push({ type: 'label', x: p2.index, y: p2.price + (rawMax * 0.01), text: 'Topo 2', color: '#ef4444' });
      if (pattern.details?.neckline) {
        annotations.push({ type: 'hline', price: pattern.details.neckline, color: '#fbbf24', label: 'Neckline' });
      }
    }
  }
  else if (name === 'Double Bottom') {
    if (lows.length >= 2) {
      const p1 = lows[lows.length - 2];
      const p2 = lows[lows.length - 1];
      annotations.push({ type: 'circle', x: p1.index, y: p1.price, color: '#22c55e', r: 5 });
      annotations.push({ type: 'circle', x: p2.index, y: p2.price, color: '#22c55e', r: 5 });
      annotations.push({ type: 'line', x1: p1.index, y1: p1.price, x2: p2.index, y2: p2.price, color: '#22c55e', dash: '6,3' });
      annotations.push({ type: 'label', x: p1.index, y: p1.price - (rawMax * 0.01), text: 'Fundo 1', color: '#22c55e' });
      annotations.push({ type: 'label', x: p2.index, y: p2.price - (rawMax * 0.01), text: 'Fundo 2', color: '#22c55e' });
      if (pattern.details?.neckline) {
        annotations.push({ type: 'hline', price: pattern.details.neckline, color: '#fbbf24', label: 'Neckline' });
      }
    }
  }

  // ── HEAD & SHOULDERS (OCO) ──
  else if (name.includes('Head & Shoulders (OCO)')) {
    if (highs.length >= 3) {
      const ls = highs[highs.length - 3];
      const head = highs[highs.length - 2];
      const rs = highs[highs.length - 1];
      annotations.push({ type: 'circle', x: ls.index, y: ls.price, color: '#fbbf24', r: 5 });
      annotations.push({ type: 'circle', x: head.index, y: head.price, color: '#ef4444', r: 6 });
      annotations.push({ type: 'circle', x: rs.index, y: rs.price, color: '#fbbf24', r: 5 });
      annotations.push({ type: 'label', x: ls.index, y: ls.price, text: 'Ombro E', color: '#fbbf24' });
      annotations.push({ type: 'label', x: head.index, y: head.price, text: 'Cabeça', color: '#ef4444' });
      annotations.push({ type: 'label', x: rs.index, y: rs.price, text: 'Ombro D', color: '#fbbf24' });
      // Trendline connecting peaks
      annotations.push({ type: 'line', x1: ls.index, y1: ls.price, x2: head.index, y2: head.price, color: '#ef4444', width: 1 });
      annotations.push({ type: 'line', x1: head.index, y1: head.price, x2: rs.index, y2: rs.price, color: '#ef4444', width: 1 });
      if (pattern.details?.neckline) {
        annotations.push({ type: 'hline', price: pattern.details.neckline, color: '#fbbf24', label: 'Neckline' });
        // Breakout arrow
        if (pattern.confirmed) {
          annotations.push({ type: 'arrow', x: n - 3, y1: pattern.details.neckline, y2: pattern.details.neckline - (head.price - pattern.details.neckline) * 0.3, color: '#ef4444' });
        }
      }
    }
  }

  // ── INVERSE HEAD & SHOULDERS (OCOI) ──
  else if (name.includes('Inverse Head & Shoulders')) {
    if (lows.length >= 3) {
      const ls = lows[lows.length - 3];
      const head = lows[lows.length - 2];
      const rs = lows[lows.length - 1];
      annotations.push({ type: 'circle', x: ls.index, y: ls.price, color: '#fbbf24', r: 5 });
      annotations.push({ type: 'circle', x: head.index, y: head.price, color: '#22c55e', r: 6 });
      annotations.push({ type: 'circle', x: rs.index, y: rs.price, color: '#fbbf24', r: 5 });
      annotations.push({ type: 'label', x: ls.index, y: ls.price, text: 'Ombro E', color: '#fbbf24' });
      annotations.push({ type: 'label', x: head.index, y: head.price, text: 'Cabeça', color: '#22c55e' });
      annotations.push({ type: 'label', x: rs.index, y: rs.price, text: 'Ombro D', color: '#fbbf24' });
      annotations.push({ type: 'line', x1: ls.index, y1: ls.price, x2: head.index, y2: head.price, color: '#22c55e', width: 1 });
      annotations.push({ type: 'line', x1: head.index, y1: head.price, x2: rs.index, y2: rs.price, color: '#22c55e', width: 1 });
      if (pattern.details?.neckline) {
        annotations.push({ type: 'hline', price: pattern.details.neckline, color: '#fbbf24', label: 'Neckline' });
        if (pattern.confirmed) {
          annotations.push({ type: 'arrow', x: n - 3, y1: pattern.details.neckline, y2: pattern.details.neckline + (pattern.details.neckline - head.price) * 0.3, color: '#22c55e' });
        }
      }
    }
  }

  // ── WEDGES (CUNHA) ──
  else if (name.includes('Wedge') || name.includes('Cunha')) {
    if (highs.length >= 2 && lows.length >= 2) {
      // Upper trendline
      annotations.push({ type: 'line', x1: highs[0].index, y1: highs[0].price, x2: highs[highs.length - 1].index, y2: highs[highs.length - 1].price, color: '#ef4444', dash: '4,2', width: 1.5 });
      // Lower trendline
      annotations.push({ type: 'line', x1: lows[0].index, y1: lows[0].price, x2: lows[lows.length - 1].index, y2: lows[lows.length - 1].price, color: '#22c55e', dash: '4,2', width: 1.5 });
      // Zone between
      for (const h of highs) annotations.push({ type: 'circle', x: h.index, y: h.price, color: '#ef4444', r: 3 });
      for (const l of lows) annotations.push({ type: 'circle', x: l.index, y: l.price, color: '#22c55e', r: 3 });
      // Breakout arrow
      if (pattern.confirmed) {
        const lastPrice = candles[n - 1].close;
        if (pattern.direction === 'LONG') {
          annotations.push({ type: 'arrow', x: n - 2, y1: highs[highs.length - 1].price, y2: lastPrice, color: '#22c55e' });
        } else {
          annotations.push({ type: 'arrow', x: n - 2, y1: lows[lows.length - 1].price, y2: lastPrice, color: '#ef4444' });
        }
      }
    }
  }

  // ── BREAKOUT ──
  else if (name.includes('Breakout')) {
    const last10 = candles.slice(-10);
    const prevCandles = candles.slice(-30, -10);
    const rangeHigh = Math.max(...prevCandles.map(c => c.high));
    const rangeLow = Math.min(...prevCandles.map(c => c.low));

    annotations.push({ type: 'zone', top: rangeHigh, bottom: rangeLow, color: '#6366f1' });
    annotations.push({ type: 'hline', price: rangeHigh, color: '#ef4444', label: 'Resistência' });
    annotations.push({ type: 'hline', price: rangeLow, color: '#22c55e', label: 'Suporte' });

    if (pattern.direction === 'LONG') {
      annotations.push({ type: 'arrow', x: n - 2, y1: rangeHigh, y2: candles[n - 1].high, color: '#22c55e' });
    } else {
      annotations.push({ type: 'arrow', x: n - 2, y1: rangeLow, y2: candles[n - 1].low, color: '#ef4444' });
    }
  }

  return annotations;
}

/**
 * Converte SVG string para data URI (base64)
 */
export function svgToDataUri(svgString) {
  if (!svgString) return null;
  const base64 = Buffer.from(svgString).toString('base64');
  return `data:image/svg+xml;base64,${base64}`;
}
