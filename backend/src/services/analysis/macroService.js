import axios from 'axios';
import logger from '../../utils/logger.js';

class MacroService {
  constructor() {
    this.cache = {
      data: this.emptyData(),
      timestamp: 0,
    };
    this.CACHE_DURATION = 15 * 60 * 1000;
    this.isUpdating = false;
  }

  emptyData() {
    return {
      fearGreed: null,
      fngClassification: 'Unavailable',
      btcDominance: null,
      ethDominance: null,
      totalMarketCap: null,
      totalVolume24h: null,
      fundingRate: null,
      openInterest: null,
      longShortRatio: null,
      btcVolatility24h: null,
      btcCorrelation: null,
      sp500Change: null,
      dxyChange: null,
      recommendedAction: 'Dados macro insuficientes. Aguardar atualizacao das fontes reais.',
      marketPhase: 'Indisponivel',
      sources: {},
      timestamp: Date.now()
    };
  }

  async getCMCFearGreed() {
    const cmcKey = process.env.CMC_API_KEY;
    const timeout = 3000;

    if (cmcKey && cmcKey !== 'Configure no painel do Render' && cmcKey.length > 5) {
      try {
        const res = await axios.get('https://pro-api.coinmarketcap.com/v3/fear-and-greed/latest', {
          headers: { 'X-CMC_PRO_API_KEY': cmcKey },
          timeout
        });
        if (res.data?.data?.value) {
          const value = Number(res.data.data.value);
          if (Number.isFinite(value)) {
            return {
              value,
              classification: res.data.data.value_classification || this.classifyFnG(value),
              source: 'coinmarketcap_pro'
            };
          }
        }
      } catch (error) {
        logger.warn(`[MacroService] Falha na API Pro da CMC: ${error.message}`);
      }
    }

    try {
      const res = await axios.get('https://api.coinmarketcap.com/data-api/v3/fear-greed/latest', {
        timeout,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://coinmarketcap.com/'
        }
      });
      if (res.data?.data?.value) {
        const value = Number(res.data.data.value);
        if (Number.isFinite(value)) return { value, classification: this.classifyFnG(value), source: 'coinmarketcap_public' };
      }
    } catch (error) {
      logger.warn(`[MacroService] Falha na API Publica CMC: ${error.message}`);
    }

    try {
      const altRes = await axios.get('https://api.alternative.me/fng/', { timeout: 2000 });
      if (altRes.data?.data?.[0]?.value) {
        const value = Number(altRes.data.data[0].value);
        if (Number.isFinite(value)) {
          return { value, classification: altRes.data.data[0].value_classification || this.classifyFnG(value), source: 'alternative_me' };
        }
      }
    } catch (error) {
      logger.warn(`[MacroService] Falha na API Alternative.me: ${error.message}`);
    }

    return { value: null, classification: 'Unavailable', source: null };
  }

  classifyFnG(value) {
    if (value >= 75) return 'Extreme Greed';
    if (value >= 55) return 'Greed';
    if (value >= 45) return 'Neutral';
    if (value >= 25) return 'Fear';
    return 'Extreme Fear';
  }

  getMacroData() {
    const now = Date.now();
    if (!this.isUpdating && (now - this.cache.timestamp > this.CACHE_DURATION)) {
      this.refreshCacheInBackground();
    }
    return this.cache.data;
  }

  async refreshCacheInBackground() {
    if (this.isUpdating) return;
    this.isUpdating = true;

    try {
      logger.info('[Macro] Iniciando atualizacao em background com fontes reais...');
      const timeout = 6000;

      const [fngResult, globalRes, spRes, dxyRes, fundingRes, oiRes, lsRes, btcKRes, ethKRes] = await Promise.allSettled([
        this.getCMCFearGreed(),
        axios.get('https://api.coingecko.com/api/v3/global', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/^GSPC?interval=1d&range=5d', { timeout }),
        axios.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d&range=5d', { timeout }),
        axios.get('https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1', { timeout }),
        axios.get('https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT', { timeout }),
        axios.get('https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=5m&limit=1', { timeout }),
        axios.get('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=24', { timeout }),
        axios.get('https://api.binance.com/api/v3/klines?symbol=ETHUSDT&interval=1h&limit=24', { timeout })
      ]);

      const fng = fngResult.status === 'fulfilled' ? fngResult.value : { value: null, classification: 'Unavailable', source: null };
      const gData = globalRes.status === 'fulfilled' ? globalRes.value.data?.data : null;

      const btcDominance = this.numberOrNull(gData?.market_cap_percentage?.btc);
      const ethDominance = this.numberOrNull(gData?.market_cap_percentage?.eth);
      const totalMarketCap = this.numberOrNull(gData?.total_market_cap?.usd);
      const totalVolume24h = this.numberOrNull(gData?.total_volume?.usd);
      const sp500Change = this.extractYahooChange(spRes);
      const dxyChange = this.extractYahooChange(dxyRes);

      const fundingRaw = fundingRes.status === 'fulfilled' && Array.isArray(fundingRes.value.data)
        ? fundingRes.value.data[0]?.fundingRate
        : null;
      const fundingRate = this.numberOrNull(fundingRaw);
      const openInterest = this.numberOrNull(oiRes.status === 'fulfilled' ? oiRes.value.data?.openInterest : null);
      const longShortRatio = this.numberOrNull(lsRes.status === 'fulfilled' && Array.isArray(lsRes.value.data) ? lsRes.value.data[0]?.longShortRatio : null);

      const btcCloses = btcKRes.status === 'fulfilled' && Array.isArray(btcKRes.value.data)
        ? btcKRes.value.data.map(k => Number(k[4])).filter(Number.isFinite)
        : [];
      const ethCloses = ethKRes.status === 'fulfilled' && Array.isArray(ethKRes.value.data)
        ? ethKRes.value.data.map(k => Number(k[4])).filter(Number.isFinite)
        : [];
      const btcCorrelation = btcCloses.length >= 20 && ethCloses.length >= 20
        ? Math.round(this.calculateCorrelation(btcCloses, ethCloses) * 100)
        : null;
      const btcVolatility24h = this.calculateRealizedVolatilityPct(btcCloses);

      const data = {
        fearGreed: fng.value,
        fngClassification: fng.classification,
        btcDominance: btcDominance !== null ? Number(btcDominance.toFixed(2)) : null,
        ethDominance: ethDominance !== null ? Number(ethDominance.toFixed(2)) : null,
        totalMarketCap,
        totalVolume24h,
        fundingRate,
        openInterest,
        longShortRatio,
        btcVolatility24h,
        sp500Change,
        dxyChange,
        btcCorrelation: btcCorrelation === null ? null : Math.max(10, Math.min(99, btcCorrelation)),
        recommendedAction: this.generateRecommendedAction(fng.value, sp500Change),
        marketPhase: this.determineMarketPhase(fng.value),
        sources: {
          fearGreed: fng.source,
          globalMarket: gData ? 'coingecko_global' : null,
          fundingRate: fundingRate !== null ? 'binance_futures_fundingRate' : null,
          openInterest: openInterest !== null ? 'binance_futures_openInterest' : null,
          longShortRatio: longShortRatio !== null ? 'binance_futures_globalLongShortAccountRatio' : null,
          btcVolatility24h: btcVolatility24h !== null ? 'binance_spot_klines_1h_24' : null,
          btcCorrelation: btcCorrelation !== null ? 'binance_spot_klines_btc_eth_1h_24' : null,
          sp500: sp500Change !== null ? 'yahoo_finance_chart' : null,
          dxy: dxyChange !== null ? 'yahoo_finance_chart' : null
        },
        timestamp: Date.now()
      };

      this.cache = { data, timestamp: Date.now() };
      logger.info(`[Macro] Atualizado com fontes reais: F&G=${fng.value ?? 'N/A'}, BTC.D=${data.btcDominance ?? 'N/A'}, Vol24h=${totalVolume24h ?? 'N/A'}`);
    } catch (error) {
      logger.error(`[Macro] Erro na atualizacao background: ${error.message}`);
    } finally {
      this.isUpdating = false;
    }
  }

  numberOrNull(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  extractYahooChange(result) {
    if (result.status !== 'fulfilled') return null;
    const closes = result.value.data?.chart?.result?.[0]?.indicators?.quote?.[0]?.close?.filter(c => c !== null) || [];
    if (closes.length < 2) return null;
    const last = Number(closes[closes.length - 1]);
    const prev = Number(closes[closes.length - 2]);
    if (!Number.isFinite(last) || !Number.isFinite(prev) || prev === 0) return null;
    return Number((((last - prev) / prev) * 100).toFixed(2));
  }

  calculateCorrelation(x, y) {
    const n = Math.min(x.length, y.length);
    if (n < 2) return 0;
    const xs = x.slice(-n);
    const ys = y.slice(-n);
    const sumX = xs.reduce((a, b) => a + b, 0);
    const sumY = ys.reduce((a, b) => a + b, 0);
    const sumXY = xs.reduce((a, b, i) => a + (b * ys[i]), 0);
    const sumX2 = xs.reduce((a, b) => a + (b * b), 0);
    const sumY2 = ys.reduce((a, b) => a + (b * b), 0);
    const denominator = Math.sqrt(((n * sumX2) - (sumX * sumX)) * ((n * sumY2) - (sumY * sumY)));
    if (denominator === 0) return 0;
    return ((n * sumXY) - (sumX * sumY)) / denominator;
  }

  calculateRealizedVolatilityPct(closes = []) {
    const returns = [];
    for (let i = 1; i < closes.length; i += 1) {
      const prev = Number(closes[i - 1]);
      const current = Number(closes[i]);
      if (prev > 0 && Number.isFinite(current)) returns.push((current - prev) / prev);
    }
    if (returns.length < 2) return null;
    const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (returns.length - 1);
    return Math.sqrt(variance * 24) * 100;
  }

  generateRecommendedAction(fng, sp) {
    if (fng === null || fng === undefined) return 'Dados macro insuficientes. Aguardar atualizacao das fontes reais.';
    if (fng < 25) return 'Acumulo estrategico em suportes HTF. O panico gera janelas de valor institucional.';
    if (fng > 75) return 'Realizacao parcial de lucros. Evite FOMO em zonas de euforia extrema.';
    if (sp !== null && sp < -1) return 'Protecao de capital. Mercado acionario em queda pressiona cripto.';
    if (sp !== null && sp > 1) return 'Continuidade de tendencia. Otimismo macro favorece ativos de risco.';
    return 'Aguardar confirmacao de volume acima de resistencias imediatas.';
  }

  determineMarketPhase(fng) {
    if (fng === null || fng === undefined) return 'Indisponivel';
    if (fng > 75) return 'Euforia';
    if (fng < 25) return 'Panico/Oportunidade';
    if (fng > 55) return 'Bull Market';
    if (fng < 45) return 'Bear Market';
    return 'Lateralizacao';
  }
}

export const macroService = new MacroService();
