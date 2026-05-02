import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import * as analysisService from '../analysis/index.js';
import { Settings } from '../../models/Settings.js';
import logger from '../../utils/logger.js';

import { tickerPrefilter, structurePrefilter } from './prefilter.js';
import { batchFetchOHLCV } from './batchFetch.js';
import { rankAssets, getEliteSignals } from './ranking.js';
import { RotationEngine } from './rotation.js';
import { riskGuard } from '../riskGuard.js';

let isScanning = false;
let rotationEngine = null;

/**
 * Motor de Varredura V2 - Rotativo e Ultrarrápido
 */
export async function runRotatingScanner(options = {}) {
  if (isScanning) {
    logger.warn('⚠️ [SCAN-V2] Varredura já em curso. Abortando nova chamada.');
    return;
  }

  isScanning = true;
  const marketType = options.market || 'futures';
  const mode = options.mode || 'safe';
  const ROTATION_TTL_MS = 6 * 60 * 60 * 1000; // ✅ FIX: Renovar lista a cada 6h

  try {
    logger.info(`🚀 [SCAN-V2] Iniciando ciclo rotativo (${marketType.toUpperCase()})...`);
    webSocketService.broadcast('SCAN_UPDATE', { status: 'RADAR', detail: 'Iniciando Triagem Alpha V2...' }, 'scans');

    await exchange.initExchange();
    
    // ✅ FIX: Reinicializar rotationEngine se TTL expirou ou mercado mudou
    const rotationExpired = rotationEngine && rotationEngine._createdAt && (Date.now() - rotationEngine._createdAt > ROTATION_TTL_MS);
    const marketChanged = rotationEngine && rotationEngine._market !== marketType;

    if (!rotationEngine || rotationExpired || marketChanged) {
      if (rotationExpired) logger.info('🔄 [SCAN-V2] TTL expirado — renovando lista de ativos...');
      if (marketChanged) logger.info(`🔄 [SCAN-V2] Mercado alterado (${rotationEngine?._market} → ${marketType}) — renovando lista...`);

      const bncList = await exchange.fetchMarketOverview("binance", marketType);
      const bbtList = await exchange.fetchMarketOverview("bybit", marketType);
      
      const masterList = [];
      const seen = new Set();
      [...bncList, ...bbtList].forEach(item => {
        if (!seen.has(item.base)) {
          seen.add(item.base);
          masterList.push(item);
        }
      });
      
      rotationEngine = new RotationEngine(masterList, { batchSize: 50 });
      rotationEngine._createdAt = Date.now();  // ✅ Marcar timestamp de criação
      rotationEngine._market = marketType;       // ✅ Marcar mercado atual
      logger.info(`🌐 [SCAN-V2] Motor de Rotação inicializado com ${masterList.length} ativos.`);
    }

    // 2. Selecionar Próximo Lote de Rotação
    const batch = rotationEngine.getNextRotation();
    
    // 3. Estágio 0: Pré-Filtro de Ticker (Volume)
    const candidates = batch.filter(asset => {
      const result = tickerPrefilter(asset);
      if (!result.pass) {
        // logger.debug(`[SCAN-V2] Ignorado (Volume): ${asset.base}`);
        return false;
      }
      return true;
    });

    logger.info(`🔍 [SCAN-V2] Analisando ${candidates.length} candidatos filtrados por volume.`);
    webSocketService.broadcast('SCAN_UPDATE', { 
      status: 'PROGRESSO', 
      detail: `Iniciando Varredura de Liquidez em ${candidates.length} ativos...`,
      stats: { analyzed: 0, total: candidates.length, signals: 0, avgQuality: 0 }
    }, 'scans');


    // 4. Estágio 1: Batch Fetch 1H e Filtro de Estrutura
    const h1Data = await batchFetchOHLCV(candidates, '1h', 50, marketType);
    const passedStage1 = [];

    for (const item of h1Data) {
      if (!item.success) continue;
      const screen = structurePrefilter(item.asset, item.klines, { mode });
      if (screen.pass) {
        passedStage1.push({ asset: item.asset, klines1h: item.klines, structure: screen.structure });
      }
    }

    logger.info(`🎯 [SCAN-V2] ${passedStage1.length} ativos passaram na triagem estrutural.`);
    webSocketService.broadcast('SCAN_UPDATE', { 
      status: 'INDICADORES', 
      detail: `${passedStage1.length} estruturas institucionais validadas (Order Blocks/FVG).` 
    }, 'scans');


    // 5. Estágio 2: Análise Profunda dos Finalistas
    const finalSignals = [];
    const chunkSize = 3; // Lotes de 3 moedas para paralelismo sem Rate Limit
    
    for (let i = 0; i < passedStage1.length; i += chunkSize) {
      const chunk = passedStage1.slice(i, i + chunkSize);
      
      await Promise.all(chunk.map(async (finalist) => {
        try {
          const symbolFormatted = exchange.normalizeSymbol(finalist.asset.base, marketType);
          const client = exchange.getClient(finalist.asset.source, marketType);

          // Fetch outros TFs em paralelo para o finalista (sem fetchTrades)
          const [ticker, k5m, k15m, k4h, k1d] = await Promise.all([
            client.fetchTicker(symbolFormatted),
            exchange.fetchOHLCV(symbolFormatted, '5m', 50, finalist.asset.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '15m', 50, finalist.asset.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '4h', 100, finalist.asset.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '1d', 150, finalist.asset.source, marketType)
          ]);

          const analysisData = {
            ticker: { lastPrice: ticker.last, priceChangePercent: ticker.percentage, quoteVolume: ticker.quoteVolume || finalist.asset.volume24h },
            klines5m: k5m, klines15m: k15m, klines1h: finalist.klines1h, klines4h: k4h, klines1d: k1d,
            derivatives: { fundingRate: "n/a", openInterest: "n/a" }
          };

          // Emitir log detalhado para o terminal premium
          const structureLabel = finalist.structure?.type || 'Estrutura';
          webSocketService.broadcast('SCAN_UPDATE', { 
            status: 'DADOS', 
            symbol: finalist.asset.base,
            detail: `Escaneando ${finalist.asset.base} (1H, 4H)... ${structureLabel} detectado.` 
          }, 'scans');

          const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, finalist.asset.source, marketType, '1h', { skipAI: true });
          
          if (analysis.confidenceScore >= 70) {
            finalSignals.push(analysis);
            const quality = analysis.confidenceScore;
            const avgQuality = finalSignals.reduce((acc, s) => acc + s.confidenceScore, 0) / finalSignals.length;
            
            webSocketService.broadcast('SCAN_UPDATE', { 
              status: 'ALPHA', 
              detail: `🚀 OPORTUNIDADE: ${finalist.asset.base} - Score ${quality} (Setup Institucional Validado)`,
              stats: { analyzed: passedStage1.indexOf(finalist) + 1, total: passedStage1.length, signals: finalSignals.length, avgQuality }
            }, 'scans');
            
            webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');
          } else {
            webSocketService.broadcast('SCAN_UPDATE', { 
              status: 'DADOS', 
              detail: `Setup em ${finalist.asset.base} rejeitado por ausência de volume/confluência.` 
            }, 'scans');
          }
        } catch (err) {
          logger.error(`⚠️ [SCAN-V2] Erro na análise profunda de ${finalist.asset.base}: ${err.message}`);
        }
      }));

      // Atraso de 300ms entre os lotes para imunidade contra o WAF da Binance
      if (i + chunkSize < passedStage1.length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }


    // 6. Ranking e Execução Bebel
    const riskConfig = riskGuard.getConfig();
    const ranked = rankAssets(finalSignals);
    const elite = getEliteSignals(ranked, riskConfig.MIN_SCORE_ENTRY || 85);

    const botStatus = await Settings.findOne({ key: 'bot_active' });
    const isBotActive = botStatus && botStatus.value === true;

    if (finalSignals.length > 0 && elite.length === 0) {
      logger.info(`🤖 [BEBEL] ${finalSignals.length} oportunidades encontradas, mas nenhuma atingiu os critérios de ELITE (Score >= 85 + Flow).`);
    }

    if (elite.length > 0) {
      if (isBotActive) {
        const { binanceExecutor } = await import('../binanceExecutor.js');
        for (const signal of elite) {
          logger.info(`🤖 [BEBEL] Executando sinal de elite: ${signal.symbol} (Score: ${signal.confidenceScore})`);
          binanceExecutor.executeTrade(signal);
        }
      } else {
        logger.info(`🤖 [BEBEL] ${elite.length} sinais de elite detectados, mas o bot está DESLIGADO.`);
      }
    }

    const detail = `Ciclo concluído. ${finalSignals.length} oportunidades. Proxima rota em breve.`;
    logger.info(`✅ [SCAN-V2] ${detail}`);

    webSocketService.broadcast('SCAN_COMPLETE', { analyzed: candidates.length, signals: finalSignals.length, detail }, 'scans');

  } catch (err) {
    logger.error(`❌ [SCAN-V2] Erro fatal: ${err.message}`);
    webSocketService.broadcast('SCAN_UPDATE', { status: 'ERRO', detail: 'Erro interno no Scanner V2.' }, 'scans');
  } finally {
    isScanning = false;
  }
}
