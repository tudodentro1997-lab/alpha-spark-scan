import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import * as analysisService from './index.js';
import logger from '../../utils/logger.js';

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
  isStopRequested = false; // Reset flag at start
  const marketType = options.market || 'spot';
  const mode = options.mode || 'safe'; // 'safe' ou 'aggressive'
  
  logger.info(`🔍 [WS] Iniciando radar institucional [MODO: ${mode.toUpperCase()}] (${marketType.toUpperCase()})...`);
  webSocketService.broadcast('SCAN_UPDATE', { status: 'RADAR', detail: `Mapeando todo o repertório de liquidez (${mode === 'aggressive' ? 'Agressivo' : 'Institucional'})...` }, 'scans');

  await exchange.initExchange();
  
  // 1. Coleta Total e Deduplicação
  const bncList = await exchange.fetchMarketOverview("binance", marketType);
  const bbtList = await exchange.fetchMarketOverview("bybit", marketType);
  
  const masterList = [];
  const seen = new Set();
  
  [...bncList, ...bbtList].forEach(item => {
    const symbolClean = item.base.toUpperCase();
    if (!seen.has(symbolClean)) {
      seen.add(symbolClean);
      masterList.push(item);
    }
  });

  const totalToScan = masterList.length;
  logger.info(`🌐 Repertório Expandido: ${totalToScan} moedas identificadas.`);
  if (totalToScan === 0) {
    logger.error("❌ [SCAN] Nenhuma moeda encontrada no Market Overview! Verifique a conexão com a Exchange.");
  }
  
  webSocketService.broadcast('SCAN_UPDATE', { 
    status: 'PROGRESSO', 
    detail: `Total de ${totalToScan} moedas mapeadas. Iniciando triagem Alpha...`,
    stats: { analyzed: 0, total: totalToScan, signals: 0, avgQuality: "0.0" }
  }, 'scans');

  let analyzedCount = 0;
  let signalsFoundCount = 0;
  let totalScoreSum = 0;

  // 2. Processamento em Bateladas (Parallel Chunking)
  const CHUNK_SIZE = 3;
  for (let i = 0; i < masterList.length; i += CHUNK_SIZE) {
    if (isStopRequested) {
      logger.warn('🛑 [SCAN] Varredura abortada antes do fim.');
      webSocketService.broadcast('SCAN_UPDATE', { status: 'CANCELADO', detail: 'Varredura interrompida pelo usuário.' }, 'scans');
      return; 
    }
    const chunk = masterList.slice(i, i + CHUNK_SIZE);
    
    await Promise.all(chunk.map(async (assetObj) => {
      const symbolRaw = assetObj.symbol;
      const exchangeSource = assetObj.source;
      
      try {
        const symbolFormatted = exchange.normalizeSymbol(assetObj.base, marketType);
        const client = exchange.getClient(exchangeSource);
        
        // --- ESTÁGIO 1: Screening Rápido (Volume + Lateralidade) ---
        // Buscamos apenas 1h para triagem rápida
        const k1h_fast = await exchange.fetchOHLCV(symbolFormatted, '1h', 50, exchangeSource, marketType);
        const screen = analysisService.stageOneQuickScan(assetObj, k1h_fast, { mode });
        
        analyzedCount++;

        // Telemetria frequente para não parecer travado
        broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);

        if (!screen.pass) {
          return;
        }

        logger.info(`[SCAN] ${assetObj.base} PASSOU no Stage 1. Iniciando análise profunda...`);

        // --- ESTÁGIO 2: Análise Profunda Institutional ---
        webSocketService.sendScanUpdate('DADOS', `Análise profunda em ${assetObj.base}...`, assetObj.base);
        
        const [ticker, k5m, k15m, k4h, k1d] = await Promise.all([
          client.fetchTicker(symbolFormatted),
          exchange.fetchOHLCV(symbolFormatted, '5m', 50, exchangeSource, marketType),
          exchange.fetchOHLCV(symbolFormatted, '15m', 50, exchangeSource, marketType),
          exchange.fetchOHLCV(symbolFormatted, '4h', 100, exchangeSource, marketType),
          exchange.fetchOHLCV(symbolFormatted, '1d', 150, exchangeSource, marketType)
        ]);

        let derivatives = { fundingRate: "indisponível", openInterest: "indisponível" };
        if (marketType === 'futures') {
          try {
            const funding = await exchange.fetchFundingRate(symbolFormatted, exchangeSource, marketType);
            if (funding) derivatives.fundingRate = funding.fundingRate;
          } catch (err) {}
        }

        const analysisData = {
          ticker: {
            lastPrice:          ticker.last,
            priceChangePercent: ticker.percentage,
            quoteVolume:        ticker.quoteVolume || assetObj.volume24h
          },
          klines5m: k5m, klines15m: k15m, klines1h: k1h_fast, klines4h: k4h, klines1d: k1d,
          derivatives
        };

        // Scanner always uses 1h for execution (fast scan — multi-TF is for manual analysis)
        const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, exchangeSource, marketType, '1h');
        
        totalScoreSum += analysis.confidenceScore / 10;

        if (analysis.confidenceScore >= 60) {
          signalsFoundCount++;
          lastScanResults.push(analysis);
          webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');
          logger.info(`[SIGNAL] 🚀 ${assetObj.base} atingiu score ${analysis.confidenceScore/10}`);
        }

        broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);
        
      } catch (error) {
        analyzedCount++; // Garante que o progresso continue mesmo em erro
        logger.error(`❌ [SCAN] Erro ao analisar ${assetObj.base}: ${error.message}`);
        broadcastProgress(analyzedCount, totalToScan, signalsFoundCount, totalScoreSum);
      }
    }));
    
    // Backpressure para respeitar limites de API
    await sleep(500);
  }

  // Finalização
  isScanning = false;
  const completionDetail = signalsFoundCount > 0 
    ? `Varredura finalizada. ${signalsFoundCount} oportunidades de elite identificadas.` 
    : "Varredura concluída. Filtros institucionais ativos: Nenhuma oportunidade atingiu o padrão de qualidade Alpha no momento.";
    
  webSocketService.broadcast('SCAN_COMPLETE', { 
    analyzed: analyzedCount, 
    signals: signalsFoundCount,
    detail: completionDetail,
    results: lastScanResults
  }, 'scans');

  logger.info(`✨ [WS Scan] ${completionDetail}`);
}

function broadcastProgress(analyzed, total, signals, scoreSum) {
  const avgQuality = analyzed > 0 ? ((scoreSum / analyzed) * 10).toFixed(1) : "0.0";
  webSocketService.broadcast('SCAN_UPDATE', { 
    status: 'PROGRESSO', 
    detail: `Moedas analisadas: ${analyzed}/${total} | Sinais: ${signals} | Qualidade Mercado: ${avgQuality}%`,
    stats: { analyzed, total, signals, avgQuality }
  }, 'scans');
}
