/**
 * ══════════════════════════════════════════════════════════════════
 *  ALPHA SPARK — BACKTEST INTELIGENTE  (script standalone)
 *  Executa no terminal:  node backtest.mjs
 *  Sem modificar nenhum arquivo do app.
 *
 *  Reutiliza o motor real de análise via import direto dos módulos.
 *  Anti-lookahead garantido via Sliding Window.
 *  Dois testes: Conservador (score ≥ 8.0) e Expandido (score ≥ 6.0).
 *  Capital com parciais reais: 25% TP1 · 50% TP2 · 25% TP3.
 * ══════════════════════════════════════════════════════════════════
 */

// ─── Imports do motor de análise existente ───────────────────────
import fetch from 'node-fetch';
import fs from 'fs';
import * as indicators  from './backend/src/services/analysis/indicators.js';
import * as smartMoney  from './backend/src/services/analysis/smartMoney.js';
import { detectReversal } from './backend/src/services/analysis/reversalDetector.js';
import { getMultiTFReversalConfluence } from './backend/src/services/analysis/multiTFConfluence.js';
import { institutionalConfluence } from './backend/src/services/analysis/institutionalConfluence.js';
import { institutionalShortConfluence } from './backend/src/services/analysis/institutionalShortConfluence.js';

// ─── Configuração ────────────────────────────────────────────────
const BINANCE_BASE  = 'https://api.binance.com/api/v3/klines';
const WARMUP        = 200;
const MAX_HOLD      = 24;           // candles antes de expirar trade
const CAPITAL_INIT  = 100;          // R$ inicial
const RISK_PCT      = 0.01;         // 1% por trade
// Períodos de teste
const START_2024_FULL = new Date('2024-01-01T00:00:00Z').getTime();
const END_2024_FULL   = new Date('2024-12-31T23:59:59Z').getTime();
const START_2025_FULL = new Date('2025-01-01T00:00:00Z').getTime();
const END_2025_FULL   = new Date('2025-12-31T23:59:59Z').getTime();
const START_2026      = new Date('2026-01-01T00:00:00Z').getTime();

// Taxa de estresse brutal (slippage alto + fees)
const TAXA         = 0.002; 
const MAX_PARALLEL = 3; 

// Ontem (fallback para 2026)
const YESTERDAY = new Date();
YESTERDAY.setUTCHours(0,0,0,0);
YESTERDAY.setDate(YESTERDAY.getDate() - 1);
const END_NOW = YESTERDAY.getTime();

// ─── Seleção de ativos com seed ──────────────────────────────────
const ALTCOINS = [
  'SOL','BNB','XRP','ADA','AVAX','LTC','DOT','LINK','POL',
  'NEAR','APT','ARB','OP','INJ','ATOM'
];
const MEMECOINS = ['DOGE','SHIB','PEPE','FLOKI','BONK','WIF','NOT'];

function seededRandom(seed) {
  // Mulberry32
  let s = seed >>> 0;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

function selectAssets() {
  return ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT'];
}

// ─── Fetch candles da Binance ─────────────────────────────────────
async function fetchKlines(symbol, startMs, endMs) {
  const candles = [];
  let cursor = startMs;
  process.stdout.write(`  ↓ ${symbol} `);

  while (cursor < endMs) {
    const url = `${BINANCE_BASE}?symbol=${symbol}&interval=1h&startTime=${cursor}&endTime=${endMs}&limit=1000`;
    const res  = await fetch(url);
    if (!res.ok) throw new Error(`Binance HTTP ${res.status} para ${symbol}`);
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;

    for (const d of data) {
      candles.push({
        time:   d[0],
        open:   parseFloat(d[1]),
        high:   parseFloat(d[2]),
        low:    parseFloat(d[3]),
        close:  parseFloat(d[4]),
        volume: parseFloat(d[5]),
      });
    }

    cursor = data[data.length - 1][6] + 1; // closeTime + 1ms
    if (data.length < 1000) break;
    process.stdout.write('.');
  }
  console.log(` ${candles.length} candles`);
  return candles;
}

// ─── Resample 1H → 4H e 1H → 1D ────────────────────────────────
function resample(candles1h, n) {
  const result = [];
  for (let i = 0; i + n <= candles1h.length; i += n) {
    const slice = candles1h.slice(i, i + n);
    result.push({
      time:   slice[0].time,
      open:   slice[0].open,
      high:   Math.max(...slice.map(c => c.high)),
      low:    Math.min(...slice.map(c => c.low)),
      close:  slice[slice.length-1].close,
      volume: slice.reduce((s,c) => s+c.volume, 0),
    });
  }
  return result;
}

// ─── Motor de análise (reutiliza o código real) ──────────────────
function analyzeWindow(janela) {
  if (janela.length < WARMUP) return null;

  // safeSlice: exclui o candle atual (anti-repainting)
  const closed = janela.slice(0, -1);
  if (closed.length < 50) return null;

  // Resample para HTF (derivados do mesmo slice → sem lookahead)
  const closed4h = resample(closed, 4);
  const closed1d = resample(closed, 24);

  // ── Indicadores ──────────────────────────────────────────────
  const closes    = closed.map(k => k.close);
  const rsiLast   = indicators.calcRSI(closes);
  const adxData   = indicators.calcADX(closed);
  const macdData  = indicators.calcMACD(closes);
  const rsiArr    = indicators.calcRSI(closes, 14, true);
  const macdArrs  = indicators.calcMACD(closes, true);
  const atrArr    = indicators.calcATR(closed, 14, true);
  const obvData   = indicators.calcOBV(closed);
  const stochArr  = indicators.calcStochRSI(closes);
  const bbArrs    = indicators.calcBollingerBands(closes, 20, true);
  const atrLast   = indicators.calcATR(closed, 14, false);

  if (!rsiLast || !macdData || !atrLast) return null;

  // ── Stages ───────────────────────────────────────────────────
  const stage1_1h = smartMoney.detectStructure(closed,   '1h');
  const stage1_4h = smartMoney.detectStructure(closed4h, '4h');
  const stage1_1d = smartMoney.detectStructure(closed1d, '1d');

  const FALLBACK_S2 = (p, m=1.05) => ({
    liquidityZones: [], stopHuntDetected: false,
    nearestLiquidityAbove: p*m, nearestLiquidityBelow: p*(2-m),
  });
  const currentPrice = closed[closed.length-1].close;

  const stage2_1h = smartMoney.detectLiquidity(closed)   || FALLBACK_S2(currentPrice, 1.02);
  const stage2_4h = smartMoney.detectLiquidity(closed4h) || FALLBACK_S2(currentPrice, 1.05);
  const stage2_1d = smartMoney.detectLiquidity(closed1d) || FALLBACK_S2(currentPrice, 1.10);

  const stage3 = smartMoney.detectSmartMoneyZones(closed) || { orderBlocks:[], fairValueGaps:[] };

  // ticker mock (sem derivativos no backtest)
  const tickerMock = { lastPrice: currentPrice, quoteVolume: 0, priceChangePercent: 0, high: 0, low: 0 };
  const stage4 = smartMoney.detectDerivativesAndVolume(closed, tickerMock, null);
  const stage5 = smartMoney.detectPatterns(closed, stage1_1h, '1h');

  const stage6 = detectReversal([], [], closed, closed4h, {
    rsi:            rsiArr,
    macdHistogram:  macdArrs?.histogram,
    atr:            atrArr,
    obv:            obvData?.values,
    stochRsi:       stochArr,
    bollingerBands: bbArrs,
  });

  const htfBias      = { stage1_4h, stage1_1d };
  const mtfConfluence = getMultiTFReversalConfluence([], [], closed, closed4h, closed1d);

  const inst = institutionalConfluence({
    candles: closed,
    oiData: [], // Mock OI
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const instShort = institutionalShortConfluence({
    candles: closed,
    oiData: [], // Mock OI
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const stages       = { 
    stage1: stage1_1h, stage1_4h, stage1_1d, 
    stage2: stage2_1h, stage3, stage4, stage5, stage6, 
    institutional: inst, 
    institutionalShort: instShort,
    adx: adxData 
  };

  const score = smartMoney.calculateFinalScore(stages, closed, htfBias, macdData, mtfConfluence);

  const aiResult = smartMoney.getAiSignal(
    closed, stage2_1h, stage2_4h, stage2_1d,
    score, stages, '1h', macdData
  );

  const signalType = aiResult.signal;
  const lastCandle = closed[closed.length - 1];

  // ── 🧠 FILTRO DE RANGE (ADX) ────────────────
  if (adxData.adx < 20) return null; 

  // ── 🧠 LIQUIDITY SWEEP (CAPTURAR LIQUIDEZ) ──
  const lookback = 15;
  const recent = closed.slice(-lookback, -1); 
  const prevHigh = Math.max(...recent.map(c => c.high));
  const prevLow  = Math.min(...recent.map(c => c.low));
  
  let hasSweep = false;
  if (signalType === 'LONG') {
    hasSweep = lastCandle.low < prevLow;
  } else {
    hasSweep = lastCandle.high > prevHigh;
  }

  if (!hasSweep) return null;

  // ── 🧠 PREMIUM / DISCOUNT (FIBO 50%) ───────
  const fibLookback = 50;
  const fibRecent   = closed.slice(-fibLookback);
  const rangeHigh   = Math.max(...fibRecent.map(c => c.high));
  const rangeLow    = Math.min(...fibRecent.map(c => c.low));
  const midpoint    = (rangeHigh + rangeLow) / 2;

  if (signalType === 'LONG' && lastCandle.close > midpoint) return null; // Muito caro
  if (signalType === 'SHORT' && lastCandle.close < midpoint) return null; // Muito barato

  // ── 🧠 CONFIRMAÇÃO DE COR (MOMENTUM) ───────
  const isBullish = lastCandle.close > lastCandle.open;
  const isBearish = lastCandle.close < lastCandle.open;
  
  if (signalType === 'LONG' && !isBullish) return null;
  if (signalType === 'SHORT' && !isBearish) return null;

  // ── 🧠 EXAUSTÃO QUALIFICADA ─────────────────
  const bodySize   = Math.abs(lastCandle.close - lastCandle.open);
  const wickSize   = (signalType === 'LONG') 
    ? (lastCandle.open - lastCandle.low)   // pavio inferior
    : (lastCandle.high - lastCandle.open); // pavio superior
  
  const hasWickRejection = wickSize > bodySize * 1.5;
  const isRSIDeep = (signalType === 'LONG') ? rsiLast < 35 : rsiLast > 65;
  
  // Confirmação de exaustão (mínimo uma)
  let exhausted = false;
  if (isRSIDeep) exhausted = true;
  if (hasWickRejection && stages.stage4.volumeConfirmed) exhausted = true;
  if (stages.stage6.length > 0) exhausted = true; // detectReversal detectou algo

  if (!exhausted) return null;
  // ────────────────────────────────────────────

  return {
    ativo:      '',           // preenchido pelo runner
    dataHora:   closed[closed.length-1].time,
    tipo:       aiResult.signal,  // 'LONG' | 'SHORT'
    entrada:    aiResult.entry,
    stopLoss:   aiResult.stopLoss,
    takeProfit1: aiResult.takeProfit1,
    takeProfit2: aiResult.takeProfit2,
    takeProfit3: aiResult.takeProfit3,
    score,
    adx:        stages.adx.value,
  };
}

// ─── Execução do trade com parciais 25/50/25 ─────────────────────
/**
 * Retorna: { resultado, pnlR, detalhes }
 * pnlR = P&L em múltiplos de R (risco)
 */
function executarTrade(allCandles, entryIdx, sinal) {
  const { tipo, entrada, stopLoss, takeProfit1, takeProfit2, takeProfit3 } = sinal;

  if (tipo !== 'LONG' && tipo !== 'SHORT') {
    return { resultado: 'IGNORADO', pnlR: 0 };
  }

  // Pesos das parciais (Teste 1: 50% no TP1)
  const parciais = [
    { tp: takeProfit1, peso: 0.50 },
    { tp: takeProfit2, peso: 0.25 },
    { tp: takeProfit3, peso: 0.25 },
  ];

  const risk = Math.abs(entrada - stopLoss);
  if (risk <= 0) return { resultado: 'INVALIDO', pnlR: 0 };

  let totalPnlR  = 0;
  let parcialHit = 0;    // quantas parciais já atingiram TP
  let stopHit    = false;
  let currentStopLoss = stopLoss; // SL dinâmico para Break-even
  let filled     = false;

  const maxHold = (sinal.adx < 25) ? 48 : 24;

  let j = entryIdx + 1;
  for (; j <= entryIdx + maxHold && j < allCandles.length; j++) {
    const c = allCandles[j];

    // 1. Check if filled (pullback hit)
    if (!filled) {
      if (tipo === 'LONG' && c.low <= entrada) filled = true;
      if (tipo === 'SHORT' && c.high >= entrada) filled = true;
      if (!filled) continue; // Continua esperando preenchimento
    }

    // ── GATILHO DE BREAK-EVEN ─────────────────────
    // Se bateu no TP1, movemos o SL para a entrada
    if (parcialHit >= 1) {
      currentStopLoss = entrada;
    }

    // ── LONG ──────────────────────────────────────
    if (tipo === 'LONG') {
      // Conflito no mesmo candle → LOSS no restante (mas se já teve BE, é neutro)
      const tpHit = parciais.find((p, idx) => idx >= parcialHit && c.high >= p.tp);
      const slHit = c.low <= currentStopLoss;

      if (tpHit && slHit) {
        stopHit = true;
        break;
      }

      // SL atingido
      if (slHit) { stopHit = true; break; }

      // TPs em ordem
      while (parcialHit < parciais.length && c.high >= parciais[parcialHit].tp) {
        const rrParcial = Math.abs(parciais[parcialHit].tp - entrada) / risk;
        totalPnlR += rrParcial * parciais[parcialHit].peso;
        parcialHit++;
      }

      if (parcialHit === parciais.length) break;

    // ── SHORT ─────────────────────────────────────
    } else {
      const tpHit = parciais.find((p, idx) => idx >= parcialHit && c.low <= p.tp);
      const slHit = c.high >= currentStopLoss;

      if (tpHit && slHit) {
        stopHit = true;
        break;
      }

      if (slHit) { stopHit = true; break; }

      while (parcialHit < parciais.length && c.low <= parciais[parcialHit].tp) {
        const rrParcial = Math.abs(parciais[parcialHit].tp - entrada) / risk;
        totalPnlR += rrParcial * parciais[parcialHit].peso;
        parcialHit++;
      }

      if (parcialHit === parciais.length) break;
    }
  }

  if (!filled) {
    return { resultado: 'NOT_FILLED', pnlR: 0, detalhes: 'Entrada pullback não atingida.' };
  }

  // ── Expiração ou Stop ───────────────────────────────
  if (stopHit) {
    // Se já teve parciais, o capital restante sai no currentStopLoss
    // Se currentStopLoss for a entrada, o P&L do restante é 0.
    const remainPeso = parciais.slice(parcialHit).reduce((s,p) => s+p.peso, 0);
    
    // R do stop = (preço_stop - entrada) / risco_inicial
    const stopPriceDiff = (tipo === 'LONG') 
      ? (currentStopLoss - entrada) 
      : (entrada - currentStopLoss);
    
    const rrStop = stopPriceDiff / risk; // será -1 se for SL original, ou 0 se for BE
    totalPnlR += rrStop * remainPeso;
  } else if (parcialHit < parciais.length) {
    // Expiração (time-out)
    const lastIdx   = Math.min(entryIdx + maxHold, allCandles.length - 1);
    const closePrice = allCandles[lastIdx].close;
    const remainPeso = parciais.slice(parcialHit).reduce((s,p) => s+p.peso, 0);
    const expiredR   = (tipo === 'LONG')
      ? ((closePrice - entrada) / risk) * remainPeso
      : ((entrada - closePrice) / risk) * remainPeso;
    totalPnlR += expiredR;
  }

  const duracao = (j < allCandles.length) ? (j - entryIdx) : maxHold;
  const resultado = totalPnlR > 0 ? 'WIN' : (totalPnlR < 0 ? 'LOSS' : 'BE');
  
  return { 
    resultado: (parcialHit < parciais.length && !stopHit) ? 'EXPIRED' : resultado, 
    pnlR: parseFloat(totalPnlR.toFixed(4)), 
    parcialHit, 
    entrada, 
    duracao 
  };
}

// ─── Backtest por ativo ───────────────────────────────────────────
function backtestAtivo(symbol, allCandles, scoreThreshold) {
  const trades = [];

  for (let i = WARMUP; i < allCandles.length - MAX_HOLD; i++) {
    const janela = allCandles.slice(0, i + 1);
    let sinal = analyzeWindow(janela);

    if (!sinal) continue;
    if (sinal.score < scoreThreshold) continue;

    // Valida SL/TP mínimos
    if (!sinal.stopLoss || !sinal.takeProfit1 || !sinal.takeProfit2 || !sinal.takeProfit3) continue;
    if (sinal.stopLoss <= 0 || sinal.takeProfit1 <= 0) continue;

    sinal.ativo = symbol;
    Object.freeze(sinal);  // anti-lookahead: congela sinal

    const exec = executarTrade(allCandles, i, sinal);
    if (exec.resultado === 'INVALIDO') continue;

    trades.push({ sinal, ...exec });
  }

  return trades;
}

// ─── Gestão de capital ────────────────────────────────────────────
function calcCapital(trades, capitalInicial) {
  let capital = capitalInicial;
  let peak    = capitalInicial;
  let maxDD   = 0;

  const log = [];
  for (const t of trades) {
    const risco = capital * RISK_PCT;
    const taxa  = risco * TAXA;

    if (t.resultado === 'WIN') {
      capital += risco * t.pnlR - taxa;
    } else {
      capital -= Math.abs(risco * t.pnlR) + taxa;
    }

    capital = Math.max(0, capital);
    if (capital > peak) peak = capital;
    const dd = (peak - capital) / peak * 100;
    if (dd > maxDD) maxDD = dd;

    log.push({ capital: parseFloat(capital.toFixed(2)), dd: parseFloat(dd.toFixed(2)) });
  }

  return { capitalFinal: parseFloat(capital.toFixed(2)), maxDrawdown: parseFloat(maxDD.toFixed(2)), log };
}

// ─── Métricas ─────────────────────────────────────────────────────
function calcMetricas(trades) {
  const wins   = trades.filter(t => t.resultado === 'WIN');
  const losses = trades.filter(t => t.resultado === 'LOSS');
  const winRate = trades.length > 0 ? (wins.length / trades.length * 100).toFixed(1) : '0.0';

  const grossWin  = wins.reduce((s,t)   => s + Math.max(0, t.pnlR), 0);
  const grossLoss = losses.reduce((s,t) => s + Math.abs(Math.min(0, t.pnlR)), 0);
  const pf = grossLoss > 0 ? (grossWin / grossLoss).toFixed(2) : wins.length > 0 ? '∞' : '0.00';
  const rrMedio = trades.length > 0
    ? (trades.reduce((s,t) => s + t.pnlR, 0) / trades.length).toFixed(2)
    : '0.00';

  let maxStreak = 0;
  let currentStreak = 0;
  for (const t of trades) {
    if (t.resultado === 'LOSS') {
      currentStreak++;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }

  return { total: trades.length, wins: wins.length, losses: losses.length, winRate, pf, rrMedio, maxStreak };
}

// ─── Por ativo ───────────────────────────────────────────────────
function calcPorAtivo(allTrades) {
  const map = {};
  for (const t of allTrades) {
    const sym = t.sinal.ativo;
    if (!map[sym]) map[sym] = [];
    map[sym].push(t);
  }
  const result = {};
  for (const [sym, trades] of Object.entries(map)) {
    result[sym] = calcMetricas(trades);
  }
  return result;
}

// ─── Printer de resultado ─────────────────────────────────────────
async function printResultado(label, trades, capitalResult, threshold) {
  const m = calcMetricas(trades);
  const porAtivo = calcPorAtivo(trades);

  const lucro = ((capitalResult.capitalFinal - CAPITAL_INIT) / CAPITAL_INIT * 100).toFixed(2);

  console.log('\n' + '═'.repeat(60));
  console.log(`  ${label}  (score ≥ ${threshold})`);
  console.log('═'.repeat(60));
  console.log(`  💰 Capital inicial : R$ ${CAPITAL_INIT.toFixed(2)}`);
  console.log(`  💰 Capital final   : R$ ${capitalResult.capitalFinal.toFixed(2)}   (${lucro}%)`);
  console.log(`  📉 Max Drawdown    : ${capitalResult.maxDrawdown}%`);
  console.log('─'.repeat(60));
  console.log(`  📊 Total trades    : ${m.total}`);
  console.log(`  ✅ Wins            : ${m.wins}`);
  console.log(`  ❌ Losses          : ${m.losses}`);
  console.log(`  🎯 Winrate         : ${m.winRate}%`);
  console.log(`  ⚖️  Profit Factor   : ${m.pf}`);
  console.log(`  📐 R:R médio       : ${m.rrMedio}`);
  console.log(`  📉 Max Loss Streak : ${m.maxStreak}`);
  console.log('─'.repeat(60));
  console.log('  Por ativo:');
  for (const [sym, sm] of Object.entries(porAtivo)) {
    const pct = (sm.winRate + '%').padStart(6);
    console.log(`    ${sym.padEnd(12)} ${sm.total.toString().padStart(3)} trades  ${pct} WR  (W:${sm.wins} L:${sm.losses})`);
  }
  console.log('═'.repeat(60));

  if (m.total > 0) {
    await salvarLogDetalhado(trades);
  }
}

// ─── RUNNER PRINCIPAL ─────────────────────────────────────────────
async function runBacktest(label, startMs, endMs, assets) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${label}`);
  console.log(`  Período: ${new Date(startMs).toISOString().slice(0,10)} → ${new Date(endMs).toISOString().slice(0,10)}`);
  console.log(`  Ativos: ${assets.join(', ')}`);
  console.log('─'.repeat(60));
  console.log('  Baixando candles da Binance...');

  // Download de todos os ativos
  const klinesMap = {};
  for (const sym of assets) {
    try {
      klinesMap[sym] = await fetchKlines(sym, startMs, endMs);
    } catch(e) {
      console.warn(`  ⚠️  Falha ao baixar ${sym}: ${e.message}`);
    }
  }

  // Rodar apenas uma vez para ser ultra rápido
  const thresholds = [6.0];

  for (const thresh of thresholds) {
    const tLabel = thresh === 8.0
      ? '🔥 CONSERVADOR (score ≥ 8.0)'
      : '🔬 EXPANDIDO   (score ≥ 6.0)';

    console.log(`\n  Rodando ${tLabel}...`);

    const allTrades = [];
    for (const sym of assets) {
      const candles = klinesMap[sym];
      if (!candles || candles.length < WARMUP + MAX_HOLD) {
        console.warn(`  ⚠️  ${sym}: dados insuficientes (${candles?.length ?? 0} candles)`);
        continue;
      }
      process.stdout.write(`    Analisando ${sym}... `);
      const t0 = Date.now();
      const trades = backtestAtivo(sym, candles, thresh);
      console.log(`${trades.length} trades em ${((Date.now()-t0)/1000).toFixed(1)}s`);
      allTrades.push(...trades);
    }

    // Ordenar por timestamp para gestão de capital sequencial
    allTrades.sort((a, b) => a.sinal.dataHora - b.sinal.dataHora);

    // Simulação Manual ou Automática?
    const isManual = label.includes('MANUAL');
    const filteredTrades = isManual 
      ? filterRandomManual(allTrades)
      : filterSimultaneos(allTrades, MAX_PARALLEL);

    const capitalResult = calcCapital(filteredTrades, CAPITAL_INIT);
    await printResultado(tLabel, filteredTrades, capitalResult, thresh);
  }
}

  // ─── Simulação Realista Diária (2024-2025) ───────────────────────
async function runDailySim(nome, startTs, endTs, assets) {
  console.log(`\n iniciando ${nome}...`);
  const candlesMap = {};
  for (const sym of assets) {
    try {
      candlesMap[sym] = await fetchKlines(sym, startTs, endTs);
    } catch(e) {
      console.warn(`  ⚠️  Falha ao baixar ${sym}: ${e.message}`);
    }
  }

  let capital = CAPITAL_INIT;
  let history = [];
  
  // Passo de 1h (Precisão Máxima)
  const STEP_MS = 1 * 60 * 60 * 1000;
  
  const totalSteps = (endTs - startTs) / STEP_MS;
  let currentStep = 0;

  for (let currentTs = startTs + (WARMUP * 60 * 60 * 1000); currentTs < endTs - (48 * 60 * 60 * 1000); currentTs += STEP_MS) {
    currentStep++;
    if (currentStep % Math.floor(totalSteps / 10) === 0) {
      const pct = Math.round((currentStep / totalSteps) * 100);
      console.log(`  [PROCESSO] ${pct}% concluído...`);
    }
    for (const sym of assets) {
      const allCandles = candlesMap[sym];
      const entryIdx = allCandles.findIndex(c => c.time >= currentTs);
      if (entryIdx < WARMUP) continue;

      const janela = allCandles.slice(0, entryIdx + 1);
      const sinal = analyzeWindow(janela);

      if (sinal && (sinal.tipo === 'LONG' || sinal.tipo === 'SHORT')) {
        if (sinal.score >= 6.0) { 
          const res = executarTrade(allCandles, entryIdx, sinal);
        
          // Simulação de capital Realista (com Taxas e Slippage)
          const feeInR = 0.12; // Média de 0.12R por trade (entrada + saída + spread)
          const netPnlR = res.pnlR - feeInR;
          
          const riskAmount = capital * RISK_PCT;
          const profit = (netPnlR * riskAmount);
          
          capital += profit;
          
          history.push({
            data: new Date(currentTs).toISOString().split('T')[0],
            ativo: sym,
            tipo: sinal.tipo,
            score: sinal.score,
            entrada: sinal.entrada,
            resultado: res.resultado,
            pnl: profit,
            duracao: res.duracao
          });
        }
      }
    }
  }

  const wins = history.filter(h => h.pnl > 0).length;
  const totalTrades = history.filter(h => h.resultado !== 'NOT_FILLED').length;
  const winrate = totalTrades > 0 ? (wins / totalTrades * 100).toFixed(1) : 0;

  let peak = CAPITAL_INIT;
  let maxDD = 0;
  let totalWinR = 0;
  let totalLossR = 0;
  let durations = [];
  
  history.forEach(h => {
    if (h.pnl > 0) totalWinR += (h.pnl / (capital * RISK_PCT)); // Aprox em R
    else if (h.pnl < 0) totalLossR += Math.abs(h.pnl / (capital * RISK_PCT));
    
    if (h.duracao) durations.push(h.duracao);
    if (capital > peak) peak = capital;
    const dd = (peak - capital) / peak * 100;
    if (dd > maxDD) maxDD = dd;
  });

  const profitFactor = totalLossR > 0 ? (totalWinR / totalLossR).toFixed(2) : '∞';
  const totalValidos = history.filter(h => h.resultado !== 'NOT_FILLED').length;
  const expectancy = totalValidos > 0 ? ((totalWinR - totalLossR) / totalValidos).toFixed(2) : 0;
  const avgDuration = durations.length > 0 ? (durations.reduce((a,b)=>a+b,0)/durations.length).toFixed(1) : 0;
  const expiredCount = history.filter(h => h.resultado === 'EXPIRED').length;

  console.log(`\n════════════════════════════════════════════════════════════`);
  console.log(`  AUDITORIA ALPHA SPARK v2.1 (2024-2025)`);
  console.log(`════════════════════════════════════════════════════════════`);
  console.log(`  💰 Capital Inicial : R$ ${CAPITAL_INIT.toFixed(2)}`);
  console.log(`  💰 Capital Final   : R$ ${capital.toFixed(2)} (${((capital/CAPITAL_INIT - 1)*100).toFixed(2)}%)`);
  console.log(`  🎯 Winrate         : ${winrate}% (${wins}W / ${history.length - wins}L)`);
  console.log(`  📈 Profit Factor   : ${profitFactor}`);
  console.log(`  🧠 Expectancy      : ${expectancy} R por trade`);
  console.log(`  📉 Max Drawdown    : ${maxDD.toFixed(2)}%`);
  console.log(`  ⏱️ Tempo Médio     : ${avgDuration} horas`);
  console.log(`  ⌛ Expirados       : ${expiredCount} trades`);
  console.log(`════════════════════════════════════════════════════════════\n`);

  // Gerar relatório detalhado
  let report = "=== RELATÓRIO DE AUDITORIA ALPHA SPARK v2.1 (2024-2025) ===\n\n";
  report += `Métricas de Performance:\n`;
  report += `- Profit Factor: ${profitFactor}\n`;
  report += `- Expectancy: ${expectancy} R\n`;
  report += `- Max Drawdown: ${maxDD.toFixed(2)}%\n`;
  report += `- Tempo Médio: ${avgDuration}h\n\n`;
  report += "Data | Ativo | Direção | Score | Resultado | P&L\n";
  report += "--------------------------------------------------------\n";
  history.forEach(h => {
    report += `${h.data} | ${h.ativo} | ${h.tipo} | ${h.score.toFixed(1)} | ${h.resultado} | R$ ${h.pnl.toFixed(2)}\n`;
  });
  fs.writeFileSync('relatorio_auditoria_final.txt', report);
}

function filterRandomManual(trades) {
  const shuffled = [...trades].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 100).sort((a, b) => a.sinal.dataHora - b.sinal.dataHora);
}

function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function filterSimultaneos(trades, maxParallel) {
  const filtered = [];
  const ativos   = new Set();
  const abertos  = [];
  for (const t of trades) {
    const now = t.sinal.dataHora;
    for (let i = abertos.length - 1; i >= 0; i--) {
      if (abertos[i].closeTime <= now) {
        ativos.delete(abertos[i].ativo);
        abertos.splice(i, 1);
      }
    }
    if (abertos.length >= maxParallel) continue;
    if (ativos.has(t.sinal.ativo)) continue;
    filtered.push(t);
    ativos.add(t.sinal.ativo);
    abertos.push({
      ativo: t.sinal.ativo,
      openCandle: now,
      closeTime: now + (24 * 3600000), // MAX_HOLD
    });
  }
  return filtered;
}

async function salvarLogDetalhado(trades) {
  console.log('\n✍️ Gerando relatório detalhado...');
  let log = '=== RELATÓRIO SNIPER: 100 TRADES MANUAIS (VERIFICAÇÃO) ===\n\n';
  log += 'Data/Hora | Ativo | Direção | Score | Entrada | Resultado\n';
  log += '----------------------------------------------------------\n';
  
  for (const t of trades) {
    const dt = new Date(t.sinal.dataHora).toISOString().replace('T', ' ').slice(0, 16);
    const res = t.resultado === 'WIN' ? '✅ GAIN' : (t.resultado === 'LOSS' ? '❌ LOSS' : '⚪ BE');
    const ent = t.entrada ? t.entrada.toFixed(4) : 'N/A';
    log += `${dt} | ${t.sinal.ativo} | ${t.sinal.tipo} | ${t.sinal.score.toFixed(1)} | ${ent} | ${res}\n`;
  }
  
  fs.writeFileSync('relatorio_sniper_100.txt', log);
  console.log('📄 Arquivo "relatorio_sniper_100.txt" gerado com sucesso!');
}

// ─── Main ────────────────────────────────────────────────────────
async function main() {
  const assets = selectAssets();

  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║      ALPHA SPARK — SIMULAÇÃO REALISTA                   ║');
  console.log('║      Período: 2024-2025 (Diário)                        ║');
  console.log('╚══════════════════════════════════════════════════════════╝');

  await runDailySim('VARREDURA DIÁRIA (2024 + 2025)', START_2024_FULL, END_2025_FULL, assets);

  console.log('\n✅ Simulação concluída. Relatório gerado em relatorio_simulacao_realista.txt\n');
}

main().catch(e => {
  console.error('❌ Erro fatal:', e.message);
  process.exit(1);
});
