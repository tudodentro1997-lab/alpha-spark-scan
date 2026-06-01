import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const REPORT_DIR = path.join(ROOT, 'audit_results', 'live_replay_binance_30d');
const CACHE_DIR = path.join(REPORT_DIR, 'cache');
const TF_MS = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000
};

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pct(value) {
  return `${num(value).toFixed(1)}%`;
}

function money(value) {
  return `${num(value).toFixed(2)} USDT`;
}

function iso(ms) {
  return Number.isFinite(num(ms)) ? new Date(num(ms)).toISOString() : '-';
}

function parseArgs(argv) {
  const args = { result: null, mode: null, top: 20 };
  for (const arg of argv) {
    if (arg.startsWith('--result=')) args.result = arg.slice('--result='.length);
    else if (arg.startsWith('--mode=')) args.mode = arg.slice('--mode='.length);
    else if (arg.startsWith('--top=')) args.top = Number(arg.slice('--top='.length));
  }
  return args;
}

function latestReplayJson() {
  const files = fs.readdirSync(REPORT_DIR)
    .filter(name => /^live_replay_binance_30d_.*\.json$/.test(name))
    .map(name => ({ name, full: path.join(REPORT_DIR, name), stat: fs.statSync(path.join(REPORT_DIR, name)) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  if (!files.length) throw new Error(`Nenhum replay JSON encontrado em ${REPORT_DIR}`);
  return files[0].full;
}

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cacheCandidates(exchangeSymbol, timeframe, windowStart, windowEnd) {
  const prefix = `${exchangeSymbol}_${timeframe}_`;
  return fs.readdirSync(CACHE_DIR)
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .map(name => {
      const match = name.match(new RegExp(`^${escapeRegex(exchangeSymbol)}_${escapeRegex(timeframe)}_(\\d+)_(\\d+)\\.json$`));
      return {
        name,
        full: path.join(CACHE_DIR, name),
        start: match ? Number(match[1]) : 0,
        end: match ? Number(match[2]) : 0,
        stat: fs.statSync(path.join(CACHE_DIR, name))
      };
    })
    .filter(item => item.start <= windowStart && item.end >= windowEnd)
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadMarketCandles(result) {
  const markets = {};
  const windowStart = num(result.window?.start);
  const windowEnd = num(result.window?.end);
  for (const symbol of result.symbols || []) {
    const display = symbol.symbol;
    const exchangeSymbol = symbol.exchangeSymbol || display.replace(/[^A-Z]/g, '');
    markets[display] = {};
    for (const timeframe of Object.keys(TF_MS)) {
      const candidates = cacheCandidates(exchangeSymbol, timeframe, windowStart, windowEnd - TF_MS['5m']);
      if (!candidates.length) {
        markets[display][timeframe] = [];
        continue;
      }
      markets[display][timeframe] = loadJson(candidates[0].full).map(normalizeCandle).sort((a, b) => a.openTime - b.openTime);
    }
  }
  return markets;
}

function normalizeCandle(candle) {
  return {
    openTime: num(candle.openTime ?? candle.time),
    open: num(candle.open),
    high: num(candle.high),
    low: num(candle.low),
    close: num(candle.close),
    volume: num(candle.volume)
  };
}

function closedUntil(candles, timeframe, timestamp, limit = 260) {
  const closeMs = TF_MS[timeframe] || 0;
  const out = candles.filter(candle => candle.openTime + closeMs <= timestamp);
  return out.slice(Math.max(0, out.length - limit));
}

function sma(values, period) {
  if (values.length < period) return null;
  return values.slice(-period).reduce((sum, value) => sum + num(value), 0) / period;
}

function emaSeries(values, period) {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  const out = [];
  let prev = values.slice(0, period).reduce((sum, value) => sum + num(value), 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    avgGain = ((avgGain * (period - 1)) + Math.max(diff, 0)) / period;
    avgLoss = ((avgLoss * (period - 1)) + Math.max(-diff, 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

function macd(values) {
  const fast = emaSeries(values, 12);
  const slow = emaSeries(values, 26);
  const line = values.map((_, index) => {
    if (!Number.isFinite(fast[index]) || !Number.isFinite(slow[index])) return null;
    return fast[index] - slow[index];
  });
  const compact = line.filter(value => Number.isFinite(value));
  const signalCompact = emaSeries(compact, 9).filter(value => Number.isFinite(value));
  if (!compact.length || !signalCompact.length) return { line: null, signal: null, hist: null, histPrev: null };
  const latestLine = compact.at(-1);
  const latestSignal = signalCompact.at(-1);
  const prevLine = compact.at(-2);
  const prevSignal = signalCompact.at(-2);
  return {
    line: latestLine,
    signal: latestSignal,
    hist: latestLine - latestSignal,
    histPrev: Number.isFinite(prevLine) && Number.isFinite(prevSignal) ? prevLine - prevSignal : null
  };
}

function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  return sma(trs, period);
}

function adx(candles, period = 14) {
  if (candles.length <= period + 2) return null;
  const plusDm = [];
  const minusDm = [];
  const tr = [];
  for (let i = 1; i < candles.length; i += 1) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(Math.max(curr.high - curr.low, Math.abs(curr.high - prev.close), Math.abs(curr.low - prev.close)));
  }
  const tr14 = sma(tr, period);
  if (!tr14) return null;
  const plus = 100 * (sma(plusDm, period) / tr14);
  const minus = 100 * (sma(minusDm, period) / tr14);
  const dx = Math.abs(plus - minus) / Math.max(plus + minus, 1e-9) * 100;
  return dx;
}

function vwap(candles) {
  if (!candles.length) return null;
  const last = candles.at(-1);
  const day = new Date(last.openTime).toISOString().slice(0, 10);
  let pv = 0;
  let vol = 0;
  for (const candle of candles) {
    if (new Date(candle.openTime).toISOString().slice(0, 10) !== day) continue;
    const typical = (candle.high + candle.low + candle.close) / 3;
    pv += typical * candle.volume;
    vol += candle.volume;
  }
  return vol > 0 ? pv / vol : null;
}

function bollingerWidth(values, period = 20) {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  const mean = slice.reduce((sum, value) => sum + value, 0) / period;
  const variance = slice.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / period;
  const sd = Math.sqrt(variance);
  return mean > 0 ? ((mean + 2 * sd) - (mean - 2 * sd)) / mean : null;
}

function candleShape(candles) {
  const c = candles.at(-1);
  if (!c) return {};
  const range = Math.max(c.high - c.low, 1e-9);
  const body = Math.abs(c.close - c.open);
  const upper = c.high - Math.max(c.close, c.open);
  const lower = Math.min(c.close, c.open) - c.low;
  return {
    bodyPct: body / range,
    upperWickPct: upper / range,
    lowerWickPct: lower / range,
    direction: c.close >= c.open ? 'bullish' : 'bearish'
  };
}

function indicatorSnapshot(candles) {
  if (!candles.length) return null;
  const closes = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);
  const ema9 = emaSeries(closes, 9).at(-1);
  const ema21 = emaSeries(closes, 21).at(-1);
  const ema50 = emaSeries(closes, 50).at(-1);
  const ema200 = emaSeries(closes, 200).at(-1);
  const last = candles.at(-1);
  const lastAtr = atr(candles, 14);
  const range20 = candles.slice(-20);
  const high20 = Math.max(...range20.map(c => c.high));
  const low20 = Math.min(...range20.map(c => c.low));
  const rangePos = high20 > low20 ? (last.close - low20) / (high20 - low20) : 0.5;
  return {
    close: last.close,
    rsi14: rsi(closes, 14),
    macd: macd(closes),
    ema9,
    ema21,
    ema50,
    ema200,
    atr14: lastAtr,
    atrPct: lastAtr && last.close > 0 ? (lastAtr / last.close) * 100 : null,
    adx14: adx(candles, 14),
    vwap: vwap(candles),
    volumeRatio20: sma(volumes, 20) ? last.volume / sma(volumes, 20) : null,
    bbWidth20: bollingerWidth(closes, 20),
    rangePos20: rangePos,
    distanceEma21Atr: lastAtr && ema21 ? (last.close - ema21) / lastAtr : null,
    distanceVwapAtr: lastAtr && vwap(candles) ? (last.close - vwap(candles)) / lastAtr : null,
    candle: candleShape(candles)
  };
}

function sideBias(snapshot) {
  if (!snapshot) return 'UNKNOWN';
  let bull = 0;
  let bear = 0;
  if (snapshot.close > snapshot.ema21) bull += 1; else bear += 1;
  if (snapshot.close > snapshot.ema50) bull += 1; else bear += 1;
  if (snapshot.ema21 > snapshot.ema50) bull += 1; else bear += 1;
  if (snapshot.macd.hist > 0) bull += 1; else bear += 1;
  if (snapshot.rsi14 > 55) bull += 1;
  if (snapshot.rsi14 < 45) bear += 1;
  if (snapshot.close > snapshot.vwap) bull += 1; else bear += 1;
  if (bull >= bear + 2) return 'BULLISH';
  if (bear >= bull + 2) return 'BEARISH';
  return 'MIXED';
}

function auditTrade(trade, markets) {
  const byTf = {};
  for (const timeframe of ['5m', '15m', '1h', '4h']) {
    byTf[timeframe] = indicatorSnapshot(closedUntil(markets[trade.symbol]?.[timeframe] || [], timeframe, num(trade.entryTimestamp), 260));
  }

  const flags = [];
  const side = trade.side;
  const s5 = byTf['5m'];
  const s15 = byTf['15m'];
  const s1h = byTf['1h'];
  const s4h = byTf['4h'];
  const setup = trade.setup || 'UNKNOWN';

  const primaryBias = sideBias(s15);
  const htfBias = sideBias(s1h);
  const macroBias = sideBias(s4h);
  const adversePrimary = side === 'LONG' ? primaryBias === 'BEARISH' : primaryBias === 'BULLISH';
  const adverseHtf = side === 'LONG' ? htfBias === 'BEARISH' || macroBias === 'BEARISH' : htfBias === 'BULLISH' || macroBias === 'BULLISH';

  if (adversePrimary) flags.push('DIRECAO_CONTRA_15M');
  if (adverseHtf) flags.push('CONTRA_HTF');
  if (s15?.adx14 != null && s15.adx14 < 18) flags.push('ADX_FRACO_CHOP');
  if (s15?.volumeRatio20 != null && s15.volumeRatio20 < 0.85) flags.push('VOLUME_FRACO');
  if (side === 'LONG' && s15?.rsi14 > 65) flags.push('LONG_RSI_ESTICADO');
  if (side === 'SHORT' && s15?.rsi14 < 35) flags.push('SHORT_RSI_SOBREVENDIDO');
  if (side === 'LONG' && s15?.rangePos20 > 0.82) flags.push('LONG_PERTO_TOPO_RANGE');
  if (side === 'SHORT' && s15?.rangePos20 < 0.18) flags.push('SHORT_PERTO_FUNDO_RANGE');
  if (side === 'LONG' && s15?.distanceEma21Atr > 1.2) flags.push('LONG_LONGE_EMA21');
  if (side === 'SHORT' && s15?.distanceEma21Atr < -1.2) flags.push('SHORT_LONGE_EMA21');
  if (side === 'LONG' && s15?.macd.hist < 0) flags.push('MACD_CONTRA_LONG');
  if (side === 'SHORT' && s15?.macd.hist > 0) flags.push('MACD_CONTRA_SHORT');
  if (s5?.candle?.bodyPct < 0.35 && s5?.volumeRatio20 < 1.1) flags.push('GATILHO_5M_FRACO');
  if (num(trade.maxFavorableR) >= 1 && num(trade.netPnl) < 0) flags.push('GESTAO_DEVOLVEU_1R');
  if (num(trade.maxFavorableR) >= 0.5 && num(trade.netPnl) < 0) flags.push('GESTAO_DEVOLVEU_0_5R');
  if (/CONTINUATION|PULLBACK/.test(setup) && (flags.includes('LONG_LONGE_EMA21') || flags.includes('SHORT_LONGE_EMA21'))) flags.push('CONTINUACAO_ENTRADA_ESTICADA');
  if (String(trade.reason || '').includes('TARGET_ZONE_RR_TOO_LOW')) flags.push('RR_BAIXO_DESDE_ORIGEM');

  let mainError = 'LEITURA_MISTA';
  if (flags.includes('DIRECAO_CONTRA_15M') || flags.includes('CONTRA_HTF')) mainError = 'ERRO_DIRECAO_CONTEXTO';
  else if (flags.includes('LONG_PERTO_TOPO_RANGE') || flags.includes('SHORT_PERTO_FUNDO_RANGE') || flags.includes('CONTINUACAO_ENTRADA_ESTICADA')) mainError = 'ERRO_TIMING_ENTRADA_TARDE';
  else if (flags.includes('ADX_FRACO_CHOP') || flags.includes('VOLUME_FRACO') || flags.includes('GATILHO_5M_FRACO')) mainError = 'ERRO_FILTRO_MERCADO_FRACO';
  else if (flags.includes('GESTAO_DEVOLVEU_1R') || flags.includes('GESTAO_DEVOLVEU_0_5R')) mainError = 'ERRO_GESTAO_SAIDA';
  else if (flags.includes('RR_BAIXO_DESDE_ORIGEM')) mainError = 'ERRO_RISCO_RETORNO';

  return {
    id: trade.id,
    mode: trade.mode,
    symbol: trade.symbol,
    timestamp: trade.entryTimestamp,
    side,
    setup,
    entry: trade.entry,
    closeReason: trade.closeReason,
    netPnl: trade.netPnl,
    resultR: trade.resultR,
    maxFavorableR: trade.maxFavorableR,
    maxAdverseR: trade.maxAdverseR,
    score: trade.analysisSnapshot?.score,
    reason: trade.reason,
    primaryBias,
    htfBias,
    macroBias,
    mainError,
    flags,
    indicators: {
      '5m': pickIndicators(byTf['5m']),
      '15m': pickIndicators(byTf['15m']),
      '1h': pickIndicators(byTf['1h']),
      '4h': pickIndicators(byTf['4h'])
    }
  };
}

function pickIndicators(snapshot) {
  if (!snapshot) return null;
  return {
    close: round(snapshot.close),
    rsi14: round(snapshot.rsi14),
    macdHist: round(snapshot.macd.hist, 6),
    macdHistPrev: round(snapshot.macd.histPrev, 6),
    ema21: round(snapshot.ema21),
    ema50: round(snapshot.ema50),
    ema200: round(snapshot.ema200),
    adx14: round(snapshot.adx14),
    atrPct: round(snapshot.atrPct),
    vwap: round(snapshot.vwap),
    volumeRatio20: round(snapshot.volumeRatio20),
    rangePos20: round(snapshot.rangePos20),
    distanceEma21Atr: round(snapshot.distanceEma21Atr),
    candleBodyPct: round(snapshot.candle.bodyPct),
    candleDirection: snapshot.candle.direction
  };
}

function round(value, digits = 4) {
  if (!Number.isFinite(num(value, NaN))) return null;
  const factor = 10 ** digits;
  return Math.round(num(value) * factor) / factor;
}

function groupCount(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}

function groupPnl(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return [...map.entries()].map(([key, group]) => ({
    key,
    losses: group.length,
    avgR: group.reduce((sum, item) => sum + num(item.resultR), 0) / group.length,
    avgMfe: group.reduce((sum, item) => sum + num(item.maxFavorableR), 0) / group.length,
    avgMae: group.reduce((sum, item) => sum + num(item.maxAdverseR), 0) / group.length,
    pnl: group.reduce((sum, item) => sum + num(item.netPnl), 0)
  })).sort((a, b) => a.pnl - b.pnl);
}

function buildMarkdown({ result, resultPath, audits, top }) {
  const lines = [];
  lines.push(`# Auditoria grafica dos losses - Nexus`);
  lines.push('');
  lines.push(`Base: ${path.basename(resultPath)}`);
  lines.push(`Janela: ${result.window?.startIso} ate ${result.window?.endIso}`);
  lines.push(`Anti-lookahead do replay: ${result.lookaheadFailures === 0 ? 'PASS' : 'FAIL'} (${result.lookaheadFailures || 0})`);
  lines.push('');

  const allLosses = audits;
  lines.push(`## Diagnostico geral`);
  lines.push('');
  lines.push(`Foram auditados ${allLosses.length} trades perdedores. A leitura mais importante: o erro principal nao foi um unico indicador. O padrao dominante foi combinacao de timing ruim, contexto fraco e gestao que deixou trades favoraveis voltarem para loss.`);
  lines.push('');
  addTable(lines, ['Erro principal', 'Losses'], groupCount(allLosses, item => item.mainError).map(row => [row.key, row.count]));
  lines.push('');
  lines.push(`## Flags mais frequentes nos losses`);
  lines.push('');
  const flagRows = groupCount(allLosses.flatMap(item => item.flags), item => item).slice(0, 15).map(row => [row.key, row.count]);
  addTable(lines, ['Flag', 'Ocorrencias'], flagRows);
  lines.push('');

  lines.push(`## Losses por setup`);
  lines.push('');
  addTable(lines, ['Setup', 'Losses', 'Avg R', 'Avg MFE', 'Avg MAE', 'PnL'], groupPnl(allLosses, item => item.setup).map(row => [
    row.key,
    row.losses,
    row.avgR.toFixed(2),
    row.avgMfe.toFixed(2),
    row.avgMae.toFixed(2),
    money(row.pnl)
  ]));
  lines.push('');

  lines.push(`## Losses por ativo`);
  lines.push('');
  addTable(lines, ['Ativo', 'Losses', 'Avg R', 'Avg MFE', 'Avg MAE', 'PnL'], groupPnl(allLosses, item => item.symbol).map(row => [
    row.key,
    row.losses,
    row.avgR.toFixed(2),
    row.avgMfe.toFixed(2),
    row.avgMae.toFixed(2),
    money(row.pnl)
  ]));
  lines.push('');

  lines.push(`## Indicadores que estavam contra a entrada`);
  lines.push('');
  const indicatorRows = [
    ['15m contra a direcao', allLosses.filter(item => item.flags.includes('DIRECAO_CONTRA_15M')).length],
    ['HTF contra', allLosses.filter(item => item.flags.includes('CONTRA_HTF')).length],
    ['MACD contra', allLosses.filter(item => item.flags.includes('MACD_CONTRA_LONG') || item.flags.includes('MACD_CONTRA_SHORT')).length],
    ['ADX fraco/chop', allLosses.filter(item => item.flags.includes('ADX_FRACO_CHOP')).length],
    ['Volume fraco', allLosses.filter(item => item.flags.includes('VOLUME_FRACO')).length],
    ['Entrada esticada/perto da borda', allLosses.filter(item => item.flags.includes('LONG_PERTO_TOPO_RANGE') || item.flags.includes('SHORT_PERTO_FUNDO_RANGE') || item.flags.includes('CONTINUACAO_ENTRADA_ESTICADA')).length],
    ['Andou >= +1R e virou loss', allLosses.filter(item => item.flags.includes('GESTAO_DEVOLVEU_1R')).length],
    ['Andou >= +0.5R e virou loss', allLosses.filter(item => item.flags.includes('GESTAO_DEVOLVEU_0_5R')).length]
  ].map(([label, count]) => [label, count, pct((count / Math.max(allLosses.length, 1)) * 100)]);
  addTable(lines, ['Condicao', 'Losses', '% dos losses'], indicatorRows);
  lines.push('');

  lines.push(`## Piores exemplos`);
  lines.push('');
  const examples = [...allLosses]
    .sort((a, b) => num(a.resultR) - num(b.resultR))
    .slice(0, top)
    .map(item => [
      item.symbol,
      iso(item.timestamp),
      item.side,
      item.setup,
      num(item.resultR).toFixed(2),
      num(item.maxFavorableR).toFixed(2),
      `${item.primaryBias}/${item.htfBias}/${item.macroBias}`,
      item.mainError,
      item.flags.slice(0, 4).join(', ')
    ]);
  addTable(lines, ['Ativo', 'Entrada', 'Lado', 'Setup', 'R', 'MFE R', 'Bias 15m/1h/4h', 'Erro', 'Flags'], examples);
  lines.push('');

  lines.push(`## Leitura operacional`);
  lines.push('');
  lines.push(`1. Continuacao e pullback foram os maiores destruidores porque muitas entradas ocorreram com candle ja esticado, volume fraco ou sem gatilho 5m limpo.`);
  lines.push(`2. Varios trades perdedores tiveram MFE positivo relevante. Isso indica que parte do prejuizo veio de gestao: o Nexus acertou alguma direcao inicial, mas nao protegeu lucro ou deixou o setup voltar ate stop.`);
  lines.push(`3. Quando 15m/1h/4h estavam mistos ou contra, o score ainda permitiu scout em setups que deveriam ficar apenas em observacao.`);
  lines.push(`4. ADX baixo e volume fraco aparecem como sintomas de entrada em mercado sem deslocamento real. Isso bate com losses de pullback em range/chop.`);
  lines.push(`5. O breakdown foi melhor no replay porque tinha confirmacao direcional mais objetiva. Ja pullback/continuation exigem micro trigger mais preciso, senao viram compra/venda no meio do ruido.`);
  lines.push('');

  lines.push(`## Correcoes recomendadas`);
  lines.push('');
  lines.push(`- Separar score de entrada de score de leitura: leitura boa pode virar radar, mas entrada so com micro trigger limpo.`);
  lines.push(`- Em continuacao/pullback, bloquear scout se 15m estiver perto da borda do range e o 5m nao tiver candle de deslocamento com volume.`);
  lines.push(`- Se MFE >= 0.7R em scout, reduzir risco automaticamente: parcial, stop tecnico menor ou BE parcial, sem matar o runner cedo demais.`);
  lines.push(`- Penalizar mais MACD contra + volume fraco quando o setup for continuation/pullback.`);
  lines.push(`- Nao tratar pullback como executavel quando ADX 15m estiver fraco e HTF estiver misto; manter em watchlist.`);
  lines.push(`- Para reversao, exigir sweep/reclaim/CHOCH; para continuacao, exigir value hold + displacement; para breakout/breakdown, exigir aceite fora da zona.`);
  lines.push('');

  return lines.join('\n');
}

function addTable(lines, headers, rows) {
  lines.push(`| ${headers.join(' |')} |`);
  lines.push(`| ${headers.map(() => '---').join(' |')} |`);
  for (const row of rows) {
    lines.push(`| ${row.map(cell => String(cell ?? '-').replace(/\|/g, '/')).join(' |')} |`);
  }
}

const args = parseArgs(process.argv.slice(2));
const resultPath = args.result ? path.resolve(args.result) : latestReplayJson();
const result = loadJson(resultPath);
const markets = loadMarketCandles(result);
const modes = (result.modes || []).filter(mode => !args.mode || mode.key === args.mode || mode.label === args.mode);
const lossTrades = modes.flatMap(mode => (mode.trades || []).filter(trade => num(trade.netPnl) < 0));
const audits = lossTrades.map(trade => auditTrade(trade, markets));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outJson = path.join(REPORT_DIR, `loss_chart_audit_${stamp}.json`);
const outMd = path.join(REPORT_DIR, `loss_chart_audit_${stamp}.md`);
const payload = {
  generatedAt: new Date().toISOString(),
  resultPath,
  window: result.window,
  lookaheadFailures: result.lookaheadFailures,
  lossesAudited: audits.length,
  audits
};
fs.writeFileSync(outJson, JSON.stringify(payload, null, 2));
fs.writeFileSync(outMd, buildMarkdown({ result, resultPath, audits, top: args.top }));

console.log(`LOSS_AUDIT_JSON=${outJson}`);
console.log(`LOSS_AUDIT_MD=${outMd}`);
console.log(`LOSSES_AUDITED=${audits.length}`);
for (const row of groupCount(audits, item => item.mainError)) {
  console.log(`${row.key}: ${row.count}`);
}
