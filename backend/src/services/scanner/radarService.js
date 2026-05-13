import { Radar } from '../../models/Radar.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';
import { exchange } from '../exchange.js';
import { binanceExecutor } from '../binanceExecutor.js';
import { Settings } from '../../models/Settings.js';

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
    const score100 = analysis.score100 || analysis.confidenceScore || 0;
    const scoreObj = analysis.scoreObj || {};
    const aiResult = analysis.aiResult || {};

    if (!symbol || score100 < 70 || analysis.isExecutable) return;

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
          data: { scoreObj, aiResult },
        });
        return;
      }

      // 2. Se nao existe, verificar limite de 10 moedas
      const count = await Radar.countDocuments({ status: 'MONITORING' });
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

      if (count >= 10) {
        const weakest = await Radar.findOne({ status: 'MONITORING' }).sort({ score100: 1 });
        if (weakest && score100 > weakest.score100) {
          await Radar.deleteOne({ _id: weakest._id });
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
        data: { scoreObj, aiResult },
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
        // 1. Buscar dados frescos
        const klines15m = await exchange.fetchOHLCV(entry.symbol, '15m', 150, 'binance', 'futures');
        if (!klines15m || klines15m.length < 50) continue;

        // 2. Re-analisar com dados basicos, simulando o payload do scanner
        const ticker = await exchange.fetchTicker(entry.symbol, 'binance', 'futures');
        const klines1h = await exchange.fetchOHLCV(entry.symbol, '1h', 150, 'binance', 'futures');

        const analysisData = {
          ticker: { lastPrice: ticker.last, priceChangePercent: ticker.percentage },
          klines15m,
          klines1h,
          klines4h: await exchange.fetchOHLCV(entry.symbol, '4h', 150, 'binance', 'futures').catch(() => []),
          klines1d: await exchange.fetchOHLCV(entry.symbol, '1d', 150, 'binance', 'futures').catch(() => []),
        };

        const result = await analyzeAsset(entry.symbol, analysisData, 'binance', 'futures', 'multi', { skipAI: true });

        // 3. Verificar se virou executavel
        if (result.isExecutable) {
          logger.info(`[RADAR] Gatilho atingido em ${entry.symbol}. Verificando permissao de execucao.`);

          const botSettings = await Settings.findOne({ key: 'bot_settings' }).then(s => s?.value || { enabled: false, max_simultaneous: 3 });

          if (botSettings.enabled) {
            let activeCount = 0;
            try {
              const positions = await binanceExecutor.fetchCurrentPositions();
              activeCount = positions.filter(p => parseFloat(p.contracts || p.size || 0) !== 0).length;
            } catch (e) {
              logger.warn(`[RADAR] Erro ao checar posicoes: ${e.message}`);
            }

            if (activeCount < botSettings.max_simultaneous) {
              logger.info(`[RADAR] Executando trade automatica para ${entry.symbol} (Score: ${result.score100})`);
              await binanceExecutor.executeTrade(result);
              await Radar.updateOne({ symbol: entry.symbol }, { status: 'EXECUTED' });
            } else {
              logger.info(`[RADAR] Gatilho em ${entry.symbol} atingido, mas o limite de ${botSettings.max_simultaneous} trades esta cheio.`);
            }
          } else {
            logger.info(`[RADAR] Gatilho em ${entry.symbol} atingido, mas a Bebel esta desligada.`);
          }
        } else {
          await Radar.updateOne({ symbol: entry.symbol }, {
            score100: result.score100,
            alphaScore: result.scoreObj.rawScore,
            signal: normalizeRadarSignal(result.rawSignal || result.signal),
            reason: result.aiResult.reason,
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
    return await Radar.find({ status: 'MONITORING' }).sort({ createdAt: -1 });
  }
}

export const radarService = new RadarService();

function normalizeRadarSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}
