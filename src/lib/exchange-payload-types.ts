export interface ProviderCandle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime?: number;
}

export type BinanceCandleRow = [number, string, string, string, string, string, number, ...unknown[]];
export type StringCandleRow = string[];

export interface BinanceTickerPayload {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  volume: string;
  quoteVolume: string;
  highPrice: string;
  lowPrice: string;
}

export interface HistoricalLiquidationPayload {
  symbol: string;
  side: 'BUY' | 'SELL';
  price: string;
  origQty: string;
  time: number;
}

export interface ExchangeListResponse<T> { result: { list: T[] } }
export interface ExchangeDataResponse<T> { data: T }

export interface BybitTickerPayload {
  symbol: string;
  lastPrice: string;
  price24hPcnt: string;
  volume24h: string;
  turnover24h: string;
  highPrice24h: string;
  lowPrice24h: string;
}

export interface OkxTickerPayload {
  sodUtc0: string;
  last: string;
  volCcy24h: string;
  high24h: string;
  low24h: string;
}

export interface MexcContractTickerPayload {
  lastPrice: string;
  fairPrice: string;
  volume24: string;
  amount24: string;
  high24Price: string;
  low24Price: string;
}

export interface GateTickerPayload {
  currency_pair: string;
  change?: string;
  last: string;
  open: string;
  volume: string;
  quote_volume: string;
  high: string;
  low: string;
}

export interface KucoinTickerPayload {
  symbol: string;
  last: string;
  changeRate: string;
  vol: string;
  volValue: string;
  high: string;
  low: string;
}
