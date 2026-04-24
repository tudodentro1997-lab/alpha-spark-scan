import * as indicators from './indicators.js';
import * as patterns from './patterns.js';
import * as smartMoney from './smartMoney.js';
import { detectReversal } from './reversalDetector.js';
import { getMultiTFReversalConfluence } from './multiTFConfluence.js';
import { macroService } from './macroService.js';
import { generateDetailedReasoning } from './detailedReasoning.js';
import { fundamentalService } from '../fundamentalService.js';
import { fp } from '../../utils/formatter.js';

export async function analyzeAsset(symbol, data, exchange = "binance", marketType = "spot", targetTimeframe = "1h") {
  const { 
    ticker, 
    klines5m, klines15m, klines1h, klines4h, klines1d, klines1w,
    derivatives 
  } = data;

  const currentPrice = ticker.lastPrice || (klines1h[klines1h.length - 1].close);
  
  // Seleção dinâmica do Timeframe Principal para a Engine
  let mainKlines;
  switch (targetTimeframe) {
    case '15m': mainKlines = klines15m; break;
    case '1h':  mainKlines = klines1h; break;
    case '4h':  mainKlines = klines4h; break;
    case '1d':  mainKlines = klines1d; break;
    case '1w':  mainKlines = klines1w || klines1d; break; // Fallback para 1d se 1w não disponível
    default:    mainKlines = klines1h;
  }

  // Anti-Repainting: Apenas velas fechadas do timeframe alvo
  const closedMain = mainKlines.slice(0, -1);
  const closed1d = klines1d.slice(0, -1);
  const closed4h = klines4h.slice(0, -1);

  // 1. Cálculos de Indicadores Clássicos
  const closesMain = closedMain.map(k => k.close);
  const rsiMain = indicators.calcRSI(closesMain);
  const adxData = indicators.calcADX(closedMain);
  const macdData = indicators.calcMACD(closesMain);

  // 3. ─── PIPELINE SMART MONEY RADAR (DINÂMICO) ─────────────────
  // A estrutura agora é detectada no timeframe que o usuário escolheu
  const stage1_target = smartMoney.detectStructure(closedMain, targetTimeframe);
  const stage1_1d = smartMoney.detectStructure(closed1d, '1d');
  
  const stage2 = smartMoney.detectLiquidity(closedMain) || { liquidityZones: [], stopHuntDetected: false, nearestLiquidityAbove: currentPrice * 1.05, nearestLiquidityBelow: currentPrice * 0.95 };
  const stage3 = smartMoney.detectSmartMoneyZones(closedMain) || { orderBlocks: [], fairValueGaps: [] };
  const stage4 = smartMoney.detectDerivativesAndVolume(closedMain, ticker, derivatives);
  const stage5 = smartMoney.detectPatterns(closedMain, stage1_target, targetTimeframe);

  const stages = { stage1: stage1_target, stage2, stage3, stage4, stage5 };
  const smcScore = smartMoney.calculateFinalScore(stages);
  const aiResult = smartMoney.getAiSignal(closedMain, smcScore, stages, targetTimeframe);

  // [GUARD CLAUSE] Prevenção contra vazamento silencioso de risco
  if (!aiResult.takeProfit1 || !aiResult.stopLoss) {
    logger.warn(`[RISK WARNING] VAZAMENTO SILENCIOSO DETECTADO - Asset: ${symbol}, Signal: ${aiResult.signal}, Trend: ${stage1_target.trend}, TP: ${aiResult.takeProfit1}, SL: ${aiResult.stopLoss}`);
  }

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
      trend: stage1_target.trend === 'bullish' ? 'Alta' : stage1_target.trend === 'bearish' ? 'Baixa' : 'Lateral',
      situation: stage1_target.structure,
      description: `Estrutura dominante (SMC) em ${targetTimeframe} está ${stage1_target.trend === 'bullish' ? 'em ALTA' : 'em BAIXA'}. Alvos institucionais projetados em ${aiResult.takeProfit1.toFixed(2)}.`
    },
    
    tradeStrategy: {
      entry: aiResult.entry > 0 ? `Entrada em ${aiResult.entry.toFixed(2)} (Preço Atual)` : `Aguardar confirmação`,
      takeProfit: aiResult.takeProfit1,
      stopLoss: aiResult.stopLoss,
      riskReward: aiResult.riskRewardRatio.toFixed(2),
      riskLevel: smcScore >= 8 ? 'Conservador' : 'Agressivo',
      takeProfitReason: "Liquidez Institucional HTF",
      stopLossReason: "Abaixo da Estrutura de OB",
      tpSource: aiResult.tpSource,
      lifecycle: aiResult.lifecycle || null
    },

    // UI: Indicadores Detalhados (Restaurados)
    indicators: [
      { name: `RSI (${targetTimeframe})`, value: rsiMain?.toFixed(2) || '50.00', signal: rsiMain > 60 ? 'Long' : rsiMain < 40 ? 'Short' : 'Neutral', interpretation: rsiMain > 70 ? 'Sobrecompra' : rsiMain < 30 ? 'Sobrevenda' : 'Normal' },
      { name: 'ADX Trend', value: adxData?.value.toFixed(2) || '20.00', signal: 'Neutral', interpretation: adxData?.interpretation || 'Lateral' },
      { name: 'Vol. Strength', value: stage4.volumeStrength, signal: stage4.volumeStrength === 'STRONG' ? 'Long' : 'Neutral' },
      { name: 'OI Conf.', value: stage4.oiConfirmation, signal: stage4.oiConfirmation.includes('BULLISH') ? 'Long' : 'Neutral' }
    ],

    // UI: Padrões e Armadilhas
    patterns: stage5.patterns.map(p => ({
      name: p.name,
      type: p.type,
      direction: p.direction,
      confidence: p.confidence,
      confirmed: p.confirmed,
      description: p.confirmed 
        ? `Padrão ${p.name} confirmado via rompimento estrutural.` 
        : `Formação de ${p.name} detectada. Aguardando confirmação.`
    })),
    
    smartMoneyData: {
      trend: stage1_target.trend,
      structure: stage1_target.structure,
      bosDetected: stage1_target.bos,
      chochDetected: stage1_target.choch,
      orderBlocks: stage3.orderBlocks.map(ob => ({
        type: ob.type,
        price: ob.midpoint.toFixed(2),
        range: `${ob.bottom.toFixed(2)} - ${ob.top.toFixed(2)}`,
        strength: ob.volume > 1.5 ? 'Forte' : 'Moderada'
      })),
      fvgs: stage3.fairValueGaps.map(fvg => ({
        type: fvg.type,
        gap: `${fvg.bottom.toFixed(2)} - ${fvg.top.toFixed(2)}`
      })),
      liquidityZones: stage2.liquidityZones.map(liq => ({
        price: liq.price.toFixed(2),
        type: liq.type
      }))
    },

    supports: stage3.orderBlocks.filter(ob => ob.type === 'bullish').map(ob => ob.bottom),
    resistances: stage3.orderBlocks.filter(ob => ob.type === 'bearish').map(ob => ob.top),
    traps: stage2.stopHuntDetected ? [{ type: 'Stop Hunt', description: 'Liquidez capturada em zona de topos/fundos iguais.' }] : [],
    
    // Passo a Passo e Justificativa IA
    stepByStep: [
      `1. Verifique se o preço respeita a Order Block em ${aiResult.entry.toFixed(2)}`,
      `2. Confirme se o Open Interest (${stage4.oiConfirmation}) corrobora o movimento`,
      `3. Monitore o RSI (${rsiMain?.toFixed(1)}) para evitar entradas esticadas`,
      `4. Alvo principal na Liquidez HTF em ${aiResult.takeProfit1.toFixed(2)}`
    ],

    // 5. Enriquecimento Fundamentalista (Deep Analysis)
    fundamentals: await fundamentalService.analyze(baseSymbol).catch(err => {
      logger.warn(`[FUNDAMENTAL] Falha ao buscar fundamentos para ${baseSymbol}: ${err.message}`);
      return null;
    }),

    detailedAnalysis: generateDetailedReasoning({
      symbol: baseSymbol,
      price: currentPrice,
      trend1d: stage1_1d.trend.toUpperCase(),
      trend4h: stage1_target.trend.toUpperCase(), // Usa o target como tendência dominante para o texto
      indicators: { rsi: rsiMain, macdHistogram: macdData?.histogram },
      trade: { entry: aiResult.entry, tp1: aiResult.takeProfit1, tp2: aiResult.takeProfit2, stopLoss: aiResult.stopLoss },
      structure: {
        supports: stage3.orderBlocks.filter(ob => ob.type === 'bullish').map(ob => ob.bottom),
        resistances: stage3.orderBlocks.filter(ob => ob.type === 'bearish').map(ob => ob.top)
      },
      scoreData: { score: smcScore },
      tradeContext: aiResult.tradeContext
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
