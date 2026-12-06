import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import { isObservationOnly } from '../exchange/observationExecutionLock.js';
import * as analysisService from './index.js';
import { Settings } from '../../models/Settings.js';
import logger from '../../utils/logger.js';
import { getEliteSignals } from '../scanner/ranking.js';
import { canPublishSignal, markSignalPublished } from '../scanner/signalCooldown.js';
import { recordSignal } from '../signalJournal.js';
import { buildAutoSignalExecutionContract } from '../autoSignalFeedService.js';
import { buildUnavailableDerivatives, markDerivativesAvailable } from '../scanner/marketDataAvailability.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let isStopRequested = false;
let isScanning = false;
let lastScanResults = [];

export function isScannerRunning() {
  return isScanning;
}

export function getLastScanResults() {
  return lastScanResults;
}

export function stopStreamingScan() {
  isStopRequested = true;
  logger.warn('🛑 [SCAN] Interrupção manual solicitada pelo usuário.');
}

/**
 * Motor de Varredura Institucional de 2 Estágios
 */
export async function runStreamingScan(options = {}) {
  if (isScanning) {
    logger.info('⚠️ [SCAN] Tentativa de novo escaneamento ignorada: Já existe um radar ativo.');
    return;
  }

  isScanning = true;
  lastScanResults = [];
  isStopRequested = false;
  let marketType = options.market || 'spot';
  if (marketType === 'future') marketType = 'futures'; // Normalização institucional

  const mode = options.mode || 'safe';
  
  try {
    logger.info(`🔍 [WS] Iniciando radar institucional [MODO: ${mode.toUpperCase()}] (${marketType.toUpperCase()})...`);
    webSocketService.broadcast('SCAN_UPDATE', { status: 'RADAR', detail: `Mapeando todo o repertório de liquidez (${mode === 'aggressive' ? 'Agressivo' : 'Institucional'})...` }, 'scans');

    await exchange.initExchange();
    
    // Obter dinamicamente as exchanges selecionadas pelo usuário nas configurações
    const activeExchanges = await exchange.getActiveExchanges();
    logger.info(`🔌 [SCAN] Mapeando mercado nas exchanges ativas: ${activeExchanges.join(', ')}`);

    const masterList = [];
    const seen = new Set();

    // Paralelizar a busca de moedas nas exchanges selecionadas
    const overviewLists = await Promise.all(
      activeExchanges.map(async (exName) => {
        try {
          return await exchange.fetchMarketOverview(exName, marketType);
        } catch (exErr) {
          logger.error(`⚠️ [SCAN] Falha ao obter moedas de ${exName}: ${exErr.message}`);
          return [];
        }
      })
    );

    overviewLists.flat().forEach(item => {
      const symbolClean = item.base.toUpperCase();
      if (!seen.has(symbolClean)) {
        seen.add(symbolClean);
        masterList.push(item);
      }
    });

    const totalToScan = masterList.length;
    logger.info(`🌐 Repertório Expandido: ${totalToScan} moedas identificadas.`);
    
    if (totalToScan === 0) {
      logger.error("❌ [SCAN] Nenhuma moeda encontrada!");
      webSocketService.broadcast('SCAN_UPDATE', { status: 'ERRO', detail: 'Nenhuma moeda encontrada nas exchanges. Verifique a conexão.' }, 'scans');
      return;
    }
    
    webSocketService.broadcast('SCAN_UPDATE', { 
      status: 'PROGRESSO', 
      detail: `Total de ${totalToScan} moedas mapeadas. Iniciando triagem Alpha...`,
      stats: { analyzed: 0, total: totalToScan, signals: 0, avgQuality: "0.0" }
    }, 'scans');

    let analyzedCount = 0;
    let signalsFoundCount = 0;
    let totalScoreSum = 0;

    const CHUNK_SIZE = 2; // Otimizado: 2 ativos por vez para equilibrar velocidade e RAM
    for (let i = 0; i < masterList.length; i += CHUNK_SIZE) {
      if (global.gc) global.gc(); // Limpeza agressiva no início de cada análise
      if (isStopRequested) {
        logger.warn('🛑 [SCAN] Varredura abortada.');
        webSocketService.broadcast('SCAN_UPDATE', { status: 'CANCELADO', detail: 'Varredura interrompida pelo usuário.' }, 'scans');
        return; 
      }
      
      const chunk = masterList.slice(i, i + CHUNK_SIZE);
      
      await Promise.all(chunk.map(async (assetObj) => {
        try {
          const symbolFormatted = exchange.normalizeSymbol(assetObj.base, marketType);
          const client = exchange.getClient(assetObj.source, marketType);
          
          const k1h_fast = await exchange.fetchOHLCV(symbolFormatted, '1h', 150, assetObj.source, marketType);
          const screen = analysisService.stageOneQuickScan(assetObj, k1h_fast, { mode });
          
          analyzedCount++;
          if (analyzedCount % 20 === 0) {
             logger.info(`[SCAN] Progresso: ${analyzedCount}/${totalToScan} ativos processados...`);
          }
          broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);

          if (!screen.pass) return;

          const [ticker, k5m, k15m, k4h, k1d, k1w] = await Promise.all([
            client.fetchTicker(symbolFormatted),
            exchange.fetchOHLCV(symbolFormatted, '5m', 50, assetObj.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '15m', 50, assetObj.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '4h', 150, assetObj.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '1d', 200, assetObj.source, marketType),
            exchange.fetchOHLCV(symbolFormatted, '1w', 52, assetObj.source, marketType)
          ]);

          let derivatives = buildUnavailableDerivatives('NOT_FETCHED');
          try {
            derivatives = markDerivativesAvailable(
              await exchange.fetchDerivatives(symbolFormatted, assetObj.source, marketType)
            );
          } catch (derErr) {
            derivatives = buildUnavailableDerivatives(derErr.message);
            // Se falhar derivativos, continua com 0 para não travar a varredura
          }
          try {
            derivatives.orderFlow = await exchange.fetchAggressorFlow(symbolFormatted, assetObj.source, marketType);
          } catch (flowErr) {
            derivatives.orderFlow = { available: false, reason: flowErr.message };
          }

          const analysisData = {
            ticker: { 
              lastPrice: ticker.last, 
              priceChangePercent: ticker.percentage, 
              quoteVolume: ticker.quoteVolume || assetObj.volume24h 
            },
            klines5m: k5m, 
            klines15m: k15m, 
            klines1h: k1h_fast, 
            klines4h: k4h, 
            klines1d: k1d,
            klines1w: k1w,
            derivatives
          };

          const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, assetObj.source, marketType, 'multi', { skipAI: true });
          totalScoreSum += analysis.confidenceScore / 10;

          const isDirectionalSignal = analysis.rawSignal === 'LONG' || analysis.rawSignal === 'SHORT';
          const shouldPublishSetup = ['SETUP', 'ENTRY', 'EXECUTABLE'].includes(analysis.signalStage) && analysis.rawSignal !== 'NO_TRADE';
          const shouldQueueForNexus = analysis.isExecutable === true && isDirectionalSignal;

          if (shouldPublishSetup) {
            const cooldown = canPublishSignal(analysis);
            if (!cooldown.allowed) {
              if (!shouldQueueForNexus) {
                logger.info(`[SCAN] Sinal repetido suprimido: ${cooldown.reason}`);
                return;
              }
              logger.info(`[SCAN] Sinal repetido suprimido na UI, mas mantido na fila da Nexus: ${analysis.symbol} (${cooldown.reason})`);
            }
            if (cooldown.allowed) {
              markSignalPublished(analysis);
              recordSignal(analysis, { source: 'streaming_scanner', decisionStatus: 'PUBLISHED' });
              logger.info(`🎯 [SCAN] ${shouldQueueForNexus ? 'EXECUTABLE' : analysis.signalStage}: ${analysis.symbol} (${analysis.signalStage || analysis.signal}) Score: ${analysis.confidenceScore}`);
              // Análise fundamentalista removida para priorizar velocidade e trades rápidos (conforme solicitado)
              analysis.fundamentals = null;
              lastScanResults.push(analysis);
              if (lastScanResults.length > 20) lastScanResults.shift();
              webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');
            }
            if (shouldQueueForNexus) signalsFoundCount++;

            // 🤖 [AUTOMAÇÃO] Execução Ultrasseletiva (Apenas Score 85+)
            const eliteByUnifiedRule = shouldQueueForNexus && getEliteSignals([analysis], 85).length > 0;
            logger.info(`🎯 [SCAN] Oportunidade encontrada: ${analysis.symbol} (${analysis.signal}) Score: ${analysis.confidenceScore}`);
            // Análise fundamentalista removida para priorizar velocidade e trades rápidos (conforme solicitado)

            // 🤖 [AUTOMAÇÃO] Execução Ultrasseletiva
            if (eliteByUnifiedRule && !isObservationOnly()) {
              const botStatus = await Settings.findOne({ key: 'bot_active' });
              if (botStatus && botStatus.value === true) {
                const { binanceExecutor } = await import('../binanceExecutor.js');
                const autoSignalContract = buildAutoSignalExecutionContract(analysis, {
                  market: marketType,
                  generatedAt: new Date().toISOString()
                });
                if (!autoSignalContract.allowed) {
                  recordSignal(analysis, {
                    source: 'streaming_scanner_execution_blocked',
                    decisionStatus: 'EXECUTION_BLOCKED',
                    rejectionReason: autoSignalContract.reason,
                    executionOutcome: 'AUTO_SIGNAL_CONTRACT_BLOCKED',
                    executionReason: 'Execucao bloqueada: o sinal nao passou pelo contrato dos Sinais Automaticos.'
                  });
                  logger.warn(`[NEXUS] Execucao bloqueada para ${analysis.symbol}: nao passou pelo contrato dos Sinais Automaticos (${autoSignalContract.reason}).`);
                  return;
                }
                const execution = await binanceExecutor.executeTrade(autoSignalContract.signal);
                if (execution?.success) {
                  logger.info(`[NEXUS] Execucao aceita para ${analysis.symbol}${execution.mode ? ` (${execution.mode})` : ''}.`);
                } else {
                  logger.warn(`[NEXUS] Execucao nao abriu ordem para ${analysis.symbol}: ${execution?.reason || execution?.error || 'UNKNOWN'}`);
                }
              } else {
                logger.info(`🤖 [NEXUS] Sinal de elite para ${analysis.symbol} ignorado (Bot DESLIGADO).`);
              }
            } else if (analysis.confidenceScore >= 70) {
              // Já logado como oportunidade normal no UI, mas para o bot nexus precisamos ser seletivos
              // logger.debug(`[NEXUS] Sinal em ${analysis.symbol} (Score ${analysis.confidenceScore}) ignorado por não ser Elite.`);
            }
          }
        
          broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);
        } catch (err) {
          analyzedCount++;
          logger.error(`⚠️ [SCAN] Erro ao analisar ${assetObj.base}: ${err.message}`);
          broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);
        }
      }));
      
      await sleep(500);
      if (global.gc) global.gc(); // Forçar coleta de lixo se disponível para liberar memória dos chunks passados
    }

    const completionDetail = signalsFoundCount > 0 
      ? `Varredura finalizada. ${signalsFoundCount} oportunidades identificadas.` 
      : "Varredura concluída. Nenhuma oportunidade encontrada por enquanto.";
    
    logger.info(`✅ [SCAN] ${completionDetail}`);


    webSocketService.broadcast('SCAN_COMPLETE', { analyzed: analyzedCount, signals: signalsFoundCount, detail: completionDetail, results: lastScanResults }, 'scans');
  } catch (error) {
    logger.error(`❌ [SCAN] Erro fatal: ${error.message}`);
    webSocketService.broadcast('SCAN_UPDATE', { status: 'ERRO', detail: 'Erro interno no motor de varredura.' }, 'scans');
  } finally {
    isScanning = false;
    isStopRequested = false;
  }
}

function broadcastProgress(analyzed, total, signals, scoreSum) {
  const avgQuality = analyzed > 0 ? ((scoreSum / analyzed) * 10).toFixed(1) : "0.0";
  webSocketService.broadcast('SCAN_UPDATE', { 
    status: 'PROGRESSO', 
    detail: `Moedas analisadas: ${analyzed}/${total} | Sinais: ${signals} | Qualidade Mercado: ${avgQuality}%`,
    stats: { analyzed, total, signals, avgQuality }
  }, 'scans');
}
