import * as indicators from './indicators.js';
import * as patterns from './patterns.js';
import * as smartMoney from './smartMoney.js';
import { detectReversal } from './reversalDetector.js';
import { getMultiTFReversalConfluence } from './multiTFConfluence.js';
import { macroService } from './macroService.js';
import { generateDetailedReasoning } from './detailedReasoning.js';
import { fp } from '../../utils/formatter.js';

export async function analyzeAsset(symbol, data, exchange = "binance", marketType = "spot", mode = "safe") {
  const { 
    ticker, 
    klines5m, klines15m, klines1h, klines4h, klines1d, 
    derivatives 
  } = data;

  const currentPrice = ticker.lastPrice || (klines1h[klines1h.length - 1].close);
  const macro = macroService.getMacroData();
  
  // Anti-Repainting: Isolar apenas velas fechadas
  const closed1d = klines1d.slice(0, -1);
  const closed4h = klines4h.slice(0, -1);
  const closed1h = klines1h.slice(0, -1);
  const closed15m = klines15m.slice(0, -1);
  const closed5m = klines5m.slice(0, -1);

  // 1. Cálculos de Indicadores Clássicos (Para a UI e Gatilhos)
  const closes1h = closed1h.map(k => k.close);
  const rsi1h = indicators.calcRSI(closes1h);
  const macdData = indicators.calcMACD(closes1h);
  const adxData = indicators.calcADX(closed1h);
  const bbData = indicators.calcBollingerBands(closes1h);
  const atr = indicators.calcATR(closed1h);
  
  // 2. Detecção de Reversão e Confluência (Lógica Anterior)
  const rsiArray = indicators.calcRSI(closes1h, 14, true);
  const macdArrays = indicators.calcMACD(closes1h, true);
  const reversal = detectReversal(closed5m, closed15m, closed1h, closed4h, {
    rsi: rsiArray,
    macdHistogram: macdArrays?.histogram
  });
  const multiTF = getMultiTFReversalConfluence(closed5m, closed15m, closed1h, closed4h, closed1d);

  // 3. ─── PIPELINE SMART MONEY RADAR (A NOVA ESPECIFICAÇÃO) ─────────────────
  const stage1_1d = smartMoney.detectStructure(closed1d, '1d');
  const stage1_4h = smartMoney.detectStructure(closed4h, '4h');
  const stage1_1h = smartMoney.detectStructure(closed1h, '1h');
  const stage2 = smartMoney.detectLiquidity(closed1h) || { liquidityZones: [], stopHuntDetected: false, nearestLiquidityAbove: currentPrice * 1.05, nearestLiquidityBelow: currentPrice * 0.95 };
  const stage3 = smartMoney.detectSmartMoneyZones(closed1h) || { orderBlocks: [], fairValueGaps: [] };
  const stage4 = smartMoney.detectDerivativesAndVolume(closed1h, ticker, derivatives);
  const stage5 = smartMoney.detectPatterns(closed1h, stage1_1h);

  const stages = { stage1: stage1_4h, stage2, stage3, stage4, stage5 };
  const smcScore = smartMoney.calculateFinalScore(stages);
  const aiResult = smartMoney.getAiSignal(closed1h, smcScore, stages);

  // 4. Mapeamento Final (Híbrido)
  const baseSymbol = symbol.includes('/') ? symbol.split('/')[0] : symbol.replace("USDT", "");
  
  // Ajuste de Sinais para Compatibilidade
  let finalSignal = aiResult.signal === 'LONG' ? 'Long' : aiResult.signal === 'SHORT' ? 'Short' : 'Aguardar';
  
  const result = {
    symbol: baseSymbol,
    name: baseSymbol,
    price: currentPrice,
    change24h: ticker.priceChangePercent ? parseFloat(ticker.priceChangePercent) : (ticker.change24h || 0),
    volume24h: ticker.quoteVolume ? parseFloat(ticker.quoteVolume) : 0,
    marketType,
    exchangeSource: exchange,
    
    // Core Signals (Baseados no SMC Score)
    signal: finalSignal,
    confidenceScore: smcScore * 10,
    riskLevel: smcScore >= 8 ? 'Baixo' : smcScore >= 6 ? 'Médio' : 'Alto',
    potentialMove: parseFloat((Math.abs(aiResult.takeProfit1 - currentPrice) / currentPrice * 100).toFixed(2)),
    
    // UI: Cenário e Estratégia
    marketScenario: {
      trend: stage1_4h.trend === 'bullish' ? 'Alta' : stage1_4h.trend === 'bearish' ? 'Baixa' : 'Lateral',
      situation: stage1_4h.structure,
      description: `Estrutura dominante (SMC) em 4H está ${stage1_4h.trend}. Alvos institucionais em ${aiResult.takeProfit1.toFixed(2)}.`
    },
    
    tradeStrategy: {
      entry: aiResult.entry > 0 ? `Entrada em ${aiResult.entry.toFixed(2)} (Midpoint OB)` : `Aguardar confirmação`,
      takeProfit: aiResult.takeProfit1,
      stopLoss: aiResult.stopLoss,
      riskReward: aiResult.riskRewardRatio.toFixed(2),
      riskLevel: smcScore >= 8 ? 'Conservador' : 'Agressivo',
      takeProfitReason: "Liquidez Institucional HTF",
      stopLossReason: "Abaixo da Estrutura de OB"
    },

    // UI: Indicadores Detalhados (Restaurados)
    indicators: [
      { name: 'RSI (14)', value: rsi1h?.toFixed(2) || '50.00', signal: rsi1h > 60 ? 'Long' : rsi1h < 40 ? 'Short' : 'Neutral', interpretation: rsi1h > 70 ? 'Sobrecompra' : rsi1h < 30 ? 'Sobrecompra' : 'Normal' },
      { name: 'ADX Trend', value: adxData?.value.toFixed(2) || '20.00', signal: 'Neutral', interpretation: adxData?.interpretation || 'Lateral' },
      { name: 'Vol. Strength', value: stage4.volumeStrength, signal: stage4.volumeStrength === 'STRONG' ? 'Long' : 'Neutral' },
      { name: 'OI Conf.', value: stage4.oiConfirmation, signal: stage4.oiConfirmation.includes('BULLISH') ? 'Long' : 'Neutral' }
    ],

    // UI: Padrões e Armadilhas
    patterns: stage5.patterns.map(p => ({
      name: p.name,
      type: p.type,
      direction: p.direction,
      confidence: 85,
      description: `Padrão detectado via motor Smart Money Radar.`
    })),
    
    smartMoneyData: {
      orderBlocks: stage3.orderBlocks,
      fairValueGaps: stage3.fairValueGaps,
      liquidityZones: stage2.liquidityZones,
      structure: stage1_1h
    },

    supports: stage3.orderBlocks.filter(ob => ob.type === 'bullish').map(ob => ob.bottom),
    resistances: stage3.orderBlocks.filter(ob => ob.type === 'bearish').map(ob => ob.top),
    traps: stage2.stopHuntDetected ? [{ type: 'Stop Hunt', description: 'Liquidez capturada em zona de topos/fundos iguais.' }] : [],
    
    // Passo a Passo e Justificativa IA
    stepByStep: [
      `1. Verifique se o preço respeita a Order Block em ${aiResult.entry.toFixed(2)}`,
      `2. Confirme se o Open Interest (${stage4.oiConfirmation}) corrobora o movimento`,
      `3. Monitore o RSI (${rsi1h?.toFixed(1)}) para evitar entradas esticadas`,
      `4. Alvo principal na Liquidez HTF em ${aiResult.takeProfit1.toFixed(2)}`
    ],

    detailedAnalysis: generateDetailedReasoning({
      symbol: baseSymbol,
      price: currentPrice,
      trend1d: stage1_1d.trend.toUpperCase(),
      trend4h: stage1_4h.trend.toUpperCase(),
      indicators: { rsi: rsi1h, macdHistogram: macdData?.histogram },
      trade: { entry: aiResult.entry, tp1: aiResult.takeProfit1, tp2: aiResult.takeProfit2, stopLoss: aiResult.stopLoss },
      structure: {
        supports: stage3.orderBlocks.filter(ob => ob.type === 'bullish').map(ob => ob.bottom),
        resistances: stage3.orderBlocks.filter(ob => ob.type === 'bearish').map(ob => ob.top)
      },
      scoreData: { score: smcScore }
    })
  };

  return result;
}

/**
 * ESTÁGIO 1: Screening Rápido (Triagem para Varredura)
 * Usado pelo ScanningService para filtrar ativos antes da análise completa.
 */
export function stageOneQuickScan(asset, klines, options = {}) {
  if (!klines || klines.length < 20) return { pass: false, reason: "Dados insuficientes" };
  
  const mode = options.mode || 'safe';
  const structure = smartMoney.detectStructure(klines, '1h');
  
  // Filtro de Tendência (Modo Seguro)
  if (mode === 'safe' && structure.trend === 'ranging') {
    return { pass: false, reason: "Mercado lateral (SMC Neutral)" };
  }

  // Filtro de Volatilidade Mínima
  const lastCandle = klines[klines.length - 1];
  const avgRange = klines.slice(-10).reduce((sum, k) => sum + (k.high - k.low), 0) / 10;
  const minVolThreshold = lastCandle.close * 0.001; // 0.1% de range médio

  if (avgRange < minVolThreshold) {
    return { pass: false, reason: "Baixa volatilidade institucional" };
  }

  return { pass: true, reason: "Estrutura de mercado válida" };
}
