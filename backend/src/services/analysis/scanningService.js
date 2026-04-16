import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import * as analysisService from './index.js';
import logger from '../../utils/logger.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function runStreamingScan(options = {}) {
  const marketType = options.market || 'spot';
  
  logger.info(`🔍 [WS] Iniciando radar dinâmico de alta volatilidade (${marketType.toUpperCase()})...`);
  webSocketService.broadcast('SCAN_UPDATE', { status: 'RADAR', detail: 'Buscando os 30 ativos mais explosivos na Binance e ByBit...' }, 'scans');

  await exchange.initExchange();
  
  // 1. Busca Dinâmica Paralela
  const topBinance = await exchange.fetchTopMovers("binance", 20);
  const topBybit = await exchange.fetchTopMovers("bybit", 20);
  
  // 2. Fusão e Deduplicação Inteligente (Bandeja Única)
  // Como pedido, se existir na Binance, não processaremos de novo na ByBit.
  const fusionList = [];
  const seenSymbols = new Set();
  
  [...topBinance, ...topBybit].forEach(item => {
    // Normalizar para evitar duplicidades de base ex: BTC/USDT vs BTCUSDT
    const baseSymbol = item.symbol.replace('/', '').toUpperCase();
    if (!seenSymbols.has(baseSymbol)) {
      seenSymbols.add(baseSymbol);
      fusionList.push(item);
    }
  });

  // Limita aos 30 mais quentes sumulados de ambas exchanges para poupar CPU
  const targetSymbols = fusionList.slice(0, 30);
  logger.info(`🌐 Radar Fundido: ${targetSymbols.length} moedas alvo prontas para o motor institucional.`);

  // 3. Processamento Master
  for (const assetObj of targetSymbols) {
    const symbolRaw = assetObj.symbol;
    const exchangeSource = assetObj.source; // 'binance' ou 'bybit'
    
    try {
      webSocketService.sendScanUpdate('CONEXÃO', `Estabelecendo enlace com ${symbolRaw} via ${exchangeSource.toUpperCase()}...`, symbolRaw);
      await sleep(150);
      
      webSocketService.sendScanUpdate('DADOS', `Buscando histórico de fechamento (1h/4h/1d)...`, symbolRaw);
      const symbolFormatted = exchange.normalizeSymbol(symbolRaw, marketType);
      
      const client = exchange.getClient(exchangeSource);
      
      const [ticker, k5m, k15m, k1h, k4h, k1d] = await Promise.all([
        client.fetchTicker(symbolFormatted),
        exchange.fetchOHLCV(symbolFormatted, '5m', 50, exchangeSource),
        exchange.fetchOHLCV(symbolFormatted, '15m', 50, exchangeSource),
        exchange.fetchOHLCV(symbolFormatted, '1h', 100, exchangeSource),
        exchange.fetchOHLCV(symbolFormatted, '4h', 100, exchangeSource),
        exchange.fetchOHLCV(symbolFormatted, '1d', 200, exchangeSource)
      ]);

      let derivatives = { fundingRate: "indisponível", openInterest: "indisponível" };
      try {
        const funding = await exchange.fetchFundingRate(symbolFormatted, exchangeSource);
        if (funding) derivatives.fundingRate = funding.fundingRate;
      } catch (err) {}

      const analysisData = {
        ticker: {
          lastPrice: ticker.last,
          change24h: ticker.percentage,
          volume: ticker.quoteVolume,
          high: ticker.high,
          low: ticker.low
        },
        klines5m: k5m,
        klines15m: k15m,
        klines1h: k1h,
        klines4h: k4h,
        klines1d: k1d,
        derivatives
      };

      await sleep(150);
      
      webSocketService.sendScanUpdate('INDICADORES', `Rodando lógica Wilder RMA + Regra Anti-Repainting...`, symbolRaw);
      const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, exchangeSource, marketType);
      
      webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');
      logger.info(`[WS Scan] ✅ ${symbolRaw} (${exchangeSource}) finalizado.`);
      
      await sleep(100); // Backpressure
    } catch (error) {
      logger.error(`[WS Scan] ⚠️ Falha em ${symbolRaw} (${exchangeSource}): ${error.message}`);
      webSocketService.sendScanUpdate('ERRO', `Falha ao analisar ${symbolRaw}... pulando para a próxima.`, symbolRaw);
    }
  }

  // Finalização
  webSocketService.broadcast('SCAN_COMPLETE', { count: targetSymbols.length }, 'scans');
  logger.info(`✨ [WS Scan] Varredura Multi-Exchange completa (${targetSymbols.length} ativos varridos).`);
}
