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

  async getCMCFearGreed() {
    const cmcKey = process.env.CMC_API_KEY;
    const timeout = 5000;

    // 1. Tentar API Pro Oficial (se houver chave)
    if (cmcKey && cmcKey !== 'Configure no painel do Render' && cmcKey.length > 5) {
      try {
        const res = await axios.get('https://pro-api.coinmarketcap.com/v3/fear-and-greed/latest', {
          headers: { 'X-CMC_PRO_API_KEY': cmcKey },
          timeout
        });
        if (res.data?.data?.value) {
          const v = res.data.data.value;
          return { value: v, classification: res.data.data.value_classification || 'Neutral' };
        }
      } catch (e) {
        logger.warn(`[MacroService] Falha na API Pro da CMC: ${e.message}`);
      }
    }

    // 2. Tentar API Pública (Browser-like) - Bypass de Bot Protection
    try {
      const res = await axios.get('https://api.coinmarketcap.com/data-api/v3/fear-greed/latest', {
        timeout,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json, text/plain, */*',
          'Referer': 'https://coinmarketcap.com/',
          'Origin': 'https://coinmarketcap.com'
        }
      });

      if (res.data?.data?.value) {
        const v = res.data.data.value;
        const classify = (val) => {
          if (val >= 75) return 'Extreme Greed';
          if (val >= 55) return 'Greed';
          if (val >= 45) return 'Neutral';
          if (val >= 25) return 'Fear';
          return 'Extreme Fear';
        };
        return { value: v, classification: classify(v) };
      }
    } catch (e) {
      logger.error(`[MacroService] Falha ao coletar CMC Real: ${e.message}.`);
    }

    // 3. Fallback Seguro (sem simulação inventada)
    try {
      const altRes = await axios.get('https://api.alternative.me/fng/', { timeout: 3000 });
      if (altRes.data?.data?.[0]?.value) {
        const v = parseInt(altRes.data.data[0].value);
        return { value: v, classification: altRes.data.data[0].value_classification, source: 'Alternative.me' };
      }
    } catch (e) {}

    return { value: 50, classification: 'Neutral (Fallback)' };
  }

  async getMacroData() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      return this.cache.data;
    }

    try {
      logger.info('🌐 Buscando dados macro (CMC Fear & Greed, BTC.D, S&P500)...');
      
      const timeout = 6000;
      const [fngResult, globalRes, sp500Res, dxyRes] = await Promise.allSettled([
        this.getCMCFearGreed(),
        axios.get('https://api.coingecko.com/api/v3/global', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/^GSPC?interval=1d&range=5d', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d&range=5d', { timeout })
      ]);

      const fearGreed = (fngResult.status === 'fulfilled' && fngResult.value)
        ? fngResult.value.value
        : 50;

      const fngClassification = (fngResult.status === 'fulfilled' && fngResult.value)
        ? fngResult.value.classification
        : 'Neutral';
      
      const btcDominance = (globalRes.status === 'fulfilled' && globalRes.value.data?.data?.market_cap_percentage) 
        ? globalRes.value.data.data.market_cap_percentage.btc 
        : null;

      const ethDominance = (globalRes.status === 'fulfilled' && globalRes.value.data?.data?.market_cap_percentage) 
        ? globalRes.value.data.data.market_cap_percentage.eth 
        : null;

      const totalMarketCap = (globalRes.status === 'fulfilled' && globalRes.value.data?.data?.total_market_cap) 
        ? globalRes.value.data.data.total_market_cap.usd 
        : null;

      const totalVolume24h = (globalRes.status === 'fulfilled' && globalRes.value.data?.data?.total_volume) 
        ? globalRes.value.data.data.total_volume.usd 
        : null;
      
      const getChange = (res) => {
        if (res.status !== 'fulfilled' || !res.value.data?.chart?.result?.[0]) return null;
        try {
          const indicators = res.value.data.chart.result[0].indicators.quote[0].close;
          if (!indicators || indicators.length < 2) return null;
          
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

      // Métricas de Derivativos (Binance Futures)
      let fundingRate = 0.01;
      let openInterest = 18500000000;
      
      try {
        // Usar API direta de futuros para evitar conflitos de versão do CCXT
        const [frRes, oiRes] = await Promise.all([
          axios.get('https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT', { timeout: 4000 }),
          axios.get('https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT', { timeout: 4000 })
        ]);

        if (frRes.data?.lastFundingRate) {
          fundingRate = parseFloat(frRes.data.lastFundingRate) * 100; // converter 0.0001 -> 0.01%
        }
        if (oiRes.data?.openInterest) {
          openInterest = parseFloat(oiRes.data.openInterest);
        }
      } catch (e) {
        logger.warn(`[MacroService] Falha ao buscar derivativos via API direta: ${e.message}`);
        // Fallback para CCXT se a API direta falhar
        try {
          const ccxt = await import('ccxt');
          const binance = new ccxt.default.binance();
          const ticker = await binance.fetchTicker('BTC/USDT');
          // No spot não tem FR/OI, então mantemos o mock seguro ou o anterior
        } catch (e2) {}
      }

      const data = {
        fearGreed,
        fngClassification,
        btcDominance: btcDominance ? parseFloat(btcDominance.toFixed(2)) : null,
        ethDominance: ethDominance ? parseFloat(ethDominance.toFixed(2)) : null,
        totalMarketCap,
        totalVolume24h,
        fundingRate: parseFloat(fundingRate.toFixed(4)),
        openInterest: parseFloat(openInterest.toFixed(0)),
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
