import axios from 'axios';

const nativeGet = axios.get.bind(axios);

const TF_MS = {
  '1m': 60_000,
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '2h': 2 * 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '6h': 6 * 60 * 60_000,
  '12h': 12 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000,
};

const BYBIT_INTERVAL = {
  '1m': '1',
  '3m': '3',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '2h': '120',
  '4h': '240',
  '6h': '360',
  '12h': '720',
  '1d': 'D',
  '1w': 'W',
};

function isBinanceKlineUrl(url) {
  return typeof url === 'string' && (
    url.includes('api.binance.com/api/v3/klines') ||
    url.includes('fapi.binance.com/fapi/v1/klines')
  );
}

function mapBybitRow(row, timeframe) {
  const openTime = Number(row[0]);
  const intervalMs = TF_MS[timeframe] || 60_000;
  return [
    openTime,
    String(row[1]),
    String(row[2]),
    String(row[3]),
    String(row[4]),
    String(row[5]),
    openTime + intervalMs - 1,
    String(row[6] || 0),
    0,
    '0',
    '0',
    '0'
  ];
}

async function fetchBybitKlines(url, config = {}) {
  const params = config.params || {};
  const symbol = String(params.symbol || '').toUpperCase();
  const timeframe = String(params.interval || '1m');
  const interval = BYBIT_INTERVAL[timeframe];
  const intervalMs = TF_MS[timeframe];
  const startTime = Number(params.startTime || 0);
  const requestedEnd = Number(params.endTime || Date.now());
  const requestedLimit = Math.max(1, Math.min(1000, Number(params.limit || 1000)));

  if (!symbol || !interval || !intervalMs || !startTime) {
    throw new Error(`Parametros invalidos para fallback Bybit: symbol=${symbol}, timeframe=${timeframe}`);
  }

  // Limita a janela ao primeiro lote a partir do cursor. Assim o loop externo do
  // replay continua paginando para frente como faria com a Binance.
  const chunkEnd = Math.min(requestedEnd, startTime + intervalMs * (requestedLimit - 1));
  const category = url.includes('fapi.binance.com') ? 'linear' : 'spot';

  const response = await nativeGet('https://api.bybit.com/v5/market/kline', {
    params: {
      category,
      symbol,
      interval,
      start: startTime,
      end: chunkEnd,
      limit: requestedLimit
    },
    timeout: Math.max(20_000, Number(config.timeout || 0))
  });

  if (Number(response.data?.retCode) !== 0) {
    throw new Error(`Bybit rejeitou ${symbol} ${timeframe}: ${response.data?.retMsg || 'erro desconhecido'}`);
  }

  const list = Array.isArray(response.data?.result?.list) ? response.data.result.list : [];
  const rows = list
    .map(row => mapBybitRow(row, timeframe))
    .filter(row => Number(row[0]) >= startTime && Number(row[0]) <= requestedEnd)
    .sort((a, b) => Number(a[0]) - Number(b[0]));

  return { ...response, data: rows };
}

axios.get = async function patchedGet(url, config = {}) {
  if (!isBinanceKlineUrl(url)) return nativeGet(url, config);

  try {
    return await nativeGet(url, config);
  } catch (error) {
    const status = error?.response?.status;
    if (![403, 451].includes(status) && status !== undefined) throw error;
    console.warn(`[BACKTEST-DATA] Binance indisponivel (${status || error.message}); usando Bybit para ${config?.params?.symbol} ${config?.params?.interval}.`);
    return fetchBybitKlines(url, config);
  }
};

await import('./liveReplayBinance90d10symbols.mjs');
