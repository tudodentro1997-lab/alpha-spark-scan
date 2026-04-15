import axios from 'axios';
import logger from '../../utils/logger.js';

class MacroService {
  constructor() {
    this.cache = {
      data: null,
      timestamp: 0,
    };
    this.CACHE_DURATION = 60 * 60 * 1000; // 1 hour
  }

  async getMacroData() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      return this.cache.data;
    }

    try {
      logger.info('🌐 Buscando dados macro (Fear & Greed, BTC.D, S&P500)...');
      
      const [fngRes, globalRes, sp500Res, dxyRes] = await Promise.allSettled([
        axios.get('https://api.alternative.me/fng/?limit=1'),
        axios.get('https://api.coingecko.com/api/v3/global'),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/^GSPC?interval=1d&range=5d'),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d&range=5d')
      ]);

      const fearGreed = fngRes.status === 'fulfilled' ? parseInt(fngRes.value.data.data[0].value) : null;
      const fngClassification = fngRes.status === 'fulfilled' ? fngRes.value.data.data[0].value_classification : 'Desconhecido';
      
      const btcDominance = globalRes.status === 'fulfilled' ? globalRes.value.data.data.market_cap_percentage.btc : null;
      
      const getChange = (res) => {
        if (res.status !== 'fulfilled') return null;
        const indicators = res.value.data.chart.result[0].indicators.quote[0].close;
        const last = indicators[indicators.length - 1];
        const prev = indicators[indicators.length - 2];
        return ((last - prev) / prev) * 100;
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
      logger.error('❌ Erro ao buscar dados macro:', error.message);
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
