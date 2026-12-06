const observationCandles = new WeakMap();
const radarObservationArtifacts = new WeakSet();

const WIDTH = 1080;
const HEIGHT = 1300;
const PADDING = { top: 100, right: 390, bottom: 55, left: 118 };
const CHART_WIDTH = WIDTH - PADDING.left - PADDING.right;
const CHART_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;
const IMPERATIVE_EXECUTION_ACTION = /\b(?:executar agora|entre agora|abrir ordem|compre agora|venda agora|entrada liberada|execute now|enter now|open order|buy now|sell now|entry allowed|entry enabled)\b/i;

export const normalizeRadarDetailList = value => Array.isArray(value) ? value : value == null ? [] : [value];

function escapeSvg(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function validCandles(klines) {
  if (!Array.isArray(klines) || klines.length < 10) return null;
  const candles = klines.slice(-56).map(candle => ({
    open: Number(candle?.open),
    high: Number(candle?.high),
    low: Number(candle?.low),
    close: Number(candle?.close)
  }));
  if (candles.length < 10 || candles.some(candle =>
    ![candle.open, candle.high, candle.low, candle.close].every(value => Number.isFinite(value) && value > 0) ||
    candle.high < Math.max(candle.open, candle.close, candle.low) ||
    candle.low > Math.min(candle.open, candle.close, candle.high)
  )) return null;
  return candles;
}

function wrapText(value, maxLength, maxLines = 3) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean)
    .map(word => word.length > maxLength ? `${word.slice(0, maxLength - 3)}...` : word);
  if (!words.length) return ['N/D'];
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxLength && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const bounded = lines.slice(0, maxLines);
  bounded[maxLines - 1] = `${bounded[maxLines - 1].slice(0, maxLength - 3)}...`;
  return bounded;
}

function normalizedDirection(value) {
  const direction = String(value || '').toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : null;
}

function chartPrice(value) {
  const parsed = Number(value);
  const decimals = parsed >= 100 ? 1 : parsed >= 1 ? 4 : 8;
  return parsed.toLocaleString('pt-BR', { useGrouping: true, maximumFractionDigits: decimals });
}

function safeObservationAction(value) {
  const action = String(value || '').replace(/\s+/g, ' ').trim();
  if (IMPERATIVE_EXECUTION_ACTION.test(action)) {
    return 'Aguardar aviso separado de entrada liberada pelo plano oficial.';
  }
  return action || 'Aguardar nova confirmação do Radar.';
}

function setupLabel(value) {
  const setup = String(value || '').toUpperCase();
  if (/PULLBACK|RETEST/.test(setup)) return 'Pullback';
  if (/REVERS|SWEEP/.test(setup)) return 'Reversão';
  if (/CONTINU|TREND/.test(setup)) return 'Continuação';
  if (/BREAKOUT|BREAK/.test(setup)) return 'Rompimento';
  if (/COMPRESS|SQUEEZE/.test(setup)) return 'Compressão';
  if (/OTHER|OTHERS|UNKNOWN|GENERIC/.test(setup)) return 'Outro tipo (sem classificação)';
  return value ? String(value).slice(0, 42) : 'Em identificacao';
}

function detailText(item) {
  if (item && typeof item === 'object') return String(item.label || item.reason || item.code || '').trim();
  return String(item || '').trim();
}

function timeframeSummary(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const names = [['m5', '5m'], ['m15', '15m'], ['h1', '1h'], ['h4', '4h'], ['daily', '1d'], ['weekly', '1w']];
  return names
    .filter(([key]) => typeof value[key] === 'string' && value[key].trim())
    .map(([key, label]) => `${label}: ${value[key]}`)
    .join(' | ');
}

function renderLines(lines, x, startY, color, fontSize = 15, lineHeight = 21) {
  return lines.map((line, index) =>
    `<text x="${x}" y="${startY + index * lineHeight}" fill="${color}" font-size="${fontSize}">${escapeSvg(line)}</text>`
  ).join('');
}

export function registerRadarObservationCandles(analysis, klines) {
  if (analysis && typeof analysis === 'object' && Array.isArray(klines)) {
    observationCandles.set(analysis, {
      klines: klines.slice(-56),
      validUntil: Number(analysis.validUntil) || null
    });
  }
  return analysis;
}

function generateRadarObservationSvgForAnalysis(analysis, details = {}) {
  const snapshot = observationCandles.get(analysis);
  if (!snapshot || (snapshot.validUntil && Date.now() > snapshot.validUntil)) return null;
  return generateRadarObservationSvg({ ...details, klines: snapshot.klines });
}

export function createRadarObservationChartForAnalysis(analysis, details = {}) {
  const content = generateRadarObservationSvgForAnalysis(analysis, details);
  if (!content) return null;
  const artifact = Object.freeze({ mimeType: 'image/svg+xml', content });
  radarObservationArtifacts.add(artifact);
  return artifact;
}

export function isRadarObservationChartArtifact(artifact) {
  return Boolean(artifact && typeof artifact === 'object' && radarObservationArtifacts.has(artifact));
}

export function generateRadarObservationSvg({
  symbol,
  marketType,
  exchange,
  timeframe,
  direction,
  observedPrice,
  observedAt,
  score,
  qualityScore,
  change24h,
  volume24h,
  openInterest,
  timeframeConsensus,
  setupType,
  stateLabel,
  nextAction,
  reasons = [],
  blockers = [],
  invalidationPrice,
  regime,
  klines = []
} = {}) {
  const candles = validCandles(klines);
  const normalized = normalizedDirection(direction);
  if (!candles || !normalized) return null;
  const reasonList = Array.isArray(reasons) ? reasons.filter(Boolean).slice(0, 5) : [];
  const blockerList = Array.isArray(blockers) ? blockers.filter(Boolean).slice(0, 5) : [];

  const highs = candles.map(candle => candle.high);
  const lows = candles.map(candle => candle.low);
  const rawMax = Math.max(...highs);
  const rawMin = Math.min(...lows);
  const padding = Math.max((rawMax - rawMin) * 0.12, rawMax * 0.001);
  const priceMax = rawMax + padding;
  const priceMin = Math.max(Number.EPSILON, rawMin - padding);
  const priceRange = priceMax - priceMin || 1;
  if (![priceMax, priceMin, priceRange].every(Number.isFinite) || priceRange <= 0) return null;
  const futureWidth = CHART_WIDTH * 0.2;
  const candleWidth = Math.max(3, Math.min(10, (CHART_WIDTH - futureWidth) / candles.length * 0.62));
  const x = index => PADDING.left + (index / Math.max(1, candles.length - 1)) * (CHART_WIDTH - futureWidth);
  const y = price => PADDING.top + (1 - (price - priceMin) / priceRange) * CHART_HEIGHT;
  const directionColor = normalized === 'LONG' ? '#20c997' : '#ff6675';
  const lastCandle = candles.at(-1);
  const averageRange = candles.slice(-14).reduce((sum, candle) => sum + candle.high - candle.low, 0) / Math.min(14, candles.length);
  const arrowX1 = x(candles.length - 1) + candleWidth;
  const arrowX2 = PADDING.left + CHART_WIDTH - 16;
  const arrowY1 = y(lastCandle.close);
  const projectedY = arrowY1 + (normalized === 'LONG' ? -1 : 1) * Math.max(14, Math.min(CHART_HEIGHT * 0.28, (averageRange / priceRange) * CHART_HEIGHT * 1.3));
  const arrowY2 = Math.max(PADDING.top + 14, Math.min(PADDING.top + CHART_HEIGHT - 14, projectedY));
  const panelX = PADDING.left + CHART_WIDTH + 24;
  const panelTextX = panelX + 18;
  const numericObservedAt = Number(observedAt);
  const observedAtTimestamp = Number.isFinite(numericObservedAt) ? numericObservedAt : Date.parse(observedAt);
  const observedAtDate = new Date(observedAtTimestamp);
  const observedAtLabel = Number.isFinite(observedAtTimestamp) && observedAtTimestamp > 0 && Number.isFinite(observedAtDate.getTime())
    ? `${new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(observedAtDate)} BRT`
    : 'horário da análise indisponível';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Gráfico observacional do Radar">
    <defs>
      <linearGradient id="radarHeader" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#101a2a"/><stop offset="100%" stop-color="#090f19"/></linearGradient>
      <marker id="arrowHead" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${directionColor}"/></marker>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="#070b12"/>
    <rect width="${WIDTH}" height="76" fill="url(#radarHeader)"/>
    <line x1="0" y1="76" x2="${WIDTH}" y2="76" stroke="#1a2638"/>
    <text x="30" y="34" fill="#fff" font-size="21" font-weight="700">${escapeSvg(symbol || 'Ativo')}</text>
    <text x="30" y="58" fill="#93a1b5" font-size="12">${escapeSvg(String(exchange || 'mercado').toUpperCase())} | ${escapeSvg(String(marketType || 'N/D').toUpperCase())} | ${escapeSvg(String(timeframe || 'N/D').toUpperCase())} | ${escapeSvg(observedAtLabel)}</text>
    <rect x="${WIDTH - 255}" y="18" width="220" height="40" rx="7" fill="${directionColor}" fill-opacity="0.1" stroke="${directionColor}" stroke-opacity="0.55"/>
    <text x="${WIDTH - 145}" y="43" fill="${directionColor}" text-anchor="middle" font-size="14" font-weight="700">VIÉS OBSERVADO: ${normalized}</text>
    <rect x="${PADDING.left}" y="${PADDING.top}" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#080d16" stroke="#172234" rx="8"/>`;

  for (let index = 0; index <= 5; index += 1) {
    const gridY = PADDING.top + CHART_HEIGHT * index / 5;
    const gridPrice = priceMax - (priceRange * index / 5);
    svg += `<line x1="${PADDING.left}" y1="${gridY}" x2="${PADDING.left + CHART_WIDTH}" y2="${gridY}" stroke="#142033" stroke-dasharray="3 6"/>
      <text x="${PADDING.left - 7}" y="${gridY + 4}" fill="#718198" text-anchor="end" font-family="monospace" font-size="10">${chartPrice(gridPrice)}</text>`;
  }

  candles.forEach((candle, index) => {
    const centerX = x(index);
    const bullish = candle.close >= candle.open;
    const color = bullish ? '#20c997' : '#f15468';
    const bodyTop = y(Math.max(candle.open, candle.close));
    const bodyHeight = Math.max(1.5, y(Math.min(candle.open, candle.close)) - bodyTop);
    svg += `<line x1="${centerX}" y1="${y(candle.high)}" x2="${centerX}" y2="${y(candle.low)}" stroke="${color}" stroke-width="1.4" opacity="0.9"/>
      <rect x="${centerX - candleWidth / 2}" y="${bodyTop}" width="${candleWidth}" height="${bodyHeight}" fill="${color}" rx="1"/>`;
  });

  svg += `<line x1="${arrowX1}" y1="${arrowY1}" x2="${arrowX2}" y2="${arrowY2}" stroke="${directionColor}" stroke-width="3" stroke-dasharray="8 7" marker-end="url(#arrowHead)" opacity="0.92"/>
    <text x="${PADDING.left + 12}" y="${HEIGHT - 24}" fill="#7789a5" font-size="11">Candles fechados · seta direcional ilustrativa, sem alvo ou gatilho</text>
    <rect x="${panelX}" y="${PADDING.top}" width="${WIDTH - panelX - 28}" height="${CHART_HEIGHT}" fill="#0b111d" stroke="#172234" rx="8"/>`;

  let rowY = PADDING.top + 28;
  const panelWidth = WIDTH - panelX - 64;
  const addField = (label, value, valueColor = '#dce4ef', maxLines = 2) => {
    svg += `<text x="${panelTextX}" y="${rowY}" fill="#7789a5" font-size="10" font-weight="700">${escapeSvg(label.toUpperCase())}</text>`;
    const lines = wrapText(value || 'N/D', Math.max(24, Math.floor(panelWidth / 8)), maxLines);
    svg += renderLines(lines, panelTextX, rowY + 22, valueColor, 14, 19);
    rowY += 34 + lines.length * 19;
  };

  addField('Cenário observado', normalized === 'LONG' ? 'Possível pressão de alta' : 'Possível pressão de baixa', directionColor, 1);
  addField('Tipo de trade', setupLabel(setupType), '#dce4ef', 1);
  addField('Preço observado', Number.isFinite(Number(observedPrice)) && Number(observedPrice) > 0 ? String(observedPrice) : 'N/D', '#fff', 1);
  if (score != null && Number.isFinite(Number(score))) addField('Pontuação do Radar', `${Math.round(Number(score))}/100 · priorização, não probabilidade`, '#f2c66d', 2);
  if (qualityScore != null && Number.isFinite(Number(qualityScore))) addField('Qualidade do contexto', `${Math.round(Number(qualityScore))}/100`, '#dce4ef', 1);
  if (change24h != null && Number.isFinite(Number(change24h))) addField('Variação informada em 24h', `${Number(change24h) > 0 ? '+' : ''}${Number(change24h).toFixed(2)}%`, '#dce4ef', 1);
  if (volume24h != null && Number.isFinite(Number(volume24h)) && Number(volume24h) > 0) {
    addField('Volume 24h (moeda de cotação)', Number(volume24h).toLocaleString('pt-BR', { maximumFractionDigits: 2 }), '#dce4ef', 1);
  }
  if (openInterest != null && Number.isFinite(Number(openInterest)) && Number(openInterest) > 0) {
    addField('Interesse em aberto (OI)', chartPrice(openInterest), '#dce4ef', 1);
  }
  const consensus = timeframeSummary(timeframeConsensus);
  if (consensus) addField('Confluência entre períodos', consensus, '#dce4ef', 3);
  if (regime) addField('Contexto de mercado', regime, '#dce4ef', 2);
  if (stateLabel) addField('Estado', stateLabel, '#dce4ef', 1);
  addField('O que aguardar', safeObservationAction(nextAction), '#fff', 3);
  if (reasonList.length) addField('Fatores observados', reasonList.slice(0, 2).map(detailText).filter(Boolean).join(' / '), '#b8c5d8', 2);
  if (blockerList.length) addField('Pendencias', blockerList.slice(0, 2).map(detailText).filter(Boolean).join(' / '), '#f0b1a9', 2);
  if (invalidationPrice != null && Number.isFinite(Number(invalidationPrice)) && Number(invalidationPrice) > 0) {
    addField('Invalida a hipótese (não é stop)', chartPrice(invalidationPrice), '#f0b1a9', 1);
  }

  svg += `<text x="${panelTextX}" y="${PADDING.top + CHART_HEIGHT - 16}" fill="#f0b1a9" font-size="10" font-weight="700">OBSERVAÇÃO, NÃO É ENTRADA</text>
    <text x="${WIDTH - 28}" y="${HEIGHT - 24}" fill="#52627a" text-anchor="end" font-size="10" font-weight="700">ANDROS</text>
  </svg>`;
  return svg;
}
