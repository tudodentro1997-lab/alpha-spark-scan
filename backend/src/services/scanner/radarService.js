import { Radar } from '../../models/Radar.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';
import { exchange } from '../exchange.js';
import { binanceExecutor } from '../binanceExecutor.js';
import { Settings } from '../../models/Settings.js';

/**
 * RadarService: Monitora ativos "quentes" que ainda não atingiram o score de execução.
 * Varre em ciclos rápidos (ex: 3 min) para não perder o timing do rompimento.
 */
export class RadarService {
  /**
   * Adiciona ou atualiza um ativo no Radar.
   */
  async addToRadar(analysis) {
    const symbol = analysis.symbol || analysis.asset?.symbol;
    const base = analysis.asset?.base || symbol?.split('/')[0];
    const signal = analysis.signal || analysis.rawSignal || 'NO_TRADE';
    const score100 = analysis.score100 || analysis.confidenceScore || 0;
    const scoreObj = analysis.scoreObj || {};
    const aiResult = analysis.aiResult || {};
    
    if (score100 < 70 || analysis.isExecutable) return;

    try {
      // 1. Verificar se já existe no radar
      const existing = await Radar.findOne({ symbol });
      if (existing) {
        await Radar.updateOne({ symbol }, {
          score100,
          alphaScore: scoreObj.rawScore,
          reason: aiResult.reason || existing.reason,
          data: { scoreObj, aiResult }
        });
        return;
      }

      // 2. Se não existe, verificar limite de 10 moedas
      const count = await Radar.countDocuments({ status: 'MONITORING' });
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

      if (count >= 10) {
        // Encontrar a moeda com o menor score no radar
        const weakest = await Radar.findOne({ status: 'MONITORING' }).sort({ score100: 1 });
        
        if (weakest && score100 > weakest.score100) {
          logger.info(`♻️ [RADAR] Substituindo ${weakest.symbol} (Score ${weakest.score100}) por ${symbol} (Score ${score100}) por melhor confluência.`);
          await Radar.deleteOne({ _id: weakest._id });
        } else {
          // A nova moeda é pior que todas as que já estão no radar
          return;
        }
      }

      // 3. Adicionar nova moeda
      await Radar.create({
        symbol,
        base,
        signal,
        reason: aiResult.reason || 'Aguardando confluência matemática',
        score100,
        alphaScore: scoreObj.rawScore,
        expiresAt,
        status: 'MONITORING',
        data: { scoreObj, aiResult }
      });
      
      logger.info(`🎯 [RADAR] Ativo ${symbol} adicionado ao Radar (Slot ocupado).`);
    } catch (err) {
      logger.error(`❌ [RADAR] Erro na gestão de slots do Radar para ${symbol}:`, err.message);
    }
  }

  /**
   * Ciclo de varredura rápida do Radar.
   */
  async scanRadar() {
    const activeRadar = await Radar.find({ status: 'MONITORING' });
    if (activeRadar.length === 0) return;

    logger.info(`🔍 [RADAR] Iniciando varredura rápida de ${activeRadar.length} ativos...`);

    for (const entry of activeRadar) {
      try {
        // 1. Buscar dados frescos
        const klines = await exchange.fetchOHLCV(entry.symbol, '15m', 150, 'binance', 'futures');
        if (!klines || klines.length < 50) continue;

        // 2. Re-analisar
        const result = await analyzeAsset({ base: entry.base, source: 'binance' }, klines, {
          mode: 'safe',
          market: 'futures',
          respectFocus: false,
          isFocused: true // Tratamos radar como foco para ser mais detalhado
        });

        // 3. Verificar se virou executável
        if (result.isExecutable) {
          logger.info(`🚀 [RADAR] GATILHO ATINGIDO em ${entry.symbol}! Verificando permissão de execução.`);
          
          const botSettings = await Settings.findOne({ key: 'bot_settings' }).then(s => s?.value || { enabled: false, max_simultaneous: 3 });
          
          if (botSettings.enabled) {
            // Verificar slots disponíveis
            let activeCount = 0;
            try {
              const positions = await binanceExecutor.fetchCurrentPositions();
              activeCount = positions.filter(p => parseFloat(p.contracts || p.size || 0) !== 0).length;
            } catch (e) {
              logger.warn(`[RADAR] Erro ao checar posições: ${e.message}`);
            }

            if (activeCount < botSettings.max_simultaneous) {
              logger.info(`🤖 [RADAR] Executando trade automática para ${entry.symbol} (Score: ${result.score100})`);
              await binanceExecutor.executeTrade(result);
              await Radar.updateOne({ symbol: entry.symbol }, { status: 'EXECUTED' });
            } else {
              logger.info(`🤖 [RADAR] Gatilho em ${entry.symbol} atingido, mas o limite de ${botSettings.max_simultaneous} trades está cheio.`);
            }
          } else {
            logger.info(`🤖 [RADAR] Gatilho em ${entry.symbol} atingido, mas a Bebel está DESLIGADA.`);
          }
        } else {
          // Atualizar score no Radar
          await Radar.updateOne({ symbol: entry.symbol }, { 
            score100: result.score100,
            alphaScore: result.scoreObj.rawScore,
            reason: result.aiResult.reason
          });
        }
      } catch (err) {
        logger.error(`❌ [RADAR] Erro ao monitorar ${entry.symbol}:`, err.message);
      }
    }
  }

  async removeAsset(symbol) {
    await Radar.deleteOne({ symbol });
    logger.info(`🗑️ [RADAR] Ativo ${symbol} removido pelo usuário.`);
  }

  async getActive() {
    return await Radar.find({ status: 'MONITORING' }).sort({ createdAt: -1 });
  }
}

export const radarService = new RadarService();
