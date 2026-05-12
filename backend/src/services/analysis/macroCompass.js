import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import { calcRSI, calcMACD, calcEMA } from './indicators.js';

export async function getBTCMacroCompass() {
  try {
    const symbol = 'BTCUSDT';
    const timeframes = ['1d', '1w', '1M'];
    const results = {};

    for (const tf of timeframes) {
      const klines = await exchange.binanceFutures.fetchOHLCV(symbol, tf, undefined, 200);
      if (!klines || klines.length < 50) continue;

      const closes = klines.map(k => k[4]);
      const highs = klines.map(k => k[2]);
      const lows = klines.map(k => k[3]);
      const volumes = klines.map(k => k[5]);

      // 1. Médias Móveis
      const ema21Arr = calcEMA(closes, 21);
      const ema50Arr = calcEMA(closes, 50);
      const ema200Arr = calcEMA(closes, 200) || ema50Arr;
      
      const ema21 = ema21Arr ? ema21Arr[ema21Arr.length - 1] : closes[closes.length - 1];
      const ema50 = ema50Arr ? ema50Arr[ema50Arr.length - 1] : closes[closes.length - 1];
      const ema200 = ema200Arr ? ema200Arr[ema200Arr.length - 1] : ema50;

      // 2. Estrutura de Mercado (Simplificada para HH/HL)
      const structure = detectStructure(klines.slice(-20));

      // 3. Indicadores
      const rsi = calcRSI(closes, 14);
      const macd = calcMACD(closes);
      
      // 4. Força da Tendência (0-100)
      const strength = calculateTrendStrength(closes, ema21, ema50, rsi, structure);

      results[tf] = {
        direction: getDirection(structure, closes[closes.length - 1], ema21, ema50),
        strength,
        ema: { ema21, ema50, ema200 },
        rsi: rsi || 50,
        macd: { 
          value: macd?.macd || 0, 
          signal: macd?.signal || 0, 
          histogram: macd?.histogram || 0 
        },
        volume: getRelativeVolume(volumes),
        structure,
        support: Math.min(...lows.slice(-10)),
        resistance: Math.max(...highs.slice(-10))
      };
    }

    return formatCompassOutput(results);
  } catch (error) {
    logger.error(`[MACO-COMPASS] Erro ao gerar bússola: ${error.message}`);
    return null;
  }
}

function detectStructure(klines) {
  const last = klines[klines.length - 1];
  const prev = klines[klines.length - 2];
  
  if (last[2] > prev[2] && last[3] > prev[3]) return 'HH/HL'; // Bullish
  if (last[2] < prev[2] && last[3] < prev[3]) return 'LH/LL'; // Bearish
  return 'RANGE';
}

function calculateTrendStrength(closes, ema21, ema50, rsi, structure) {
  let score = 0;
  const current = closes[closes.length - 1];
  
  if (current > ema21) score += 20;
  if (ema21 > ema50) score += 20;
  if (rsi > 50) score += 20;
  if (structure === 'HH/HL') score += 40;
  
  if (structure === 'LH/LL') score -= 40;
  if (current < ema50) score -= 20;
  
  return Math.min(Math.max(score, 0), 100);
}

function getDirection(structure, price, ema21, ema50) {
  if (structure === 'HH/HL' && price > ema21) return 'ALTA';
  if (structure === 'LH/LL' && price < ema21) return 'BAIXA';
  return 'LATERAL';
}

function getRelativeVolume(volumes) {
  const last = volumes[volumes.length - 1];
  const avg = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  if (last > avg * 1.5) return 'ALTO';
  if (last < avg * 0.5) return 'BAIXO';
  return 'NORMAL';
}

function formatCompassOutput(data) {
  const daily = data['1d'];
  const weekly = data['1w'];
  const monthly = data['1M'];

  // Lógica de Conflito e Status Geral
  let direction = 'LATERAL';
  let status = 'NEUTRO';
  let explanation = 'Mercado aguardando definição de estrutura.';

  if (monthly.strength > 60 && weekly.strength > 60) {
    direction = 'ALTA';
    status = 'BULLISH';
    explanation = daily.strength < 40 ? 'Correção dentro de tendência maior de alta.' : 'Forte tendência de alta confirmada em múltiplos tempos.';
  } else if (monthly.strength < 40 && weekly.strength < 40) {
    direction = 'BAIXA';
    status = 'BEARISH';
    explanation = daily.strength > 60 ? 'Repique contra tendência principal de baixa.' : 'Forte pressão vendedora dominante.';
  }

  return {
    summary: { direction, strength: (daily.strength + weekly.strength + monthly.strength) / 3, status, explanation },
    timeframes: { daily, weekly, monthly },
    requirements: {
      bullish: [
        { label: 'Romper Resistência D', met: daily.rsi > 60 },
        { label: 'Fechar acima EMA 21W', met: weekly.ema.ema21 < data['1w'].ema.ema21 }, // Exemplo
        { label: 'MACD Cruzamento Positivo', met: daily.macd.histogram > 0 },
        { label: 'Volume Comprador Crescente', met: daily.volume === 'ALTO' }
      ],
      bearish: [
        { label: 'Perder Suporte D', met: daily.rsi < 40 },
        { label: 'Fechar abaixo EMA 21D', met: daily.ema.ema21 > daily.ema.ema50 },
        { label: 'MACD Histograma Negativo', met: daily.macd.histogram < 0 },
        { label: 'Volume Vendedor Elevado', met: daily.volume === 'ALTO' }
      ]
    },
    scenario: {
      primary: direction === 'ALTA' ? 'Continuação do movimento ascendente buscando resistências HTF.' : 'Teste de suportes majoritários em busca de liquidez.',
      probability: { bullish: 40, bearish: 40, neutral: 20 }, // Placeholder para lógica futura
      invalidation: 'Fechamento de candle abaixo do último fundo relevante.'
    },
    altcoins: status === 'BULLISH' ? 'FAVORÁVEL: Alocação em Longs permitida.' : 'CAUTELA: BTC em zona de risco, proteja posições.'
  };
}
