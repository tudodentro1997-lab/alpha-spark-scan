import fetch from 'node-fetch';
import fs from 'fs';
import * as indicators  from './backend/src/services/analysis/indicators.js';
import * as smartMoney  from './backend/src/services/analysis/smartMoney.js';
import { detectReversal } from './backend/src/services/analysis/reversalDetector.js';
import { getMultiTFReversalConfluence } from './backend/src/services/analysis/multiTFConfluence.js';
import { institutionalConfluence } from './backend/src/services/analysis/institutionalConfluence.js';
import { institutionalShortConfluence } from './backend/src/services/analysis/institutionalShortConfluence.js';
import { detectPatterns as detectChartPatterns } from './backend/src/services/analysis/patternEngine.js';

const BINANCE_BASE = 'https://api.binance.com/api/v3/klines';
const WARMUP = 200;
const CAPITAL_INIT = 150; // Começar com R$ 150 conforme regras
const RISK_PCT = 0.02; // Risco moderado de 2% para simular crescimento realista
const DRAG_TAXA = 0.002; // 0.20% de taxas + slippage + spread (execução imperfeita)
const MAX_PARALLEL = 3; // Limite de 3 trades simultâneos

// Ativos de Alta Liquidez (BTC e ETH)
const SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT'
];

// Fetch candles da Binance em um intervalo de tempo
async function fetchKlinesRange(symbol, startMs, endMs) {
  const candles = [];
  let cursor = startMs;
  while (cursor < endMs) {
    try {
      const url = `${BINANCE_BASE}?symbol=${symbol}&interval=1h&startTime=${cursor}&endTime=${endMs}&limit=1000`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) break;

      for (const d of data) {
        candles.push({
          time: d[0],
          open: parseFloat(d[1]),
          high: parseFloat(d[2]),
          low: parseFloat(d[3]),
          close: parseFloat(d[4]),
          volume: parseFloat(d[5]),
        });
      }

      cursor = data[data.length - 1][6] + 1; // closeTime + 1ms
      if (data.length < 1000) break;
    } catch (e) {
      console.error(`Erro ao baixar ${symbol}:`, e.message);
      break;
    }
  }
  return candles;
}

// Resampler
function resample(candles1h, n) {
  const result = [];
  for (let i = 0; i + n <= candles1h.length; i += n) {
    const slice = candles1h.slice(i, i + n);
    result.push({
      time: slice[0].time,
      open: slice[0].open,
      high: Math.max(...slice.map(c => c.high)),
      low: Math.min(...slice.map(c => c.low)),
      close: slice[slice.length-1].close,
      volume: slice.reduce((s,c) => s+c.volume, 0),
    });
  }
  return result;
}

// Analisador candle por candle (anti-lookahead sliding window)
function analyzeWindow(janela) {
  if (janela.length < WARMUP) return null;

  // Exclui o candle atual para evitar lookahead (anti-repainting)
  const closed = janela.slice(0, -1);
  if (closed.length < 50) return null;

  const closed4h = resample(closed, 4);
  const closed1d = resample(closed, 24);

  const closes = closed.map(k => k.close);
  const rsiLast = indicators.calcRSI(closes);
  const adxData = indicators.calcADX(closed);
  const macdData = indicators.calcMACD(closes);
  const rsiArr = indicators.calcRSI(closes, 14, true);
  const macdArrs = indicators.calcMACD(closes, true);
  const atrArr = indicators.calcATR(closed, 14, true);
  const obvData = indicators.calcOBV(closed);
  const bbArrs = indicators.calcBollingerBands(closes, 20, true);
  const atrLast = indicators.calcATR(closed, 14, false);

  if (!rsiLast || !macdData || !atrLast) return null;

  const stage1_1h = smartMoney.detectStructure(closed, '1h');
  const stage1_4h = smartMoney.detectStructure(closed4h, '4h');
  const stage1_1d = smartMoney.detectStructure(closed1d, '1d');

  const FALLBACK_S2 = (p, m=1.05) => ({
    liquidityZones: [], stopHuntDetected: false,
    nearestLiquidityAbove: p*m, nearestLiquidityBelow: p*(2-m),
  });
  const currentPrice = closed[closed.length-1].close;

  const stage2_1h = smartMoney.detectLiquidity(closed) || FALLBACK_S2(currentPrice, 1.02);
  const stage2_4h = smartMoney.detectLiquidity(closed4h) || FALLBACK_S2(currentPrice, 1.05);
  const stage2_1d = smartMoney.detectLiquidity(closed1d) || FALLBACK_S2(currentPrice, 1.10);

  const stage3 = smartMoney.detectSmartMoneyZones(closed) || { orderBlocks:[], fairValueGaps:[] };
  const tickerMock = { lastPrice: currentPrice, quoteVolume: 0, priceChangePercent: 0, high: 0, low: 0 };
  const stage4 = smartMoney.detectDerivativesAndVolume(closed, tickerMock, null);
  const stage5 = { patterns: detectChartPatterns(closed, stage1_1h, '1h') };

  const stage6 = detectReversal([], [], closed, closed4h, {
    rsi: rsiArr,
    macdHistogram: macdArrs?.histogram,
    atr: atrArr,
    obv: obvData?.values,
    stochRsi: null,
    bollingerBands: bbArrs,
  });

  const htfBias = { stage1_4h, stage1_1d };
  const mtfConfluence = getMultiTFReversalConfluence([], [], closed, closed4h, closed1d);

  const inst = institutionalConfluence({
    candles: closed,
    oiData: [],
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const instShort = institutionalShortConfluence({
    candles: closed,
    oiData: [],
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const stages = { 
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

  // Determinar o setup (reversal vs continuation)
  let setupType = 'CONTINUATION';
  if (stages.stage6?.reversalConfidence > 60 || score.directionalDecision?.setupType === 'REVERSAL') {
    setupType = 'REVERSAL';
  } else if (stages.stage1?.bos) {
    setupType = 'BREAKOUT';
  }

  let entryPrice = aiResult.entry;
  let stopLoss = aiResult.stopLoss;
  let takeProfit1 = aiResult.takeProfit1;
  let takeProfit2 = aiResult.takeProfit2;
  let takeProfit3 = aiResult.takeProfit3;

  if (aiResult.signal === 'LONG' || aiResult.signal === 'SHORT') {
    const dailyAtr = closed1d.length >= 14
      ? (indicators.calcATR(closed1d, 14, false) || (atrLast * 5))
      : (atrLast * 5);

    // 1. Stop Adaptativo ATR Diário (D1) com buffer mínimo de 1.5x ATR
    const baseStopDist = Math.abs(entryPrice - stopLoss);
    const minStopDist = 1.5 * dailyAtr;
    const finalStopDist = Math.max(baseStopDist, minStopDist);

    if (aiResult.signal === 'LONG') {
      stopLoss = entryPrice - finalStopDist;
    } else {
      stopLoss = entryPrice + finalStopDist;
    }

    // 2. TP1 Ancorado em Alvos Macro (Payoff R:R de 1.5:1 mínimo para parciais)
    const risk = Math.abs(entryPrice - stopLoss);
    if (risk > 0) {
      if (aiResult.signal === 'LONG') {
        takeProfit1 = entryPrice + 1.5 * risk;
        takeProfit2 = entryPrice + 3.0 * risk;
        takeProfit3 = entryPrice + 4.5 * risk;
      } else {
        takeProfit1 = entryPrice - 1.5 * risk;
        takeProfit2 = entryPrice - 3.0 * risk;
        takeProfit3 = entryPrice - 4.5 * risk;
      }
    }
  }

  return {
    symbol: '', // filling later
    time: closed[closed.length-1].time,
    direction: aiResult.signal, // 'LONG' | 'SHORT' | 'NO_TRADE'
    entryPrice,
    stopLoss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    score: score.rawScore * 10,
    setupType,
    adx: stages.adx.value
  };
}

// Simulador de execução trade-by-trade com parciais 50/25/25 e Break-even
function executeTrade(allCandles, entryIdx, signal) {
  const { direction, entryPrice, stopLoss, takeProfit1, takeProfit2, takeProfit3 } = signal;

  if (direction !== 'LONG' && direction !== 'SHORT') {
    return { outcome: 'IGNORED', pnlR: 0 };
  }

  const parciais = [
    { tp: takeProfit1, peso: 0.50 },
    { tp: takeProfit2, peso: 0.25 },
    { tp: takeProfit3, peso: 0.25 },
  ];

  const risk = Math.abs(entryPrice - stopLoss);
  if (risk <= 0) return { outcome: 'INVALID', pnlR: 0 };

  let totalPnlR = 0;
  let partialHit = 0;
  let stopHit = false;
  let currentStop = stopLoss;
  let filled = false;

  const maxHold = 72; // 72 candles H1 (3 dias) de holding time máximo para swing trades macro

  let j = entryIdx + 1;
  for (; j <= entryIdx + maxHold && j < allCandles.length; j++) {
    const c = allCandles[j];

    // Check preenchimento (pullback)
    if (!filled) {
      if (direction === 'LONG' && c.low <= entryPrice) filled = true;
      if (direction === 'SHORT' && c.high >= entryPrice) filled = true;
      if (!filled) continue;
    }

    // Break-even
    if (partialHit >= 1) {
      currentStop = entryPrice;
    } else {
      // Ativação de Break-even quando atinge 1.0R em lucro não realizado
      const paperProfitR = direction === 'LONG'
        ? (c.high - entryPrice) / risk
        : (entryPrice - c.low) / risk;
      if (paperProfitR >= 1.0) {
        currentStop = entryPrice;
      }
    }

    // LONG
    if (direction === 'LONG') {
      const slHit = c.low <= currentStop;
      const tpHit = parciais.find((p, idx) => idx >= partialHit && c.high >= p.tp);

      if (tpHit && slHit) {
        stopHit = true;
        break;
      }
      if (slHit) {
        stopHit = true;
        break;
      }

      while (partialHit < parciais.length && c.high >= parciais[partialHit].tp) {
        const rrParcial = Math.abs(parciais[partialHit].tp - entryPrice) / risk;
        totalPnlR += rrParcial * parciais[partialHit].peso;
        partialHit++;
      }
      if (partialHit === parciais.length) break;

    // SHORT
    } else {
      const slHit = c.high >= currentStop;
      const tpHit = parciais.find((p, idx) => idx >= partialHit && c.low <= p.tp);

      if (tpHit && slHit) {
        stopHit = true;
        break;
      }
      if (slHit) {
        stopHit = true;
        break;
      }

      while (partialHit < parciais.length && c.low <= parciais[partialHit].tp) {
        const rrParcial = Math.abs(parciais[partialHit].tp - entryPrice) / risk;
        totalPnlR += rrParcial * parciais[partialHit].peso;
        partialHit++;
      }
      if (partialHit === parciais.length) break;
    }
  }

  if (!filled) {
    return { outcome: 'NOT_FILLED', pnlR: 0, duration: 0 };
  }

  if (stopHit) {
    const remainPeso = parciais.slice(partialHit).reduce((s,p) => s+p.peso, 0);
    const stopDiff = direction === 'LONG' ? (currentStop - entryPrice) : (entryPrice - currentStop);
    const rrStop = stopDiff / risk;
    totalPnlR += rrStop * remainPeso;
  } else if (partialHit < parciais.length) {
    // Expirou
    const lastIdx = Math.min(entryIdx + maxHold, allCandles.length - 1);
    const closePrice = allCandles[lastIdx].close;
    const remainPeso = parciais.slice(partialHit).reduce((s,p) => s+p.peso, 0);
    const expiredR = direction === 'LONG'
      ? ((closePrice - entryPrice) / risk) * remainPeso
      : ((entryPrice - closePrice) / risk) * remainPeso;
    totalPnlR += expiredR;
  }

  const duration = (j < allCandles.length) ? (j - entryIdx) : maxHold;
  const outcome = totalPnlR > 0 ? 'WIN' : (totalPnlR < 0 ? 'LOSS' : 'BE');

  return {
    outcome: outcome,
    isExpired: (partialHit < parciais.length && !stopHit),
    pnlR: parseFloat(totalPnlR.toFixed(4)),
    duration
  };
}

// Simulador de capital sequencial considerando concorrência
function simulatePortfolio(trades, threshold) {
  let capital = CAPITAL_INIT;
  let peak = CAPITAL_INIT;
  let maxDD = 0;
  
  const completed = [];
  const activeAtivos = new Set();
  const activeTrades = [];

  trades.forEach(t => {
    // Liberar trades finalizados
    const now = t.signal.time;
    for (let i = activeTrades.length - 1; i >= 0; i--) {
      if (activeTrades[i].closeTime <= now) {
        activeAtivos.delete(activeTrades[i].symbol);
        activeTrades.splice(i, 1);
      }
    }

    // Filtros
    if (activeTrades.length >= MAX_PARALLEL) return;
    if (activeAtivos.has(t.symbol)) return;

    // Abrir trade
    const exec = executeTrade(t.allCandles, t.index, t.signal);
    if (exec.outcome === 'IGNORED' || exec.outcome === 'INVALID' || exec.outcome === 'NOT_FILLED') return;

    const risco = capital * RISK_PCT;
    const taxaSpreadSlippageDrag = risco * DRAG_TAXA;
    let profit = risco * exec.pnlR - taxaSpreadSlippageDrag;

    capital += profit;
    capital = Math.max(0, capital);

    if (capital > peak) peak = capital;
    const dd = ((peak - capital) / peak) * 100;
    if (dd > maxDD) maxDD = dd;

    const closeTime = now + (exec.duration * 3600000);
    activeAtivos.add(t.symbol);
    activeTrades.push({ symbol: t.symbol, closeTime });

    completed.push({
      symbol: t.symbol,
      time: new Date(now).toISOString().slice(0, 16).replace('T', ' '),
      direction: t.signal.direction,
      score: t.signal.score,
      setup: t.signal.setupType,
      entry: t.signal.entryPrice,
      stopLoss: t.signal.stopLoss,
      takeProfit1: t.signal.takeProfit1,
      pnlR: exec.pnlR,
      pnlMoney: profit,
      capitalAfter: capital,
      outcome: exec.outcome,
      duration: exec.duration
    });
  });

  return { completed, finalCapital: capital, maxDD };
}

// Main Runner
async function main() {
  console.log("🔥 INICIANDO BACKTEST SECO (ANTI-LOOKAHEAD CASCALHO REALISTICO) 🔥");
  console.log(`Banca Inicial: R$ ${CAPITAL_INIT.toFixed(2)} | Drag (Taxas+Slippage+Spread): 0.20%`);
  console.log("Baixando dados da Binance (Julho até Setembro 2025)...");

  const startMs = new Date('2025-07-01T00:00:00Z').getTime();
  const endMs = new Date('2025-09-30T23:59:59Z').getTime();

  const dataMap = {};
  for (const sym of SYMBOLS) {
    dataMap[sym] = await fetchKlinesRange(sym, startMs, endMs);
    console.log(`  - ${sym}: ${dataMap[sym].length} velas`);
  }

  console.log("\nProcessando análises candle-por-candle...");
  const rawSignals = [];

  for (const sym of SYMBOLS) {
    const candles = dataMap[sym];
    if (candles.length < WARMUP) continue;

    for (let i = WARMUP; i < candles.length - 24; i++) {
      const window = candles.slice(0, i + 1);
      const signal = analyzeWindow(window);
      if (signal && (signal.direction === 'LONG' || signal.direction === 'SHORT')) {
        signal.symbol = sym;
        rawSignals.push({
          symbol: sym,
          index: i,
          signal,
          allCandles: candles
        });
      }
    }
  }

  // Ordenar todos os sinais chronologicamente para evitar retrocesso de capital
  rawSignals.sort((a, b) => a.signal.time - b.signal.time);
  console.log(`\nSinais brutos capturados na timeline: ${rawSignals.length}`);

  // Testar os 3 Modos
  const modes = [
    { name: 'Conservador', threshold: 72 },
    { name: 'Equilibrado', threshold: 65 },
    { name: 'Agressivo', threshold: 60 }
  ];

  const results = {};

  modes.forEach(mode => {
    console.log(`\nExecutando Simulação: Modo ${mode.name} (Threshold Score >= ${mode.threshold})...`);
    // Filtrar sinais pelo threshold
    const filteredSignals = rawSignals.filter(s => s.signal.score >= mode.threshold);
    const sim = simulatePortfolio(filteredSignals, mode.threshold);
    
    // Métricas
    const trades = sim.completed;
    const wins = trades.filter(t => t.outcome === 'WIN');
    const losses = trades.filter(t => t.outcome === 'LOSS');
    const winrate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
    
    const grossWin = wins.reduce((sum, t) => sum + t.pnlR, 0);
    const grossLoss = losses.reduce((sum, t) => sum + Math.abs(t.pnlR), 0);
    const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;

    let maxLossStreak = 0;
    let maxWinStreak = 0;
    let curLossStreak = 0;
    let curWinStreak = 0;

    trades.forEach(t => {
      if (t.outcome === 'WIN') {
        curWinStreak++;
        curLossStreak = 0;
        if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
      } else if (t.outcome === 'LOSS') {
        curLossStreak++;
        curWinStreak = 0;
        if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
      } else {
        curLossStreak = 0;
        curWinStreak = 0;
      }
    });

    const netMoney = sim.finalCapital - CAPITAL_INIT;
    const returnPct = (netMoney / CAPITAL_INIT) * 100;

    results[mode.name] = {
      trades,
      finalCapital: sim.finalCapital,
      netMoney,
      returnPct,
      winrate,
      pf,
      maxDD: sim.maxDD,
      maxLossStreak,
      maxWinStreak,
      avgRiskMoney: CAPITAL_INIT * RISK_PCT
    };

    console.log(`  - Saldo Final: R$ ${sim.finalCapital.toFixed(2)} (${returnPct.toFixed(2)}%)`);
    console.log(`  - Trades: ${trades.length} | WR: ${winrate.toFixed(1)}% | PF: ${pf.toFixed(2)}`);
    console.log(`  - Max DD: ${sim.maxDD.toFixed(2)}% | Max Streaks: Win ${maxWinStreak} / Loss ${maxLossStreak}`);
  });

  // Exportar resultados consolidados em formato JSON para podermos detalhar no relatório final
  fs.writeFileSync('realistic_backtest_consolidation.json', JSON.stringify(results, null, 2));
  console.log("\nSalvo realistic_backtest_consolidation.json com sucesso!");
}

main().catch(console.error);
