import * as indicators from './indicators.js';
import * as patterns from './patterns.js';
import * as strategy from './strategy.js';
import { detectReversal } from './reversalDetector.js';
import { getMultiTFReversalConfluence } from './multiTFConfluence.js';
import { macroService } from './macroService.js';
import { generateDetailedReasoning } from './detailedReasoning.js';
import logger from '../../utils/logger.js';
import { fp } from '../../utils/formatter.js';

// Alias global para compatibilidade com códigos legados/copiados
const formatCurrency = fp;

/**
 * Professional Institutional Analysis Engine
 * Hierarchy: 1D+4H (Trend) -> 1H+15M (Signal) -> 5M (Entry)
 */

export async function analyzeAsset(symbol, data, exchange = "binance", marketType = "spot", mode = "safe") {
  const { 
    ticker, 
    klines5m, klines15m, klines1h, klines4h, klines1d, 
    derivatives 
  } = data;

  const currentPrice = ticker.lastPrice || (klines1h[klines1h.length - 1].close);
  const macro = macroService.getMacroData();

  // Anti-Repainting: Isolar apenas velas fechadas para cálculo de posição
  const closed1d = klines1d.slice(0, -1);
  const closed4h = klines4h.slice(0, -1);
  const closed1h = klines1h.slice(0, -1);
  const closed15m = klines15m.slice(0, -1);
  const closed5m = klines5m.slice(0, -1);

  // 1. Trend Analysis (1D + 4H)
  const closes1d = closed1d.map(k => k.close);
  const ema50_1d = (indicators.calcEMA(closes1d, 50) || []).pop() || currentPrice;
  const ema200_1d = (indicators.calcEMA(closes1d, 200) || []).pop() || currentPrice;
  const trend1d = currentPrice > ema50_1d && ema50_1d > ema200_1d ? "BULL" : currentPrice < ema50_1d && ema50_1d < ema200_1d ? "BEAR" : "LATERAL";

  const closes4h = closed4h.map(k => k.close);
  const ema50_4h = (indicators.calcEMA(closes4h, 50) || []).pop() || currentPrice;
  const trend4h = currentPrice > ema50_4h ? "BULL" : "BEAR";

  // 2. Signal Generation (1H + 15M)
  const closes1h = closed1h.map(k => k.close);
  const rsi1h = indicators.calcRSI(closes1h);
  const macdData = indicators.calcMACD(closes1h);
  const stochData = indicators.calcStochastic(closed1h);
  const adxData = indicators.calcADX(closed1h);
  const vp = indicators.calcVolumeProfileLite(closed1h);
  const atr = indicators.calcATR(closed1h);
  const obvData = indicators.calcOBV(closed1h);
  const bbData = indicators.calcBollingerBands(closes1h);

  const ema9_1h = (indicators.calcEMA(closes1h, 9) || []).pop() || currentPrice;
  const ema21_1h = (indicators.calcEMA(closes1h, 21) || []).pop() || currentPrice;
  const ema50_1h = (indicators.calcEMA(closes1h, 50) || []).pop() || currentPrice;
  const ema200_1h = (indicators.calcEMA(closes1h, 200) || []).pop() || currentPrice;

  // 2.1 Reversal Detection (Arrays for analysis)
  const rsiArray = indicators.calcRSI(closes1h, 14, true);
  const macdArrays = indicators.calcMACD(closes1h, true);
  const stochRsiArray = indicators.calcStochRSI(closes1h);
  const atrArray = indicators.calcATR(closed1h, 14, true);
  const bbArrays = indicators.calcBollingerBands(closes1h, 20, true);
  const obvValues = obvData?.values || [];

  const reversal = detectReversal(closed5m, closed15m, closed1h, closed4h, {
    rsi: rsiArray,
    macdHistogram: macdArrays?.histogram,
    stochRsi: stochRsiArray,
    atr: atrArray,
    bollingerBands: bbArrays,
    obv: obvValues
  });

  const multiTF = getMultiTFReversalConfluence(closed5m, closed15m, closed1h, closed4h, closed1d);

  let signalDirection = "Aguardar";
  
  // Condições Bullish (Relaxadas para permitir entradas antecipadas)
  if (trend4h === "BULL") {
    if (trend1d === "BULL" || (rsi1h || 50) > 55) signalDirection = "Long";
  }
  
  // Condições Bearish (Relaxadas)
  if (trend4h === "BEAR") {
    if (trend1d === "BEAR" || (rsi1h || 50) < 45) signalDirection = "Short";
  }

  // 3. Entry Validation (5M)
  const closes5m = closed5m.map(k => k.close);
  const rsi5m = indicators.calcRSI(closes5m);
  if (signalDirection === "Long" && (rsi5m || 50) > 70) signalDirection = "Aguardar"; // Overbought on entry TF
  if (signalDirection === "Short" && (rsi5m || 50) < 30) signalDirection = "Aguardar"; // Oversold on entry TF

  // 4. Structure & Patterns
  const srData = patterns.findSupportsResistances(closed1h, currentPrice) || { supports: [], resistances: [] };
  const supports = srData.supports;
  const resistances = srData.resistances;
  
  const detectedPatterns = patterns.detectPatterns(closed1h, rsi1h, macdData) || [];
  
  const manipData = patterns.detectManipulationEngine(closed1h, signalDirection, supports, resistances) || {
    detected: false,
    type: "Nenhuma",
    signal: signalDirection,
    probability: 0,
    justification: "Dados insuficientes para análise de manipulação.",
    score: 0
  };

  const lastCandle = closed1h[closed1h.length - 1] || klines1h[0];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 1e-6;
  const candleRange = lastCandle.high - lastCandle.low || 1e-6;
  const candleQuality = (body / candleRange) >= 0.6;

  // 5. Scoring
  const scoreData = strategy.calculateInstitutionalScore({
    klines: closed1h,
    indicators: {
      price: currentPrice,
      rsi: rsi1h,
      macdHistogram: macdData?.histogram || null,
      stochK: stochData?.k || null,
      stochD: stochData?.d || null,
      adx: adxData?.value || null,
      ema9: ema9_1h,
      ema21: ema21_1h,
      ema50: ema50_1h,
      ema200: ema200_1h,
      vp: vp || { poc: currentPrice },
      atr: atr,
      obvTrend: obvData?.trend || "Estável",
      bb: bbData
    },
    derivatives: {
      isAvailable: derivatives && derivatives.fundingRate !== "indisponível",
      fundingRate: derivatives ? derivatives.fundingRate : 0,
      openInterest: derivatives ? derivatives.openInterest : 0
    },
    structure: {
      supports,
      resistances,
      candleQuality,
      patterns: detectedPatterns,
      distToSupport: Math.abs(currentPrice - (supports[0] || 0)),
      distToRes: Math.abs((resistances[0] || Infinity) - currentPrice)
    },
    signalDirection: manipData.detected ? manipData.signal : signalDirection,
    reversal,
    multiTF,
    mode
  });

  // 6. Strategy & Management
  const trade = strategy.buildTradeStrategy(
    scoreData?.gatekeeperRejected ? "Aguardar" : manipData.signal, 
    currentPrice, 
    supports, 
    resistances, 
    atr || (currentPrice * 0.02), 
    vp || { poc: currentPrice }
  );

  const justification = strategy.buildSignalJustification(
    scoreData?.gatekeeperRejected ? "Aguardar" : manipData.signal, 
    scoreData, 
    macro, 
    trade?.rrr || 0
  );
  
  // 6.1 Detailed Strategic Reasoning
  const detailedAnalysis = generateDetailedReasoning({
    symbol: symbol.split('/')[0],
    price: currentPrice,
    trend1d,
    trend4h,
    indicators: {
      rsi: rsi1h,
      macdHistogram: macdData?.histogram,
      ema9: ema9_1h,
      ema21: ema21_1h,
      ema50: ema50_1h,
      ema200: ema200_1h
    },
    patterns: detectedPatterns,
    structure: {
      supports,
      resistances,
      topsBottoms: scoreData?.topsBottoms,
      bos: scoreData?.bos,
      choch: scoreData?.choch
    },
    trade,
    manipulation: manipData,
    scoreData
  });

  // 7. Standardized Output (Aligned with Frontend CryptoAsset Interface)
  return {
    symbol: symbol.split('/')[0],
    name: symbol.split('/')[0],
    price: currentPrice,
    change24h: ticker.priceChangePercent ? parseFloat(ticker.priceChangePercent) : (ticker.change24h || 0),
    potentialMove: trade?.potential || scoreData?.movement || 5.0,
    signal: scoreData?.isPreReversal ? "PRE_REVERSAL" : (scoreData?.gatekeeperRejected ? "Aguardar" : (manipData.signal || "Aguardar")),
    confidenceScore: scoreData?.isPreReversal ? scoreData.reversalScore : (scoreData ? Math.round(scoreData.score * 10) : 0),
    signalReason: scoreData?.isPreReversal 
      ? `POTENCIAL REVERSÃO: ${scoreData.reversalDirection === 'Long' ? 'Fundo' : 'Topo'} detectado.`
      : (justification?.headline || "Aguardando confluência institucional."),
    signalJustification: {
      headline: justification?.headline || "Análise técnica em andamento.",
      probability: justification?.probability || scoreData?.probability || 50,
      confidenceLevel: justification?.confidenceLevel || (scoreData?.score >= 8 ? "Média" : "Baixa"),
      indicators: justification?.indicators || [],
      riskNote: justification?.riskNote || "Gerenciamento de risco institucional obrigatório.",
      atrNote: justification?.atrNote || `Volatilidade baseada em ATR: ${atr ? atr.toFixed(4) : 'calculando...'}.`,
      filteredReasons: justification?.filteredReasons || (scoreData?.gatekeeperRejected ? ["Baixa confluência técnica", "Risco elevado para o modo atual"] : [])
    },
    riskLevel: trade?.riskLevel || "Médio",
    volume24h: (ticker.quoteVolume || ticker.volume24h || ticker.volume) ? parseFloat(ticker.quoteVolume || ticker.volume24h || ticker.volume) : 0,
    marketCap: 0,
    sparklineData: klines1h.slice(-24).map(k => k.close),
    indicators: [
      { name: "RSI (14)", value: rsi1h ? rsi1h.toFixed(1) : "N/A", signal: rsi1h > 70 ? "Short" : rsi1h < 30 ? "Long" : "Aguardar", description: "Relative Strength Index", interpretation: rsi1h > 60 ? "Sobrecomprado" : rsi1h < 40 ? "Sobrevendido" : "Neutro" },
      { name: "MACD", value: macdData ? macdData.histogram.toFixed(4) : "N/A", signal: macdData?.histogram > 0 ? "Long" : "Short", description: "Moving Average Convergence Divergence", interpretation: "Cruzamento de médias móveis" },
      { name: "EMA 9/21", value: `${ema9_1h.toFixed(2)} / ${ema21_1h.toFixed(2)}`, signal: ema9_1h > ema21_1h ? "Long" : "Short", description: "Médias Móveis Exponenciais Curtas", interpretation: ema9_1h > ema21_1h ? "Cruzamento de Alta" : "Cruzamento de Baixa" },
      { name: "ADX (14)", value: adxData ? adxData.value.toFixed(1) : "N/A", signal: (adxData?.value || 0) > 25 ? "Aguardar" : "Aguardar", description: "Average Directional Index (Força da Tendência)", interpretation: (adxData?.value || 0) > 25 ? "Tendência Forte" : "Tendência Fraca/Lateral" },
      { name: "Bollinger", value: bbData ? bbData.position : "N/A", signal: bbData?.position === 'Abaixo' ? "Long" : bbData?.position === 'Acima' ? "Short" : "Aguardar", description: "Bandas de Bollinger", interpretation: `Preço em zona ${bbData?.position || 'neutra'}` }
    ],
    patterns: detectedPatterns,
    supports: supports,
    resistances: resistances,
    rsi: rsi1h,
    macdSignal: (macdData?.histogram || 0) > 0 ? "Bullish" : "Bearish",
    adx: adxData?.value || 0,
    bollingerPosition: bbData?.position || "Neutro",
    obv: obvData?.trend || "Estável",
    timeframeConsensus: {
      weekly: trend1d === "BULL" ? "Long" : "Short",
      daily: trend1d === "BULL" ? "Long" : "Short",
      h4: trend4h === "BULL" ? "Long" : "Short",
      h1: scoreData?.gatekeeperRejected ? "Aguardar" : signalDirection
    },
    entryPrice: trade?.entry || currentPrice,
    takeProfit1: trade?.tp1 || (signalDirection === "Long" ? currentPrice * 1.03 : currentPrice * 0.97),
    takeProfit2: trade?.tp2 || (signalDirection === "Long" ? currentPrice * 1.06 : currentPrice * 0.94),
    takeProfit3: trade?.tp2 ? trade.tp2 * 1.02 : (signalDirection === "Long" ? currentPrice * 1.10 : currentPrice * 0.90),
    stopLoss: trade?.stopLoss || (signalDirection === "Long" ? currentPrice * 0.97 : currentPrice * 1.03),
    marketScenario: {
      trend: trend1d === "BULL" ? "Alta" : (trend1d === "BEAR" ? "Baixa" : "Lateral"),
      situation: scoreData?.score >= 8.5 ? "Impulso Confirmado" : "Consolidação/Aguardar",
      description: `Mercado em fase de ${trend1d === "BULL" ? "expansão" : (trend1d === "BEAR" ? "distribuição" : "acumulação")} no gráfico diário. Tendência 4H está ${trend4h}.`
    },
    marketStructure: {
      topsBottoms: trend1d === "BULL" ? "Ascendentes" : "Descendentes",
      bos: trend1d === "BULL" ? "Rompimento de alta confirmado" : "Sem rompimento claro",
      choch: "Mudança de caráter identificada"
    },
    setup: {
      name: "Institutional Alpha V1",
      status: scoreData?.score > 7 ? "Confirmado" : "Aguardando",
      description: `Setup baseado em confluência de SMMA e Volume Profile. ${scoreData?.gatekeeperRejected ? "No momento as confluências são insuficientes para entrada segura." : "Sinal validado pelo motor institucional."}`
    },
    entryConditions: {
      whenToEnter: trade?.entry && typeof trade.entry === 'number' 
        ? `Entrada ideal em $${trade.entry.toFixed(currentPrice < 1 ? 6 : 2)} com confirmação de volume.`
        : "Aguarde o preço atingir uma zona de valor (POC ou Suporte/Resistência).",
      whenNotToEnter: "Evite entrar se o preço romper o Stop Loss antes da ativação ou se houver alta volatilidade em notícias."
    },
    tradeStrategy: {
      entry: trade?.entry ? trade.entry.toString() : currentPrice.toString(),
      stopLoss: trade?.stopLoss || (signalDirection === "Long" ? currentPrice * 0.97 : currentPrice * 1.03),
      stopLossReason: "Mínima do candle anterior + ATR (Projeção)",
      takeProfit: trade?.tp1 || (signalDirection === "Long" ? currentPrice * 1.03 : currentPrice * 0.97),
      takeProfitReason: "Resistência imediata / POC (Projeção)",
      riskLevel: trade?.riskLevel || (scoreData?.score < 6 ? "Alto" : "Médio"),
      riskReward: trade?.rrr ? `1:${trade.rrr}` : "1:2 (Est.)"
    },
    traps: [],
    decisionFilter: {
      action: justification?.action || (scoreData?.score > 6 ? "Entrar" : "Esperar"),
      reasons: justification?.indicators && justification.indicators.length > 0 ? justification.indicators : ["Aguardando sinal claro na região de interesse"]
    },
    manipulationDetection: {
      manipulationDetected: manipData.detected,
      type: manipData.type,
      signal: manipData.signal,
      probability: manipData.probability,
      justification: manipData.justification,
      score: manipData.score
    },
    preMovimento: { 
      ativo: scoreData?.score >= 5 && scoreData?.score < 7, 
      score: scoreData ? Math.round(scoreData.score * 10) : 0, 
      direcaoProvavel: signalDirection.toUpperCase(), 
      intensidade: scoreData?.score >= 6 ? "MÉDIA" : "BAIXA", 
      status: "Aguardando rompimento institucional", 
      detalhes: [] 
    },
    reversalAnalysis: {
      isPreReversal: scoreData?.isPreReversal || false,
      reversalScore: scoreData?.reversalScore || 0,
      direction: scoreData?.reversalDirection || 'neutral',
      reasons: scoreData?.reversalReasons || []
    },
    confirmedMovement: { 
      ativo: scoreData?.score >= 7, 
      score: scoreData ? Math.round(scoreData.score * 10) : 0, 
      direcao: signalDirection.toUpperCase(), 
      forca: scoreData?.score >= 9 ? "FORTE" : "MODERADA", 
      status: "Tendência institucional validada", 
      detalhes: [] 
    },
    scanClassification: scoreData?.classification || "AGUARDANDO",
    finalConclusion: scoreData ? `Análise final indica um cenário de ${signalDirection === "Long" ? "Alta" : "Baixa"} com ${scoreData.score}% de confiança.` : "Dados insuficientes para conclusão final.",
    detailedAnalysis,
    stepByStep: [
      "Verifique a liquidez no book de ofertas",
      "Confirme se não há notícias macro pendentes (Calendário Econômico)",
      "Posicione ordens limit conforme sugerido na estratégia"
    ],
    timestamp: Date.now(),
    exchangeSource: `${exchange.toUpperCase()} - ${marketType.toUpperCase()}`,
    marketType: marketType,
    isUnconfirmedScalp: false
  };
}

/**
 * Stage 1: Fast Institutional Screening
 * Filters by volume and preliminary trend before deep analysis.
 */
export function stageOneQuickScan(ticker, klines1h, options = { mode: 'safe' }) {
  const volume24h = ticker.volume24h || ticker.quoteVolume || 0;
  const volumeThreshold = options.mode === 'aggressive' ? 1000000 : 5000000;

  if (volume24h < volumeThreshold) {
    return { pass: false, reason: `Volume insuficiente ($${(volume24h/1e6).toFixed(1)}M < $${(volumeThreshold/1e6).toFixed(1)}M)` };
  }

  // Filtro de Movimentação para Modo Agressivo (Se volume for < 5M, exige volatlidade)
  if (options.mode === 'aggressive' && volume24h < 5000000) {
    const volatility = Math.abs(ticker.change24h || 0);
    if (volatility < 5) {
      return { pass: false, reason: `Baixa Volatilidade (${volatility.toFixed(1)}% < 5%)` };
    }
  }

  const closes = klines1h.map(k => k.close);
  const ema50Result = indicators.calcEMA(closes, 50);
  const ema200Result = indicators.calcEMA(closes, 200);
  
  if (!ema50Result || !ema200Result) {
    return { pass: true }; // Se não há dados suficientes para as EMAs longas, deixa passar para análise profunda
  }

  const ema50 = ema50Result.pop();
  const ema200 = ema200Result.pop();
  const currentPrice = closes[closes.length - 1];

  // Filtro de mercado lateral (Stage 1) - Relaxado de 0.002 para 0.001 ou desativado em modo agressivo
  const lateralThreshold = options.mode === 'aggressive' ? 0.0005 : 0.0015;
  const isLateral = Math.abs(ema50 - ema200) / currentPrice < lateralThreshold;
  
  if (isLateral) {
    return { pass: false, reason: "Mercado Lateral (EMA Compression)" };
  }

  return { pass: true };
}

/**
 * Simplified calculation for scanning multiple assets
 */
export function calcIndicatorsForScore(klines) {
  if (!klines || klines.length < 50) return null;
  const closes = klines.map(k => k.close);
  return {
    price: closes[closes.length - 1],
    rsi: indicators.calcRSI(closes),
    adx: indicators.calcADX(klines).value,
    volume: klines[klines.length - 1].volume
  };
}
