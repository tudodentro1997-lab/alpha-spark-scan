import axios from 'axios';
import logger from '../../utils/logger.js';

class MacroService {
  constructor() {
    this.cache = {
      data: {
        fearGreed: 50,
        fngClassification: 'Neutral',
        btcDominance: 52.4,
        ethDominance: 17.2,
        totalMarketCap: 2600000000000,
        totalVolume24h: 95000000000,
        fundingRate: 0.01,
        openInterest: 18500000000,
        sp500Change: 0,
        dxyChange: 0,
        marketPhase: "Lateralização",
        timestamp: Date.now()
      },
      timestamp: 0,
    };
    this.CACHE_DURATION = 15 * 60 * 1000; // 15 minutos
    this.isUpdating = false;
  }

  async getCMCFearGreed() {
    const cmcKey = process.env.CMC_API_KEY;
    const timeout = 3000; // Timeouts mais agressivos para não prender o motor

    // 1. Tentar API Pro Oficial
    if (cmcKey && cmcKey !== 'Configure no painel do Render' && cmcKey.length > 5) {
      try {
        const res = await axios.get('https://pro-api.coinmarketcap.com/v3/fear-and-greed/latest', {
          headers: { 'X-CMC_PRO_API_KEY': cmcKey },
          timeout
        });
        if (res.data?.data?.value) {
          const v = parseInt(res.data.data.value);
          const classif = res.data.data.value_classification || 'Neutral';
          return { value: v, classification: classif };
        }
      } catch (e) {
        logger.warn(`[MacroService] Falha na API Pro da CMC: ${e.message}`);
      }
    }

    // 2. Tentar API Pública (Browser-like)
    try {
      const res = await axios.get('https://api.coinmarketcap.com/data-api/v3/fear-greed/latest', {
        timeout,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://coinmarketcap.com/'
        }
      });
      if (res.data?.data?.value) {
        const v = parseInt(res.data.data.value);
        return { value: v, classification: this.classifyFnG(v) };
      }
    } catch (e) {
      logger.warn(`[MacroService] Falha na API Pública CMC: ${e.message}`);
    }

    // 3. Last Fallback (Alternative.me)
    try {
      const altRes = await axios.get('https://api.alternative.me/fng/', { timeout: 2000 });
      if (altRes.data?.data?.[0]?.value) {
        const v = parseInt(altRes.data.data[0].value);
        return { value: v, classification: altRes.data.data[0].value_classification };
      }
    } catch (e) {}

    return { value: 50, classification: 'Neutral' };
  }

  classifyFnG(val) {
    if (val >= 75) return 'Extreme Greed';
    if (val >= 55) return 'Greed';
    if (val >= 45) return 'Neutral';
    if (val >= 25) return 'Fear';
    return 'Extreme Fear';
  }

  /**
   * REBALANÇAMENTO INSTITUCIONAL:
   * Sempre retorna o cache IMEDIATAMENTE.
   * Se o cache estiver expirado, dispara a atualização em background (sem await).
   */
  getMacroData() {
    const now = Date.now();
    
    // Se cache expirou e não estamos atualizando, dispara em background
    if (!this.isUpdating && (now - this.cache.timestamp > this.CACHE_DURATION)) {
      this.refreshCacheInBackground();
    }

    // Retorna o que tiver no cache AGORA (0ms de atraso)
    return this.cache.data;
  }

  async refreshCacheInBackground() {
    if (this.isUpdating) return;
    this.isUpdating = true;
    
    try {
      logger.info('🔄 [Macro] Iniciando atualização em background...');
      const timeout = 6000;
      
      const [fngResult, globalRes, spRes, dxyRes] = await Promise.allSettled([
        this.getCMCFearGreed(),
        axios.get('https://api.coingecko.com/api/v3/global', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/^GSPC?interval=1d&range=5d', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d&range=5d', { timeout })
      ]);

      const fearGreed = (fngResult.status === 'fulfilled') ? fngResult.value.value : 50;
      const fngClassification = (fngResult.status === 'fulfilled') ? fngResult.value.classification : 'Neutral';
      
      const gData = (globalRes.status === 'fulfilled') ? globalRes.value.data?.data : null;
      const btcDominance = gData?.market_cap_percentage?.btc || 52.4;
      const totalMarketCap = gData?.total_market_cap?.usd || 2600000000000;

      const data = {
        fearGreed,
        fngClassification,
        btcDominance: parseFloat(btcDominance.toFixed(2)),
        totalMarketCap,
        marketPhase: this.determineMarketPhase(fearGreed, btcDominance),
        timestamp: Date.now()
      };

      this.cache = { data, timestamp: Date.now() };
      logger.info(`✅ [Macro] Atualizado com sucesso (F&G: ${fearGreed})`);
    } catch (e) {
      logger.error(`❌ [Macro] Erro na atualização background: ${e.message}`);
    } finally {
      this.isUpdating = false;
    }
  }

  determineMarketPhase(fng, btcDom) {
    if (fng > 75) return "Euforia";
    if (fng < 25) return "Pânico/Oportunidade";
    if (fng > 55) return "Bull Market";
    if (fng < 45) return "Bear Market";
    return "Lateralização";
  }
}

export const macroService = new MacroService();
