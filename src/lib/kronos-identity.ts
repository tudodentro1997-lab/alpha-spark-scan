const canonicalKey = (value: string) => value.toUpperCase().replace(/\//g, '');
const requestedPairKey = (value: string) => value.toUpperCase().replace(/[/_-]/g, '');

export function chartSymbolForAsset(value: string, market: string): string {
  const symbol = value.trim().toUpperCase();
  if (!symbol || !['spot', 'futures'].includes(market) || symbol.includes('/') || symbol.includes(':')) return symbol;
  const quotes = ['USDT', 'USDC', 'BUSD', 'DAI', 'EUR', 'BRL'];
  return quotes.some(quote => symbol.endsWith(quote) && symbol.length > quote.length) ? symbol : `${symbol}USDT`;
}

// Settlement is part of a futures contract, not an interchangeable suffix.
export function sameKronosSymbol(a: string, b: string): boolean {
  if (!a || !b) return false;
  return canonicalKey(a) === canonicalKey(b);
}

// An identical anchor is necessary, but does not prove the full histories match.
export function matchesKronosChartAnchor(snapshot: { lastClosedAt: number; candles: Array<{ close: number }> } | null | undefined,
  forecast: { lastClosedAt: number; referencePrice?: number } | null | undefined): boolean {
  const close = snapshot?.candles?.at(-1)?.close;
  return Number.isFinite(close) && Number.isFinite(forecast?.referencePrice) && close! > 0 &&
    snapshot?.lastClosedAt === forecast?.lastClosedAt && close === forecast?.referencePrice;
}

export function matchesKronosRequest(requested: string, canonical: string, market: string): boolean {
  if (!requested || !canonical) return false;
  if (requested.includes(':')) return market === 'futures' && sameKronosSymbol(requested, canonical);
  const [pair, settlement, extra] = canonical.split(':');
  if (extra || requestedPairKey(requested) !== requestedPairKey(pair)) return false;
  if (!settlement) return market === 'spot';
  const quote = pair.split('/')[1];
  return market === 'futures' && Boolean(quote) && settlement === quote;
}

export function kronosUnavailableReason({ market, exchange, timeframe, allowed }: { market: string; exchange: string; timeframe: string; allowed: boolean }): string | null {
  if (!allowed) return 'Kronos em validação, disponível somente para administrador.';
  if (!['spot', 'futures'].includes(market)) return 'Este mercado ainda precisa de calendário de negociação e validação dos dados antes da projeção.';
  if (!['binance', 'bybit'].includes(exchange)) return 'Não foi possível confirmar a corretora usada nesta análise.';
  if (!['5m', '15m', '1h', '4h'].includes(timeframe)) return 'Este timeframe ainda não é suportado pelo runtime Kronos instalado.';
  return null;
}
