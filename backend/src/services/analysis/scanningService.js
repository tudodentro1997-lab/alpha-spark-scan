import { webSocketService } from '../websocket/index.js';
import { exchange } from '../exchange.js';
import * as analysisService from './index.js';
import logger from '../../utils/logger.js';

const SCAN_SYMBOLS = [
  'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
  'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
  'POL/USDT', 'NEAR/USDT', 'APT/USDT', 'ARB/USDT', 'OP/USDT',
  'SUI/USDT', 'UNI/USDT', 'LTC/USDT', 'ATOM/USDT', 'TRX/USDT'
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function runStreamingScan(options = {}) {
  const marketType = options.market || 'spot';
  
  logger.info(`🔍 [WS] Iniciando varredura streaming (${marketType.toUpperCase()})...`);
  
  for (const symbol of SCAN_SYMBOLS) {
    try {
      // 1. Telemetria inicial
      webSocketService.sendScanUpdate('CONEXÃO', `Estabelecendo enlace institucional com ${symbol}...`, symbol);
      await sleep(150);
      
      // 2. Coleta de Dados Profunda
      webSocketService.sendScanUpdate('DADOS', `Buscando histórico de candles (1h/1d)...`, symbol);
      
      await exchange.initExchange();
      const symbolFormatted = exchange.normalizeSymbol(symbol);
      
      const [ticker, k5m, k15m, k1h, k4h, k1d] = await Promise.all([
        exchange.exchange.fetchTicker(symbolFormatted),
        exchange.fetchOHLCV(symbolFormatted, '5m', 50),
        exchange.fetchOHLCV(symbolFormatted, '15m', 50),
        exchange.fetchOHLCV(symbolFormatted, '1h', 100),
        exchange.fetchOHLCV(symbolFormatted, '4h', 100),
        exchange.fetchOHLCV(symbolFormatted, '1d', 200)
      ]);

      let derivatives = { fundingRate: "indisponível", openInterest: "indisponível" };
      try {
        const funding = await exchange.fetchFundingRate(symbolFormatted);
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
      
      // 3. Processamento
      webSocketService.sendScanUpdate('INDICADORES', `Calculando RSI, MACD e Médias Móveis...`, symbol);
      const analysis = await analysisService.analyzeAsset(symbolFormatted, analysisData, 'binance', marketType);
      
      // 4. Envio do Resultado
      webSocketService.broadcast('SCAN_RESULT', analysis, 'scans');
      logger.info(`[WS Scan] ✅ ${symbol} finalizado.`);
      
      await sleep(100);
    } catch (error) {
      logger.error(`[WS Scan] ⚠️ Falha em ${symbol}: ${error.message}`);
      webSocketService.sendScanUpdate('ERRO', `Falha ao analisar ${symbol}: ${error.message.substring(0, 40)}...`, symbol);
    }
  }

  // Finalização
  webSocketService.broadcast('SCAN_COMPLETE', { count: SCAN_SYMBOLS.length }, 'scans');
  logger.info(`✨ [WS Scan] Varredura completa para ${SCAN_SYMBOLS.length} ativos.`);
}
