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

      // 2. Estrutura de Mercado
      const structure = detectStructure(klines.slice(-20));

      // 3. Indicadores
      const rsi = calcRSI(closes, 14);
      const macd = calcMACD(closes);
      
      // 4. Força da Tendência
      const strength = calculateTrendStrength(closes, ema21, ema50, rsi, structure);

      // 🎯 CÁLCULO DOS GATILHOS (O QUE PRECISA ROMPER/PERDER)
      const lastPrice = closes[closes.length - 1];
      const recentHigh = Math.max(...highs.slice(-10));
      const recentLow = Math.min(...lows.slice(-10));

      results[tf] = {
        direction: getDirection(structure, lastPrice, ema21, ema50),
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
        support: recentLow,
        resistance: recentHigh,
        triggers: {
          bullish: {
            price: Math.max(recentHigh, ema21 * 1.01),
            condition: tf === '1M' ? 'Fechamento Mensal acima de' : tf === '1w' ? 'Rompimento Semanal de' : 'Pivô de Alta acima de',
            target: 'Confirmar Reversão de Alta'
          },
          bearish: {
            price: Math.min(recentLow, ema50 * 0.99),
            condition: 'Perda do Suporte em',
            target: 'Aceleração da Queda'
          }
        }
      };
    }

    return formatCompassOutput(results);
  } catch (error) {
    logger.error(`[MACO-COMPASS] Erro ao gerar bússola: ${error.message}`);
    return null;
  }
}

function detectStructure(klines) {
  const closes = klines.map(k => k[4]);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 10];
  if (last > prev) return 'HH/HL';
  if (last < prev) return 'LH/LL';
  return 'RANGE';
}

function calculateTrendStrength(closes, ema21, ema50, rsi, structure) {
  let score = 0;
  const lastPrice = closes[closes.length - 1];
  if (lastPrice > ema21) score += 25;
  if (lastPrice > ema50) score += 25;
  if (rsi > 50) score += 25;
  if (structure === 'HH/HL') score += 25;
  return score;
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

  let status = 'NEUTRO';
  let explanation = 'Mercado em zona de decisão, aguardando rompimento de níveis chave.';

  if (weekly.strength >= 75) {
    status = 'BULLISH';
    explanation = 'Tendência majoritária de alta. Foco em buscar retrações para entrada.';
  } else if (weekly.strength <= 25) {
    status = 'BEARISH';
    explanation = 'Pressão vendedora dominante no macro. Evite compras contra a tendência.';
  }

  return {
    summary: { 
      direction: weekly.direction, 
      strength: (daily.strength + weekly.strength + monthly.strength) / 3, 
      status, 
      explanation 
    },
    timeframes: { daily, weekly, monthly },
    requirements: {
      bullish: [
        { label: `Romper $${daily.triggers.bullish.price.toLocaleString()} (1D)`, met: daily.strength > 60 },
        { label: `Manter Semanal acima de $${weekly.triggers.bearish.price.toLocaleString()}`, met: weekly.strength > 50 },
        { label: `RSI Mensal > 50`, met: monthly.rsi > 50 }
      ],
      bearish: [
        { label: `Perder $${daily.triggers.bearish.price.toLocaleString()} (1D)`, met: daily.strength < 40 },
        { label: `MACD Semanal cruzar para baixo`, met: weekly.macd.histogram < 0 },
        { label: `Preço abaixo da EMA 21 Mensal`, met: monthly.ema.ema21 > monthly.ema.ema50 }
      ]
    },
    scenario: {
      primary: status === 'BULLISH' ? 'Continuação da alta buscando topos históricos.' : 'Busca por liquidez em níveis inferiores de suporte.',
      probability: { bullish: status === 'BULLISH' ? 65 : 35, bearish: status === 'BEARISH' ? 65 : 35, neutral: 20 },
      invalidation: `Fechamento semanal abaixo de $${weekly.triggers.bearish.price.toLocaleString()}`
    },
    altcoins: status === 'BULLISH' ? 'ALTA CONVICÇÃO: Altcoins tendem a performar bem.' : 'ALTA CAUTELA: Dominância do BTC pode sugar liquidez ou mercado cair em conjunto.'
  };
}
