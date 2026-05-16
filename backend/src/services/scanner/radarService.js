import { Radar } from '../../models/Radar.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';
import { exchange } from '../exchange.js';
import { binanceExecutor } from '../binanceExecutor.js';
import { Settings } from '../../models/Settings.js';
import { riskGuard } from '../riskGuard.js';

const MAX_RADAR_SLOTS = 10;
const DEFAULT_ALPHA_ENTRY_SCORE = 85;
const DEFAULT_RADAR_MIN_SCORE = 70;

/**
 * RadarService: monitora ativos quentes que ainda nao atingiram score de execucao.
 * Varre em ciclos rapidos para nao perder o timing do rompimento.
 */
export class RadarService {
  /**
   * Adiciona ou atualiza um ativo no Radar.
   */
  async addToRadar(analysis) {
    const symbol = analysis.symbol || analysis.asset?.symbol;
    const base = analysis.asset?.base || symbol?.split('/')[0];
    const signal = normalizeRadarSignal(analysis.rawSignal || analysis.signal);
    const score100 = Number(analysis.score100 ?? analysis.confidenceScore ?? 0);
    const scoreObj = analysis.scoreObj || {};
    const aiResult = analysis.aiResult || {};
    const alphaEntryScore = getAlphaEntryScore();
    const radarMinScore = getRadarMinScore(alphaEntryScore);

    if (
      !symbol ||
      (signal !== 'LONG' && signal !== 'SHORT') ||
      score100 < radarMinScore ||
      score100 >= alphaEntryScore ||
      analysis.isExecutable
    ) return;

    try {
      const fullSymbol = exchange.normalizeSymbol(symbol, 'futures');

      // 1. Verificar se ja existe no radar
      const existing = await Radar.findOne({ symbol: fullSymbol });
      if (existing) {
        await Radar.updateOne({ symbol: fullSymbol }, {
          score100,
          alphaScore: scoreObj.rawScore,
          signal,
          reason: aiResult.reason || existing.reason,
          data: { scoreObj, aiResult, radarMinScore, alphaEntryScore },
        });
        return;
      }

      // 2. Se nao existe, verificar limite de 10 moedas
      const count = await Radar.countDocuments({ status: 'MONITORING' });
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

      if (count >= MAX_RADAR_SLOTS) {
        const weakest = await Radar.findOne({ status: 'MONITORING' }).sort({ score100: 1 });
        if (weakest && score100 > weakest.score100) {
          await Radar.deleteOne({ _id: weakest._id });
          logger.info(`[RADAR] Slot reciclado: ${fullSymbol} (${score100}) substituiu ${weakest.symbol} (${weakest.score100}).`);
        } else {
          return;
        }
      }

      // 3. Adicionar nova moeda
      await Radar.create({
        symbol: fullSymbol,
        base,
        signal,
        reason: aiResult.reason || 'Aguardando confluencia matematica',
        score100,
        alphaScore: scoreObj.rawScore,
        expiresAt,
        status: 'MONITORING',
        data: { scoreObj, aiResult, radarMinScore, alphaEntryScore },
      });

      logger.info(`[RADAR] Ativo ${fullSymbol} adicionado ao Radar (slot ocupado).`);
    } catch (err) {
      logger.error(`[RADAR] Erro na gestao de slots do Radar para ${symbol}: ${err.message}`, {
        symbol,
        normalizedSignal: signal,
        score100,
        stack: err.stack,
      });
    }
  }

  /**
   * Ciclo de varredura rapida do Radar.
   */
  async scanRadar() {
    const activeRadar = await Radar.find({ status: 'MONITORING' });
    if (activeRadar.length === 0) return;

    logger.info(`[RADAR] Iniciando varredura rapida de ${activeRadar.length} ativos...`);

    for (const entry of activeRadar) {
      try {
        const symbol = exchange.normalizeSymbol(entry.symbol, 'futures');

        // 1. Buscar dados frescos
        const [
          ticker,
          klines5m,
          klines15m,
          klines1h,
          klines4h,
          klines1d,
          klines1w,
          derivatives
        ] = await Promise.all([
          exchange.fetchTicker(symbol, 'binance', 'futures'),
          exchange.fetchOHLCV(symbol, '5m', 50, 'binance', 'futures'),
          exchange.fetchOHLCV(symbol, '15m', 50, 'binance', 'futures'),
          exchange.fetchOHLCV(symbol, '1h', 150, 'binance', 'futures'),
          exchange.fetchOHLCV(symbol, '4h', 150, 'binance', 'futures').catch(() => []),
          exchange.fetchOHLCV(symbol, '1d', 200, 'binance', 'futures').catch(() => []),
          exchange.fetchOHLCV(symbol, '1w', 52, 'binance', 'futures').catch(() => []),
          exchange.fetchDerivatives(symbol, 'binance', 'futures').catch(() => (
            { fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiHistory: [], oiChangePct: 0 }
          ))
        ]);

        if (!klines15m || klines15m.length < 20 || !klines1h || klines1h.length < 50) continue;

        try {
          derivatives.orderFlow = await exchange.fetchAggressorFlow(symbol, 'binance', 'futures');
        } catch (flowErr) {
          derivatives.orderFlow = { available: false, reason: flowErr.message };
        }

        // 2. Re-analisar com dados basicos, simulando o payload do scanner
        const analysisData = {
          ticker: {
            lastPrice: ticker.last,
            priceChangePercent: ticker.percentage,
            quoteVolume: ticker.quoteVolume || 0
          },
          klines5m,
          klines15m,
          klines1h,
          klines4h,
          klines1d,
          klines1w,
          derivatives
        };

        const result = await analyzeAsset(symbol, analysisData, 'binance', 'futures', 'multi', { skipAI: true });

        // 3. Verificar se virou executavel
        if (result.isExecutable) {
          logger.info(`[RADAR] Gatilho atingido em ${symbol}. Verificando permissao de execucao.`);

          const botStatus = await Settings.findOne({ key: 'bot_active' });
          const isBotActive = botStatus?.value === true;

          if (isBotActive) {
            const riskConfig = riskGuard.getConfig();
            const maxSimultaneous = parseInt(riskConfig.maxConcurrentTrades || '3');
            let activeCount = 0;
            try {
              const positions = await exchange.binanceFutures.fetchPositions();
              activeCount = positions.filter(p => parseFloat(p.contracts || p.size || 0) !== 0).length;
            } catch (e) {
              logger.warn(`[RADAR] Erro ao checar posicoes: ${e.message}`);
            }

            if (activeCount < maxSimultaneous) {
              logger.info(`[RADAR] Executando trade automatica para ${symbol} (Score: ${result.score100 ?? result.confidenceScore})`);
              const execution = await binanceExecutor.executeTrade(result);

              if (execution?.success) {
                await Radar.updateOne({ symbol: entry.symbol }, {
                  status: 'EXECUTED',
                  score100: Number(result.score100 ?? result.confidenceScore ?? entry.score100),
                  alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                  reason: 'Executado pelo Nexus apos atingir o score Alpha.',
                });
              } else {
                await Radar.updateOne({ symbol: entry.symbol }, {
                  score100: Number(result.score100 ?? result.confidenceScore ?? entry.score100),
                  alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
                  signal: normalizeRadarSignal(result.rawSignal || result.signal),
                  reason: execution?.reason || execution?.error || result.aiResult?.reason || 'Execucao bloqueada pelo executor.',
                });
              }
            } else {
              logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o limite de ${maxSimultaneous} trades esta cheio.`);
            }
          } else {
            logger.info(`[RADAR] Gatilho em ${symbol} atingido, mas o Nexus esta desligado.`);
          }
        } else {
          const updatedScore = Number(result.score100 ?? result.confidenceScore ?? entry.score100);
          const radarMinScore = getRadarMinScore(getAlphaEntryScore());

          if (updatedScore < radarMinScore) {
            await Radar.deleteOne({ symbol: entry.symbol });
            logger.info(`[RADAR] ${entry.symbol} removido: score caiu para ${updatedScore}, abaixo do minimo ${radarMinScore}.`);
            continue;
          }

          await Radar.updateOne({ symbol: entry.symbol }, {
            score100: updatedScore,
            alphaScore: result.scoreObj?.rawScore ?? entry.alphaScore,
            signal: normalizeRadarSignal(result.rawSignal || result.signal),
            reason: result.aiResult?.reason || result.noTradeReason || entry.reason,
          });
        }
      } catch (err) {
        logger.error(`[RADAR] Erro ao monitorar ${entry.symbol}: ${err.message}`, {
          symbol: entry.symbol,
          stack: err.stack,
        });
      }
    }
  }

  async removeAsset(symbol) {
    await Radar.deleteOne({ symbol });
    logger.info(`[RADAR] Ativo ${symbol} removido pelo usuario.`);
  }

  async getActive() {
    return await Radar.find({ status: 'MONITORING' }).sort({ score100: -1, createdAt: -1 });
  }
}

export const radarService = new RadarService();

function normalizeRadarSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function getAlphaEntryScore() {
  const value = Number(riskGuard.getConfig()?.MIN_SCORE_ENTRY);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_ALPHA_ENTRY_SCORE;
}

function getRadarMinScore(alphaEntryScore) {
  const config = riskGuard.getConfig() || {};
  const configured = Number(config.RADAR_MIN_SCORE ?? config.MIN_RADAR_SCORE);
  if (Number.isFinite(configured) && configured > 0) return configured;

  if (Number(alphaEntryScore) <= DEFAULT_RADAR_MIN_SCORE) return Math.max(1, Number(alphaEntryScore) - 1);
  return DEFAULT_RADAR_MIN_SCORE;
}
