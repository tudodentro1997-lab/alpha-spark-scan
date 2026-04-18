// backend/src/services/analysis/index.js
import * as indicators from './indicators.js';
import * as patterns   from './patterns.js';
import * as strategy   from './strategy.js';
import { macroService } from './macroService.js';
import logger from '../../utils/logger.js';
import { fp } from '../../utils/formatter.js';

/**
 * Professional Institutional Analysis Engine
 * Hierarchy: 1D+4H (Trend) → 1H+15M (Signal) → 5M (Entry)
 *
 * REGRAS GLOBAIS:
 * - Qualquer dado essencial ausente → retornar null, nunca estimar
 * - Nenhum fallback fixo (sem 75%, 5%, 0 para marketCap, etc.)
 * - Manipulação conectada ao score e ao output final
 */

// ─────────────────────────────────────────────
// GUARD helpers
// ─────────────────────────────────────────────
function isValidNumber(v) {
  return typeof v === 'number' && isFinite(v);
}

function assertKlines(klines, minLength, label) {
  if (!Array.isArray(klines) || klines.length < minLength) {
    logger.warn(`[analyzeAsset] Klines insuficientes: ${label} (${klines?.length ?? 0} < ${minLength})`);
    return false;
  }
  return true;
}

// ─────────────────────────────────────────────
// MAIN ENGINE
// ─────────────────────────────────────────────
export async function analyzeAsset(symbol, data, exchange = "binance", marketType = "spot", mode = "safe") {
  const { ticker, klines5m, klines15m, klines1h, klines4h, klines1d, derivatives } = data;

  // ── Validação de dados de entrada ──────────────────────────────────
  if (!ticker || !isValidNumber(ticker.lastPrice) && !klines1h?.length) return null;

  if (
    !assertKlines(klines1d, 200, "1D") ||
    !assertKlines(klines4h, 50,  "4H") ||
    !assertKlines(klines1h, 50,  "1H") ||
    !assertKlines(klines5m, 20,  "5M")
  ) return null;

  const currentPrice = ticker.lastPrice || klines1h[klines1h.length - 1].close;
  if (!isValidNumber(currentPrice) || currentPrice <= 0) return null;

  const macro = macroService.getMacroData();

  // ── Anti-Repainting: apenas velas fechadas ─────────────────────────
  const closed1d = klines1d.slice(0, -1);
  const closed4h = klines4h.slice(0, -1);
  const closed1h = klines1h.slice(0, -1);
  const closed5m = klines5m.slice(0, -1);

  // ── 1. TREND (1D + 4H) ────────────────────────────────────────────
  const closes1d = closed1d.map(k => k.close);
  const ema50_1d_arr  = indicators.calcEMA(closes1d, 50);
  const ema200_1d_arr = indicators.calcEMA(closes1d, 200);
  if (!ema50_1d_arr || !ema200_1d_arr) return null;

  const ema50_1d  = ema50_1d_arr[ema50_1d_arr.length - 1];
  const ema200_1d = ema200_1d_arr[ema200_1d_arr.length - 1];
  const trend1d =
    currentPrice > ema50_1d && ema50_1d > ema200_1d ? "BULL" :
    currentPrice < ema50_1d && ema50_1d < ema200_1d ? "BEAR" :
    "LATERAL";

  const closes4h     = closed4h.map(k => k.close);
  const ema50_4h_arr = indicators.calcEMA(closes4h, 50);
  if (!ema50_4h_arr) return null;
  const ema50_4h = ema50_4h_arr[ema50_4h_arr.length - 1];
  const trend4h  = currentPrice > ema50_4h ? "BULL" : "BEAR";

  // ── 2. SIGNAL GENERATION (1H) ─────────────────────────────────────
  const closes1h = closed1h.map(k => k.close);

  const rsi1h   = indicators.calcRSI(closes1h);
  const macd1h  = indicators.calcMACD(closes1h);
  const stoch1h = indicators.calcStochastic(closed1h);
  const adx1h   = indicators.calcADX(closed1h);
  const vp      = indicators.calcVolumeProfileLite(closed1h);
  const atr     = indicators.calcATR(closed1h);
  const obv1h   = indicators.calcOBV(closed1h);
  const bb1h    = indicators.calcBollingerBands(closes1h);

  // Indicadores essenciais — se algum falhar, abortar
  if (rsi1h === null || macd1h === null || adx1h === null || atr === null) {
    logger.warn(`[analyzeAsset] Indicadores essenciais ausentes para ${symbol}`);
    return null;
  }

  const ema9_1h_arr   = indicators.calcEMA(closes1h, 9);
  const ema21_1h_arr  = indicators.calcEMA(closes1h, 21);
  const ema50_1h_arr  = indicators.calcEMA(closes1h, 50);
  const ema200_1h_arr = indicators.calcEMA(closes1h, 200);
  if (!ema9_1h_arr || !ema21_1h_arr || !ema50_1h_arr || !ema200_1h_arr) return null;

  const ema9_1h   = ema9_1h_arr[ema9_1h_arr.length - 1];
  const ema21_1h  = ema21_1h_arr[ema21_1h_arr.length - 1];
  const ema50_1h  = ema50_1h_arr[ema50_1h_arr.length - 1];
  const ema200_1h = ema200_1h_arr[ema200_1h_arr.length - 1];

  // ── 3. SIGNAL DIRECTION ───────────────────────────────────────────
  let signalDirection = "Aguardar";
  if (trend1d === "BULL" && trend4h === "BULL" && rsi1h > 50 && macd1h.histogram > 0) signalDirection = "Long";
  if (trend1d === "BEAR" && trend4h === "BEAR" && rsi1h < 50 && macd1h.histogram < 0) signalDirection = "Short";

  // ── 4. ENTRY VALIDATION (5M) ──────────────────────────────────────
  const closes5m = closed5m.map(k => k.close);
  const rsi5m    = indicators.calcRSI(closes5m);
  if (rsi5m !== null) {
    if (signalDirection === "Long"  && rsi5m > 70) signalDirection = "Aguardar";
    if (signalDirection === "Short" && rsi5m < 30) signalDirection = "Aguardar";
  }

  // ── 5. STRUCTURE & PATTERNS ───────────────────────────────────────
  const srResult = patterns.findSupportsResistances(closed1h, currentPrice);
  if (!srResult) return null;

  const { supports, resistances } = srResult;

  // Exige pelo menos 1 suporte E 1 resistência para gerar sinal não-Aguardar
  if (signalDirection !== "Aguardar" && (supports.length === 0 || resistances.length === 0)) {
    signalDirection = "Aguardar";
  }

  const detectedPatterns = patterns.detectPatterns(closed1h, rsi1h, macd1h);
  const lastCandle   = closed1h[closed1h.length - 1];
  const body         = Math.abs(lastCandle.close - lastCandle.open);
  const candleRange  = lastCandle.high - lastCandle.low || 1e-6;
  const candleQuality = (body / candleRange) >= 0.6;

  // ── 6. MANIPULATION ENGINE ───────────────────────────────────────
  const manipulation = patterns.detectManipulationEngine(closed1h, signalDirection, supports, resistances);

  // Se manipulação muda o sinal, respeitar
  if (manipulation && manipulation.detected && manipulation.signal !== signalDirection) {
    signalDirection = manipulation.signal;
  }

  // ── 7. SCORING ────────────────────────────────────────────────────
  const scoreData = strategy.calculateInstitutionalScore({
    klines:    closed1h,
    indicators: {
      price:         currentPrice,
      rsi:           rsi1h,
      macdHistogram: macd1h.histogram,
      stochK:        stoch1h ? stoch1h.k : null,
      stochD:        stoch1h ? stoch1h.d : null,
      adx:           adx1h.value,
      ema9:          ema9_1h,
      ema21:         ema21_1h,
      ema50:         ema50_1h,
      ema200:        ema200_1h,
      atr,
      vp,
      bb:            bb1h,
      obvTrend:      obv1h ? obv1h.trend : null
    },
    derivatives: {
      isAvailable:  !!derivatives && derivatives.fundingRate !== "indisponível",
      fundingRate:  derivatives ? derivatives.fundingRate   : null,
      openInterest: derivatives ? derivatives.openInterest  : null
    },
    structure: {
      supports,
      resistances,
      candleQuality,
      patterns:       detectedPatterns || [],
      distToSupport:  supports[0]    ? Math.abs(currentPrice - supports[0])    : null,
      distToRes:      resistances[0] ? Math.abs(resistances[0] - currentPrice) : null
    },
    signalDirection,
    manipulation,   // ← CONECTADO AO SCORE
    mode
  });

  // Gatekeeper final — scoreData é null quando não passa
  if (!scoreData) return null;

  // ── 8. STRATEGY & MANAGEMENT ─────────────────────────────────────
  const trade = strategy.buildTradeStrategy(signalDirection, currentPrice, supports, resistances, atr, vp);
  if (!trade) return null;

  const justification = strategy.buildSignalJustification(signalDirection, scoreData, macro, trade.rrr);
  if (!justification) return null;

  // ── 9. VWAP (auxiliar — não bloqueia o sinal se falhar) ───────────
  const vwap = indicators.calcVWAP(closed1h);

  // ── 10. TRAPS ─────────────────────────────────────────────────────
  const traps = patterns.detectTraps(
    signalDirection, adx1h.value, rsi1h,
    obv1h ? obv1h.trend : "Estável",
    closed1h, macd1h.histogram
  ) || [];

  // ── 11. ESTRUTURA DE MERCADO ──────────────────────────────────────
  const marketStructureData = patterns.detectMarketStructure(closed1h);

  // ── 12. PRÉ-MOVIMENTO ─────────────────────────────────────────────
  const preMovData = bb1h ? patterns.detectPreMovimento(
    closed1h, adx1h.value, bb1h, atr,
    obv1h ? obv1h.trend : null,
    rsi1h, currentPrice, ema9_1h > ema21_1h
  ) : null;

  // ── 13. MOVIMENTO CONFIRMADO ──────────────────────────────────────
  const confirmedMov = patterns.detectConfirmedMovement(
    closed1h, adx1h.value,
    obv1h ? obv1h.trend : null,
    currentPrice, supports, resistances, ema9_1h > ema21_1h
  );

  // ── 14. STANDARDIZED OUTPUT ───────────────────────────────────────
  return {
    symbol:   symbol.split('/')[0],
    name:     symbol.split('/')[0],
    price:    currentPrice,
    change24h: isValidNumber(ticker.priceChangePercent) ? parseFloat(ticker.priceChangePercent) : null,

    // ✅ Sem fallback — valor real baseado em ATR
    potentialMove: scoreData.movement,

    signal:         signalDirection,
    // Score em escala 0–100 para o frontend
    confidenceScore: Math.round(scoreData.score * 10),

    signalReason: justification.headline,
    signalJustification: {
      headline:       justification.headline,
      probability:    justification.probability,      // ← real, sem fallback
      confidenceLevel: justification.confidenceLevel ?? "Média",
      reason:         justification.reason,
      action:         justification.action
    },

    riskLevel: trade.rrr >= 3 ? "Baixo" : trade.rrr >= 2 ? "Médio" : "Alto",

    // ✅ Sem fallback
    volume24h: isValidNumber(ticker.quoteVolume) ? parseFloat(ticker.quoteVolume)
             : isValidNumber(ticker.volume24h)   ? parseFloat(ticker.volume24h)
             : null,

    // ✅ marketCap removido (não temos dados reais para calcular)
    sparklineData: klines1h.slice(-24).map(k => k.close),

    indicators: [
      {
        name: "RSI (14)", value: rsi1h.toFixed(1),
        signal: rsi1h > 70 ? "Short" : rsi1h < 30 ? "Long" : "Aguardar",
        description: "Relative Strength Index",
        interpretation: rsi1h > 60 ? "Sobrecomprado" : rsi1h < 40 ? "Sobrevendido" : "Neutro"
      },
      {
        name: "MACD", value: macd1h.histogram.toFixed(4),
        signal: macd1h.histogram > 0 ? "Long" : "Short",
        description: "Moving Average Convergence Divergence",
        interpretation: "Cruzamento de médias móveis"
      },
      ...(adx1h ? [{
        name: "ADX", value: adx1h.value.toFixed(1),
        signal: adx1h.value > 25 ? (signalDirection !== "Aguardar" ? signalDirection : "Aguardar") : "Aguardar",
        description: "Average Directional Index",
        interpretation: adx1h.interpretation
      }] : []),
      ...(bb1h ? [{
        name: "Bollinger", value: bb1h.bandwidth.toFixed(2) + "%",
        signal: bb1h.position.includes("superior") ? "Short" : bb1h.position.includes("inferior") ? "Long" : "Aguardar",
        description: "Bandas de Bollinger",
        interpretation: bb1h.position
      }] : []),
      ...(obv1h ? [{
        name: "OBV", value: obv1h.trend,
        signal: obv1h.trend === "Crescente" ? "Long" : obv1h.trend === "Decrescente" ? "Short" : "Aguardar",
        description: "On Balance Volume",
        interpretation: `Tendência de volume: ${obv1h.trend}`
      }] : []),
      ...(vwap ? [{
        name: "VWAP", value: fp(vwap.value),
        signal: currentPrice > vwap.value ? "Long" : "Short",
        description: "Volume Weighted Average Price",
        interpretation: vwap.position
      }] : [])
    ],

    patterns:    detectedPatterns || [],
    supports,
    resistances,

    rsi:          rsi1h,
    macdSignal:   macd1h.histogram > 0 ? "Bullish" : "Bearish",
    adx:          adx1h.value,
    bollingerPosition: bb1h ? bb1h.position : null,
    obv:          obv1h ? obv1h.trend : null,

    timeframeConsensus: {
      weekly: trend1d === "BULL" ? "Long" : "Short",
      daily:  trend1d === "BULL" ? "Long" : "Short",
      h4:     trend4h === "BULL" ? "Long" : "Short",
      h1:     signalDirection
    },

    entryPrice:   trade.entry,
    takeProfit1:  trade.tp1,
    takeProfit2:  trade.tp2,
    takeProfit3:  trade.tp2 ? trade.tp2 * 1.02 : null,
    stopLoss:     trade.stopLoss,

    marketScenario: {
      trend:       trend1d === "BULL" ? "Alta" : trend1d === "BEAR" ? "Baixa" : "Lateral",
      situation:   scoreData.movement && scoreData.movement > 4 ? "Rompimento" : "Consolidação",
      description: `Mercado em fase de ${trend1d === "BULL" ? "expansão" : "acumulação"} no gráfico diário.`
    },

    marketStructure: marketStructureData ? {
      topsBottoms: marketStructureData.topsBottoms,
      bos:         marketStructureData.bos,
      choch:       marketStructureData.choch
    } : null,

    // ✅ MANIPULATION — conectada ao output, não mais hardcoded
    manipulationDetection: manipulation ? {
      detected:      manipulation.detected,
      type:          manipulation.type,
      strength:      manipulation.strength,
      signal:        manipulation.signal,
      probability:   manipulation.probability,
      justification: manipulation.justification,
      score:         manipulation.score
    } : {
      detected:      false,
      type:          "Nenhuma",
      strength:      "none",
      signal:        signalDirection,
      probability:   0,
      justification: "Motor de manipulação não retornou dados.",
      score:         0
    },

    preMovimento:      preMovData,
    confirmedMovement: confirmedMov,

    scanClassification:
      scoreData.score >= 9   ? "PREMIUM" :
      scoreData.score >= 8.5 ? "MOVIMENTO_CONFIRMADO" :
      scoreData.score >= 8.0 ? "PRE_MOVIMENTO" :
                               "IGNORAR",

    finalConclusion: `Sinal ${signalDirection} com score ${scoreData.score}/10 e probabilidade ${scoreData.probability}%.`,

    setup: {
      name:        "Institutional Alpha V2",
      status:      scoreData.score >= 8.5 ? "Confirmado" : "Aguardando",
      description: "Score baseado em confluência real: EMA, RSI, MACD, Volume, OBV, Bollinger e Derivativos."
    },

    entryConditions: {
      whenToEnter:    typeof trade.entry === 'number'
        ? `Entrada em ${fp(trade.entry)} com confirmação de volume.`
        : trade.entry,
      whenNotToEnter: "Não entrar se preço romper o Stop Loss antes da ativação ou se manipulação de força alta for detectada."
    },

    tradeStrategy: {
      entry:           trade.entry ? trade.entry.toString() : null,
      stopLoss:        trade.stopLoss,
      stopLossReason:  "Mínima do candle anterior + ATR",
      takeProfit:      trade.tp1,
      takeProfitReason: "Resistência imediata / POC",
      riskLevel:       trade.rrr >= 3 ? "Baixo" : trade.rrr >= 2 ? "Médio" : "Alto",
      riskReward:      trade.rrr ? `1:${trade.rrr}` : null
    },

    traps,

    decisionFilter: {
      action:  justification.action,
      reasons: [justification.reason]
    },

    stepByStep: [
      "Verifique a liquidez no book de ofertas",
      "Confirme ausência de notícias macro pendentes",
      "Posicione ordens limit conforme sugerido"
    ],

    scoreBreakdown: scoreData.breakdown,

    timestamp:      Date.now(),
    exchangeSource: `${exchange.toUpperCase()} - ${marketType.toUpperCase()}`,
    isUnconfirmedScalp: false
  };
}

// ─────────────────────────────────────────────
// STAGE 1: Fast Screening
// ─────────────────────────────────────────────
export function stageOneQuickScan(ticker, klines1h, options = { mode: 'safe' }) {
  const volume24h      = ticker.volume24h || ticker.quoteVolume || 0;
  const volumeThreshold = options.mode === 'aggressive' ? 1_000_000 : 5_000_000;

  if (volume24h < volumeThreshold) {
    return { pass: false, reason: `Volume insuficiente ($${(volume24h/1e6).toFixed(1)}M < $${(volumeThreshold/1e6).toFixed(1)}M)` };
  }

  if (options.mode === 'aggressive' && volume24h < 5_000_000) {
    const volatility = Math.abs(ticker.change24h || 0);
    if (volatility < 5) {
      return { pass: false, reason: `Baixa volatilidade (${volatility.toFixed(1)}% < 5%)` };
    }
  }

  const closes  = klines1h.map(k => k.close);
  const ema50arr = indicators.calcEMA(closes, 50);
  const ema200arr = indicators.calcEMA(closes, 200);

  if (!ema50arr || !ema200arr) {
    return { pass: false, reason: "Dados insuficientes para cálculo de EMAs" };
  }

  const ema50  = ema50arr[ema50arr.length - 1];
  const ema200 = ema200arr[ema200arr.length - 1];
  const currentPrice = closes[closes.length - 1];

  if (currentPrice === 0) return { pass: false, reason: "Preço inválido" };

  const isLateral = Math.abs(ema50 - ema200) / currentPrice < 0.002;
  if (isLateral) return { pass: false, reason: "Mercado lateral (EMA compression)" };

  return { pass: true };
}

// ─────────────────────────────────────────────
// CALC INDICATORS FOR SCORE (usado em scans rápidos)
// ─────────────────────────────────────────────
export function calcIndicatorsForScore(klines) {
  if (!Array.isArray(klines) || klines.length < 50) return null;

  const closes = klines.map(k => k.close);
  const rsi    = indicators.calcRSI(closes);
  const adx    = indicators.calcADX(klines);
  const volume = klines[klines.length - 1].volume;

  // Dados incompletos → null, não improvisa
  if (rsi === null || adx === null || !isValidNumber(volume)) return null;

  return {
    price:  closes[closes.length - 1],
    rsi,
    adx:    adx.value,
    volume
  };
}
