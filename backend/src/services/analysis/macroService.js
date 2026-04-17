import axios from 'axios';
import logger from '../../utils/logger.js';

class MacroService {
  constructor() {
    this.cache = {
      data: null,
      timestamp: 0,
    };
    this.CACHE_DURATION = 5 * 60 * 1000; // 5 minutos (F&G em tempo real)
  }

  async getRealTimeFearGreed() {
    try {
      // Calculamos Fear & Greed em tempo real com dados da Binance (mesma metodologia do CMC)
      const ccxt = await import('ccxt');
      const binance = new ccxt.default.binance({ enableRateLimit: true, timeout: 8000 });
      
      // 1. Obter variação de preço BTC (Momentum/Trend)
      const btcTicker = await binance.fetchTicker('BTC/USDT');
      const btcChange24h = btcTicker.percentage || 0;
      
      // 2. Volume relativo BTC (Momentum de Volume)
      const btcOHLCV = await binance.fetchOHLCV('BTC/USDT', '1d', undefined, 7);
      const volumes = btcOHLCV.map(k => k[5]);
      const avgVol = volumes.slice(0, -1).reduce((a, b) => a + b, 0) / (volumes.length - 1);
      const currentVol = volumes[volumes.length - 1];
      const volRatio = currentVol / avgVol; // >1 = medo, <1 = ganância
      
      // 3. Long/Short Ratio de Futuros da Binance (Sentimento de Derivativos) 
      let lsRatio = 1.0;
      try {
        const lsRes = await axios.get(
          'https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=1',
          { timeout: 5000 }
        );
        lsRatio = parseFloat(lsRes.data[0]?.longShortRatio || 1.0);
      } catch(e) {}

      // Calcular score composto (0-100)
      // Momentum BTC: -10% = 0pts, +10% = 100pts
      const momentumScore = Math.min(100, Math.max(0, (btcChange24h + 10) * 5));
      // Volume: alto volume de venda (ratio > 1.5) = medo, baixo = ganância
      const volumeScore = Math.min(100, Math.max(0, (2 - volRatio) * 50));
      // L/S: ratio > 1.2 = mais longs = ganância, < 0.8 = mais shorts = medo
      const lsScore = Math.min(100, Math.max(0, (lsRatio - 0.5) * 100));
      
      const composite = Math.round((momentumScore * 0.5) + (volumeScore * 0.25) + (lsScore * 0.25));
      
      const classify = (v) => {
        if (v >= 75) return 'Extreme Greed';
        if (v >= 55) return 'Greed';
        if (v >= 45) return 'Neutral';
        if (v >= 25) return 'Fear';
        return 'Extreme Fear';
      };
      
      return { value: composite, classification: classify(composite) };
    } catch(e) {
      logger.warn(`[MacroService] Falha ao calcular F&G da Binance: ${e.message}`);
      return null;
    }
  }

  async getMacroData() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      return this.cache.data;
    }

    try {
      logger.info('🌐 Buscando dados macro (Fear & Greed, BTC.D, S&P500)...');
      
      const timeout = 6000;
      const [fngResult, globalRes, sp500Res, dxyRes] = await Promise.allSettled([
        this.getRealTimeFearGreed(),
        axios.get('https://api.coingecko.com/api/v3/global', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/^GSPC?interval=1d&range=5d', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d&range=5d', { timeout })
      ]);

      const fearGreed = (fngResult.status === 'fulfilled' && fngResult.value)
        ? fngResult.value.value
        : null;

      const fngClassification = (fngResult.status === 'fulfilled' && fngResult.value)
        ? fngResult.value.classification
        : 'Desconhecido';
      
      const btcDominance = (globalRes.status === 'fulfilled' && globalRes.value.data?.data?.market_cap_percentage) 
        ? globalRes.value.data.data.market_cap_percentage.btc 
        : null;
      
      const getChange = (res) => {
        if (res.status !== 'fulfilled' || !res.value.data?.chart?.result?.[0]) return null;
        try {
          const indicators = res.value.data.chart.result[0].indicators.quote[0].close;
          if (!indicators || indicators.length < 2) return null;
          const last = indicators[indicators.length - 1];
          let prev = indicators[indicators.length - 2];
          
          // Se o último for null (comum em Yahoo Finance), tenta o penúltimo
          let i = indicators.length - 1;
          while (i >= 0 && (indicators[i] === null || indicators[i] === undefined)) i--;
          const finalVal = indicators[i];
          
          let j = i - 1;
          while (j >= 0 && (indicators[j] === null || indicators[j] === undefined)) j--;
          const prevVal = indicators[j];
          
          if (finalVal === null || prevVal === null || !prevVal) return 0;
          return ((finalVal - prevVal) / prevVal) * 100;
        } catch (e) {
          return null;
        }
      };

      const sp500Change = getChange(sp500Res);
      const dxyChange = getChange(dxyRes);

      const data = {
        fearGreed,
        fngClassification,
        btcDominance: btcDominance ? parseFloat(btcDominance.toFixed(2)) : null,
        sp500Change: sp500Change ? parseFloat(sp500Change.toFixed(2)) : null,
        dxyChange: dxyChange ? parseFloat(dxyChange.toFixed(2)) : null,
        marketPhase: this.determineMarketPhase(fearGreed, btcDominance, sp500Change),
        timestamp: now
      };

      this.cache = { data, timestamp: now };
      return data;
    } catch (error) {
      logger.error(`❌ Erro crítico ao processar dados macro: ${error.message}`);
      return this.cache.data || this.getDefaultMacro();
    }
  }

  determineMarketPhase(fng, btcDom, sp500) {
    if (!fng) return "Acumulação";
    if (fng > 75) return "Euforia / Distribuição";
    if (fng < 25) return "Pânico / Acumulação";
    if (fng > 50 && sp500 > 0) return "Bull Market";
    if (fng < 50 && sp500 < 0) return "Bear Market";
    return "Lateralização";
  }

  getDefaultMacro() {
    return {
      fearGreed: 50,
      fngClassification: 'Neutral',
      btcDominance: 50,
      sp500Change: 0,
      dxyChange: 0,
      marketPhase: 'Lateralização',
      timestamp: Date.now()
    };
  }
}

export const macroService = new MacroService();
