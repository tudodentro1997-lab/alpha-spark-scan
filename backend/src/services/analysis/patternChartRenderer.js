import { formatRawPrice } from '../../utils/formatter.js';

/**
 * Renders a detected pattern over the exact candles used by the detector.
 * The side panel is deliberately separated from the chart so labels do not
 * cover candles or suggest that a candidate pattern is already executable.
 */

const WIDTH = 980;
const HEIGHT = 520;
const PADDING = { top: 94, right: 246, bottom: 42, left: 52 };
const CHART_W = WIDTH - PADDING.left - PADDING.right;
const CHART_H = HEIGHT - PADDING.top - PADDING.bottom;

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

function formatPrice(value) {
  if (!isFiniteNumber(value)) return '--';
  return formatRawPrice(value);
}

function formatPatternName(name) {
  const translations = {
    'Double Top': 'Topo Duplo',
    'Double Bottom': 'Fundo Duplo',
    'Head & Shoulders (OCO)': 'Ombro-Cabeca-Ombro',
    'Inverse Head & Shoulders (OCOI)': 'OCO Invertido',
    'Rising Wedge (Cunha Ascendente)': 'Cunha Ascendente',
    'Falling Wedge (Cunha Descendente)': 'Cunha Descendente',
    'Bull Flag': 'Bandeira de Alta',
    'Bear Flag': 'Bandeira de Baixa',
    'Rectangle Breakout Up': 'Retangulo: Rompimento de Alta',
    'Rectangle Breakout Down': 'Retangulo: Rompimento de Baixa',
    'Rounded Bottom': 'Fundo Arredondado',
    'Rounded Top (Topo Arredondado)': 'Topo Arredondado',
    'Diamond Top': 'Diamante de Topo',
    'Diamond Bottom': 'Diamante de Fundo',
    'Cup and Handle (Xicara e Alca)': 'Xicara e Alca'
  };
  return translations[name] || name || 'Padrao identificado';
}

function patternState(pattern) {
  if (pattern.tradable) {
    return { label: 'OPERAVEL', color: '#22c55e', explanation: 'Confirmado com gatilho valido.' };
  }
  if (pattern.lifecycle?.state === 'INVALIDATED') {
    return { label: 'INVALIDADO', color: '#f87171', explanation: 'A estrutura perdeu validade.' };
  }
  if (pattern.lifecycle?.requiresRetestOrAcceptance) {
    return { label: 'AGUARDAR RETESTE', color: '#fbbf24', explanation: 'Rompimento sem confirmacao final.' };
  }
  if (pattern.lifecycle?.requiresBreak || !pattern.confirmed) {
    return { label: 'EM FORMACAO', color: '#fbbf24', explanation: 'Ainda falta confirmar o rompimento.' };
  }
  return { label: 'CONTEXTO', color: '#60a5fa', explanation: 'Padrao visual; nao executar isoladamente.' };
}

function annotationPrices(annotations, offset, lastLocalIndex) {
  const prices = [];
  for (const annotation of annotations || []) {
    const local = value => value - offset;
    if (annotation.type === 'line') {
      const x1 = local(annotation.x1);
      const x2 = local(annotation.x2);
      if (x1 <= lastLocalIndex && x2 >= 0) {
        if (isFiniteNumber(annotation.y1)) prices.push(annotation.y1);
        if (isFiniteNumber(annotation.y2)) prices.push(annotation.y2);
      }
    }
    if (annotation.type === 'hline' && isFiniteNumber(annotation.price)) prices.push(annotation.price);
    if ((annotation.type === 'circle' || annotation.type === 'label') && isFiniteNumber(annotation.y)) {
      const xValue = local(annotation.x);
      if (xValue >= 0 && xValue <= lastLocalIndex) prices.push(annotation.y);
    }
    if (annotation.type === 'arrow') {
      const xValue = local(annotation.x);
      if (xValue >= 0 && xValue <= lastLocalIndex) {
        if (isFiniteNumber(annotation.y1)) prices.push(annotation.y1);
        if (isFiniteNumber(annotation.y2)) prices.push(annotation.y2);
      }
    }
    if (annotation.type === 'zone') {
      if (isFiniteNumber(annotation.top)) prices.push(annotation.top);
      if (isFiniteNumber(annotation.bottom)) prices.push(annotation.bottom);
    }
  }
  return prices;
}

function clipLineToViewport(annotation, offset, lastLocalIndex) {
  let x1 = annotation.x1 - offset;
  let x2 = annotation.x2 - offset;
  let y1 = annotation.y1;
  let y2 = annotation.y2;

  if (![x1, x2, y1, y2].every(isFiniteNumber)) return null;
  if ((x1 < 0 && x2 < 0) || (x1 > lastLocalIndex && x2 > lastLocalIndex) || x1 === x2) return null;

  const interpolate = targetX => y1 + ((y2 - y1) * (targetX - x1)) / (x2 - x1);
  if (x1 < 0) { y1 = interpolate(0); x1 = 0; }
  if (x2 < 0) { y2 = interpolate(0); x2 = 0; }
  if (x1 > lastLocalIndex) { y1 = interpolate(lastLocalIndex); x1 = lastLocalIndex; }
  if (x2 > lastLocalIndex) { y2 = interpolate(lastLocalIndex); x2 = lastLocalIndex; }
  return { x1, y1, x2, y2 };
}

function getPatternAnnotations(pattern, candles = [], offset = 0) {
  if (Array.isArray(pattern?.details?.annotations) && pattern.details.annotations.length) {
    return pattern.details.annotations.filter(Boolean);
  }

  // Se for um padrão de candlestick, gera anotações automáticas para destacá-lo
  if ((pattern?.family === 'candlestick' || pattern?.patternFamily === 'candlestick') && pattern?.details?.index !== undefined) {
    const idx = pattern.details.index;
    const name = pattern.name || '';
    
    // Determina o tamanho do padrão
    let patternSize = 1;
    if (name.includes('Morning Star') || name.includes('Evening Star') || name.includes('Estrela') || name.includes('Three') || name.includes('Três')) {
      patternSize = 3;
    } else if (name.includes('Engulfing') || name.includes('Engolfo') || name.includes('Harami') || name.includes('Dark Cloud') || name.includes('Piercing')) {
      patternSize = 2;
    }
    
    const startIdx = idx - (patternSize - 1);
    const endIdx = idx;
    
    const localStart = Math.max(0, startIdx - offset);
    const localEnd = Math.min(candles.length - 1, endIdx - offset);
    
    if (localStart <= localEnd && candles.length > 0) {
      const patternCandles = candles.slice(localStart, localEnd + 1);
      const highs = patternCandles.map(c => Number(c.high)).filter(Number.isFinite);
      const lows = patternCandles.map(c => Number(c.low)).filter(Number.isFinite);
      
      if (highs.length > 0 && lows.length > 0) {
        const top = Math.max(...highs);
        const bottom = Math.min(...lows);
        const color = pattern.direction === 'LONG' ? '#31d39a' : pattern.direction === 'SHORT' ? '#ff6675' : '#8492a6';
        
        return [
          {
            type: 'ellipse',
            x1: startIdx,
            x2: endIdx,
            top: top,
            bottom: bottom,
            color: color
          },
          {
            type: 'label',
            x: Math.round(startIdx + (patternSize - 1) / 2),
            y: pattern.direction === 'LONG' ? bottom : top,
            text: name.split(' (')[0],
            color: color
          }
        ];
      }
    }
  }
  return [];
}

export function renderPatternChart(klines, pattern, symbol = '', timeframe = '1H') {
  if (!Array.isArray(klines) || klines.length < 10 || !pattern) return null;

  const annotations = getPatternAnnotations(pattern, klines, 0);
  let firstRelevantIndex = Math.max(0, klines.length - 62);
  for (const annotation of annotations) {
    if (isFiniteNumber(annotation.x1)) firstRelevantIndex = Math.min(firstRelevantIndex, annotation.x1);
    if (isFiniteNumber(annotation.x)) firstRelevantIndex = Math.min(firstRelevantIndex, annotation.x);
  }

  let maxCandles = 90;
  let zoomPadding = 10;
  if (pattern?.family === 'candlestick' || pattern?.patternFamily === 'candlestick') {
    maxCandles = 36;
    zoomPadding = 16;
  }
  
  const startIndex = Math.max(0, Math.max(klines.length - maxCandles, firstRelevantIndex - zoomPadding));
  const candles = klines.slice(startIndex);
  const count = candles.length;
  const offset = klines.length - count;

  const annotationLevels = annotationPrices(annotations, offset, count - 1);
  const highs = [...candles.map(candle => candle.high), ...annotationLevels].filter(isFiniteNumber);
  const lows = [...candles.map(candle => candle.low), ...annotationLevels].filter(isFiniteNumber);
  const rawMax = Math.max(...highs);
  const rawMin = Math.min(...lows);
  const padding = Math.max((rawMax - rawMin) * 0.08, Math.abs(rawMax) * 0.001, 1e-9);
  const priceMax = rawMax + padding;
  const priceMin = rawMin - padding;
  const priceRange = priceMax - priceMin || 1;
  const chartRight = PADDING.left + CHART_W;
  const panelX = chartRight + 50;

  const x = index => PADDING.left + (index / Math.max(1, count - 1)) * CHART_W;
  const y = price => PADDING.top + (1 - (price - priceMin) / priceRange) * CHART_H;
  const candleWidth = Math.max(3, Math.min(10, Math.floor((CHART_W / count) * 0.66)));
  const state = patternState(pattern);
  const direction = pattern.direction === 'LONG' ? 'COMPRA / LONG' : pattern.direction === 'SHORT' ? 'VENDA / SHORT' : 'NEUTRO';
  const directionColor = pattern.direction === 'LONG' ? '#31d39a' : pattern.direction === 'SHORT' ? '#ff6675' : '#a6b1c2';
  const confidence = isFiniteNumber(pattern.confidence) ? `${Math.round(pattern.confidence * 10)}%` : 'N/D';
  const breakLevel = pattern.lifecycle?.breakLevel;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" style="background:#070b12;border-radius:16px;font-family:Inter,Arial,sans-serif">
    <defs>
      <linearGradient id="patternHeader" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#111a2a"/>
        <stop offset="100%" stop-color="#0a101b"/>
      </linearGradient>
      <filter id="patternShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000000" flood-opacity="0.5"/>
      </filter>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" rx="16" fill="#070b12"/>
    <rect x="0" y="0" width="${WIDTH}" height="68" rx="16" fill="url(#patternHeader)"/>
    <line x1="0" y1="68" x2="${WIDTH}" y2="68" stroke="#1a2638"/>
    <text x="28" y="28" fill="#ffffff" font-size="18" font-weight="700">${escapeSvg(symbol)} / USDT</text>
    <text x="28" y="49" fill="#7f91ad" font-size="11" font-weight="600">${escapeSvg(timeframe)}  |  MAPA DO PADRAO</text>
    <text x="${WIDTH / 2}" y="29" fill="#ffffff" font-size="17" font-weight="700" text-anchor="middle">${escapeSvg(formatPatternName(pattern.name))}</text>
    <text x="${WIDTH / 2}" y="49" fill="${directionColor}" font-size="11" font-weight="700" text-anchor="middle">${direction}</text>
    <rect x="${WIDTH - 162}" y="18" width="134" height="31" rx="8" fill="${state.color}" opacity="0.16" stroke="${state.color}" stroke-opacity="0.5"/>
    <text x="${WIDTH - 95}" y="38" fill="${state.color}" text-anchor="middle" font-size="11" font-weight="700">${state.label}</text>
    <rect x="${PADDING.left}" y="${PADDING.top}" width="${CHART_W}" height="${CHART_H}" fill="#080d16" stroke="#172234" rx="8"/>`;

  for (let index = 0; index <= 5; index += 1) {
    const price = priceMin + (priceRange * index / 5);
    const yPosition = y(price);
    svg += `<line x1="${PADDING.left}" y1="${yPosition}" x2="${chartRight}" y2="${yPosition}" stroke="#152032" stroke-width="1" stroke-dasharray="3 6"/>
      <text x="${chartRight + 9}" y="${yPosition + 4}" fill="#718198" font-size="10" font-family="monospace">${formatPrice(price)}</text>`;
  }

  const patternIndex = pattern.details?.index;
  const isCandlestickPattern = (pattern.family === 'candlestick' || pattern.patternFamily === 'candlestick');

  for (let index = 0; index < count; index += 1) {
    const candle = candles[index];
    const center = x(index);
    const bullish = candle.close >= candle.open;
    const color = bullish ? '#20c997' : '#f15468';
    const bodyTop = y(Math.max(candle.open, candle.close));
    const bodyHeight = Math.max(1.5, y(Math.min(candle.open, candle.close)) - bodyTop);
    
    // Verifica se este é o candle principal do padrão e se ele foi confirmado
    const isConfirmedCandle = isCandlestickPattern && pattern.confirmed && patternIndex !== undefined && (index + offset) === patternIndex;
    const strokeStyle = isConfirmedCandle ? 'stroke="#f97316" stroke-width="2" stroke-opacity="1"' : '';
    
    svg += `<line x1="${center}" y1="${y(candle.high)}" x2="${center}" y2="${y(candle.low)}" stroke="${color}" stroke-width="1.2" opacity="0.82"/>
      <rect x="${center - candleWidth / 2}" y="${bodyTop}" width="${candleWidth}" height="${bodyHeight}" rx="1.2" fill="${color}" ${strokeStyle}/>`;
  }

  const mapX = index => index - offset;
  for (const annotation of annotations) {
    if (annotation.type === 'zone') {
      const zoneStart = isFiniteNumber(annotation.x1) ? Math.max(0, mapX(annotation.x1)) : 0;
      const zoneEnd = isFiniteNumber(annotation.x2) ? Math.min(count - 1, mapX(annotation.x2)) : count - 1;
      if (zoneEnd < 0 || zoneStart > count - 1) continue;
      const top = Math.max(annotation.top, annotation.bottom);
      const bottom = Math.min(annotation.top, annotation.bottom);
      svg += `<rect x="${x(zoneStart)}" y="${y(top)}" width="${Math.max(3, x(zoneEnd) - x(zoneStart))}" height="${Math.max(2, y(bottom) - y(top))}" fill="${annotation.color || '#38bdf8'}" opacity="0.11" stroke="${annotation.color || '#38bdf8'}" stroke-opacity="0.35" rx="3"/>`;
    }
    if (annotation.type === 'ellipse') {
      const zoneStart = isFiniteNumber(annotation.x1) ? Math.max(0, mapX(annotation.x1)) : 0;
      const zoneEnd = isFiniteNumber(annotation.x2) ? Math.min(count - 1, mapX(annotation.x2)) : count - 1;
      if (zoneEnd >= 0 && zoneStart <= count - 1) {
        const top = Math.max(annotation.top, annotation.bottom);
        const bottom = Math.min(annotation.top, annotation.bottom);
        
        const cx = (x(zoneStart) + x(zoneEnd)) / 2;
        const cy = (y(top) + y(bottom)) / 2;
        const rx = Math.max(16, (x(zoneEnd) - x(zoneStart)) / 2 + 14);
        const ry = Math.max(20, (y(bottom) - y(top)) / 2 + 18);
        
        svg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${annotation.color || '#fbbf24'}" stroke-width="3" stroke-dasharray="${annotation.dash || ''}" filter="url(#patternShadow)" />`;
      }
    }
    if (annotation.type === 'line') {
      const clipped = clipLineToViewport(annotation, offset, count - 1);
      if (!clipped) continue;
      svg += `<line x1="${x(clipped.x1)}" y1="${y(clipped.y1)}" x2="${x(clipped.x2)}" y2="${y(clipped.y2)}" stroke="${annotation.color || '#fbbf24'}" stroke-width="${annotation.width || 2}" stroke-dasharray="${annotation.dash || ''}" opacity="0.9"/>`;
    }
    if (annotation.type === 'hline' && isFiniteNumber(annotation.price)) {
      svg += `<line x1="${PADDING.left}" y1="${y(annotation.price)}" x2="${chartRight}" y2="${y(annotation.price)}" stroke="${annotation.color || '#fbbf24'}" stroke-width="1.6" stroke-dasharray="7 4" opacity="0.9"/>`;
    }
    if (annotation.type === 'circle') {
      const localX = mapX(annotation.x);
      if (localX >= 0 && localX <= count - 1) {
        svg += `<circle cx="${x(localX)}" cy="${y(annotation.y)}" r="${annotation.r || 6}" fill="#070b12" stroke="${annotation.color || '#60a5fa'}" stroke-width="2"/>`;
      }
    }
    if (annotation.type === 'arrow') {
      const localX = mapX(annotation.x);
      if (localX < 0 || localX > count - 1) continue;
      const arrowX = x(localX);
      const endY = y(annotation.y2);
      const startY = y(annotation.y1);
      const color = annotation.color || '#38bdf8';
      svg += `<line x1="${arrowX}" y1="${startY}" x2="${arrowX}" y2="${endY}" stroke="${color}" stroke-width="2"/>
        <circle cx="${arrowX}" cy="${endY}" r="4" fill="${color}"/>`;
    }
    if (annotation.type === 'label') {
      const localX = mapX(annotation.x);
      if (localX >= 0 && localX <= count - 1) {
        const labelText = escapeSvg(annotation.text);
        const labelX = Math.min(chartRight - 88, Math.max(PADDING.left + 4, x(localX) - 42));
        const labelY = Math.max(PADDING.top + 20, y(annotation.y) - 26);
        svg += `<rect x="${labelX}" y="${labelY - 14}" width="84" height="18" rx="5" fill="#0f1726" stroke="${annotation.color || '#8492a6'}" stroke-opacity="0.45"/>
          <text x="${labelX + 42}" y="${labelY - 2}" fill="${annotation.color || '#cbd5e1'}" font-size="9" font-weight="700" text-anchor="middle">${labelText}</text>`;
      }
    }
  }

  svg += `<rect x="${panelX - 12}" y="${PADDING.top}" width="188" height="${CHART_H}" fill="#0b111d" stroke="#172234" rx="10"/>
    <text x="${panelX}" y="${PADDING.top + 25}" fill="#718198" font-size="10" font-weight="700">LEITURA DO MOTOR</text>
    <text x="${panelX}" y="${PADDING.top + 54}" fill="${directionColor}" font-size="15" font-weight="700">${direction}</text>
    <text x="${panelX}" y="${PADDING.top + 82}" fill="#718198" font-size="10" font-weight="700">CONFIANCA</text>
    <text x="${panelX}" y="${PADDING.top + 108}" fill="#ffffff" font-size="24" font-weight="700">${confidence}</text>
    <line x1="${panelX}" y1="${PADDING.top + 126}" x2="${panelX + 152}" y2="${PADDING.top + 126}" stroke="#1c293d"/>
    <text x="${panelX}" y="${PADDING.top + 151}" fill="#718198" font-size="10" font-weight="700">STATUS</text>
    <text x="${panelX}" y="${PADDING.top + 175}" fill="${state.color}" font-size="12" font-weight="700">${state.label}</text>
    <text x="${panelX}" y="${PADDING.top + 203}" fill="#b8c4d8" font-size="10" font-weight="500">${escapeSvg(state.explanation)}</text>`;

  if (isFiniteNumber(breakLevel)) {
    svg += `<text x="${panelX}" y="${PADDING.top + 278}" fill="#718198" font-size="10" font-weight="700">NIVEL DE CONFIRMACAO</text>
      <text x="${panelX}" y="${PADDING.top + 303}" fill="#60a5fa" font-size="15" font-family="monospace" font-weight="700">${formatPrice(breakLevel)}</text>`;
  }

  svg += `<text x="${PADDING.left}" y="${HEIGHT - 17}" fill="#56657c" font-size="10" font-weight="600">Linhas desenhadas a partir dos pivots detectados. Confirmacao sempre depende de candle fechado.</text>
    <text x="${WIDTH - 28}" y="${HEIGHT - 17}" fill="#56657c" text-anchor="end" font-size="10" font-weight="700">NEXUS</text>
  </svg>`;

  return svg;
}

export function svgToDataUri(svgString) {
  if (!svgString) return null;
  const base64 = Buffer.from(svgString).toString('base64');
  return `data:image/svg+xml;base64,${base64}`;
}
