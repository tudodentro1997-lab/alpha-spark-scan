import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { YahooFinanceAdapter, yahooFinance } from '../services/exchange/yahooFinanceAdapter.js';

describe('YahooFinanceAdapter unit tests', () => {
  const adapter = new YahooFinanceAdapter();

  describe('normalizeTimeframe', () => {
    it('normaliza timeframes padrão de cripto para Yahoo Finance', () => {
      assert.equal(adapter.normalizeTimeframe('1m'), '1m');
      assert.equal(adapter.normalizeTimeframe('5m'), '5m');
      assert.equal(adapter.normalizeTimeframe('15m'), '15m');
      assert.equal(adapter.normalizeTimeframe('1h'), '1h');
      assert.equal(adapter.normalizeTimeframe('4h'), '1h'); // agregado localmente em blocos de 4h
      assert.equal(adapter.normalizeTimeframe('1d'), '1d');
      assert.equal(adapter.normalizeTimeframe('1w'), '1wk');
      assert.equal(adapter.normalizeTimeframe('desconhecido'), '1d');
    });
  });

  describe('normalizeSymbol', () => {
    it('normaliza pares Forex', () => {
      assert.equal(adapter.normalizeSymbol('EUR/USD'), 'EURUSD=X');
      assert.equal(adapter.normalizeSymbol('GBPUSD'), 'GBPUSD=X');
      assert.equal(adapter.normalizeSymbol('USDJPY'), 'USDJPY=X');
    });

    it('normaliza commodities', () => {
      assert.equal(adapter.normalizeSymbol('GOLD'), 'GC=F');
      assert.equal(adapter.normalizeSymbol('XAUUSD'), 'GC=F');
      assert.equal(adapter.normalizeSymbol('SILVER'), 'SI=F');
      assert.equal(adapter.normalizeSymbol('OIL'), 'CL=F');
      assert.equal(adapter.normalizeSymbol('BRENT'), 'BZ=F');
    });

    it('normaliza ações brasileiras', () => {
      assert.equal(adapter.normalizeSymbol('PETR4'), 'PETR4.SA');
      assert.equal(adapter.normalizeSymbol('VALE3'), 'VALE3.SA');
    });

    it('preserva ações americanas e outros formatos normais', () => {
      assert.equal(adapter.normalizeSymbol('AAPL'), 'AAPL');
      assert.equal(adapter.normalizeSymbol('TSLA'), 'TSLA');
    });
  });

  describe('fetchOHLCV and fetchTicker with mock', () => {
    it('fetchOHLCV mapeia resultado do chart para formato CCXT', async () => {
      const originalChart = yahooFinance.chart;
      yahooFinance.chart = async (symbol, options) => {
        return {
          quotes: [
            {
              date: '2026-06-22T12:00:00.000Z',
              open: 1.08500,
              high: 1.08600,
              low: 1.08400,
              close: 1.08550,
              volume: 12000
            }
          ]
        };
      };

      try {
        const candles = await adapter.fetchOHLCV('EUR/USD', '1d', undefined, 1);
        assert.equal(candles.length, 1);
        const candle = candles[0];
        assert.equal(candle[1], 1.08500); // open
        assert.equal(candle[2], 1.08600); // high
        assert.equal(candle[3], 1.08400); // low
        assert.equal(candle[4], 1.08550); // close
        assert.equal(candle[5], 12000);   // volume
      } finally {
        yahooFinance.chart = originalChart;
      }
    });

    it('agrega candles horarios em OHLCV de 4h e respeita since', async () => {
      const originalChart = yahooFinance.chart;
      const since = Date.parse('2026-06-22T08:00:00.000Z');
      let receivedOptions;
      yahooFinance.chart = async (_symbol, options) => {
        receivedOptions = options;
        return {
          quotes: [
            { date: '2026-06-22T08:00:00.000Z', open: 10, high: 12, low: 9, close: 11, volume: 100 },
            { date: '2026-06-22T09:00:00.000Z', open: 11, high: 13, low: 10, close: 12, volume: 200 },
            { date: '2026-06-22T10:00:00.000Z', open: 12, high: 14, low: 11, close: 13, volume: 300 },
            { date: '2026-06-22T11:00:00.000Z', open: 13, high: 15, low: 12, close: 14, volume: 400 },
            { date: '2026-06-22T12:00:00.000Z', open: 14, high: 16, low: 13, close: 15, volume: 500 }
          ]
        };
      };

      try {
        const candles = await adapter.fetchOHLCV('AAPL', '4h', since, 10);
        assert.equal(receivedOptions.interval, '1h');
        assert.equal(receivedOptions.period1.getTime(), since - 24 * 60 * 60 * 1000);
        assert.deepEqual(candles[0], [since, 10, 15, 9, 14, 1000]);
        assert.deepEqual(candles[1], [Date.parse('2026-06-22T12:00:00.000Z'), 14, 16, 13, 15, 500]);
      } finally {
        yahooFinance.chart = originalChart;
      }
    });

    it('fetchTicker mapeia resultado do quote para formato CCXT', async () => {
      const originalQuote = yahooFinance.quote;
      yahooFinance.quote = async (symbol) => {
        return {
          regularMarketTime: '2026-06-22T12:00:00.000Z',
          regularMarketDayHigh: 1.08600,
          regularMarketDayLow: 1.08400,
          bid: 1.08540,
          ask: 1.08550,
          regularMarketPrice: 1.08545,
          regularMarketPreviousClose: 1.08300,
          regularMarketVolume: 15000
        };
      };

      try {
        const ticker = await adapter.fetchTicker('EUR/USD');
        assert.equal(ticker.symbol, 'EUR/USD');
        assert.equal(ticker.high, 1.08600);
        assert.equal(ticker.low, 1.08400);
        assert.equal(ticker.bid, 1.08540);
        assert.equal(ticker.ask, 1.08550);
        assert.equal(ticker.last, 1.08545);
        assert.equal(ticker.close, 1.08300);
        assert.equal(ticker.volume, 15000);
      } finally {
        yahooFinance.quote = originalQuote;
      }
    });
  });
});
