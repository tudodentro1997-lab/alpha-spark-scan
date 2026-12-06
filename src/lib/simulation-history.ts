import type { ChartInterval, OHLCBar } from '@/hooks/useTradingChart';
import { closedSimulationHistory, isSimulationInterval, simulationStepSeconds, type SimulationContext } from './chart-simulation';
import { matchingIndicatorSnapshot, type OfficialIndicatorSnapshot } from './official-indicator-snapshot';
import { matchesKronosRequest } from './kronos-identity';

export function resolveSimulationHistory({
  symbol, market, context, attached, chartInterval, chartHistory, now,
}: {
  symbol: string;
  market: string;
  context: SimulationContext;
  attached?: OfficialIndicatorSnapshot | null;
  chartInterval: ChartInterval;
  chartHistory: readonly OHLCBar[];
  now: number;
}) {
  const crypto = market === 'spot' || market === 'futures';
  const complete = (bars: OHLCBar[], interval: ChartInterval, checkFreshness: boolean) => {
    const seconds = simulationStepSeconds(interval);
    const last = bars.at(-1);
    if (!last || bars.length < 20) return false;
    // Traditional market closures require the session calendar to validate gaps.
    if (!checkFreshness) return true;
    const age = now / 1000 - (last.time + seconds);
    return age >= 0 && age <= seconds + 60 && bars.every((bar, i) => !i || bar.time - bars[i - 1].time === seconds);
  };

  const interval = context.analysisInterval.toLowerCase();
  if (crypto && isSimulationInterval(interval) && attached?.visualOnly !== true && Array.isArray(attached?.candles)
      && attached.candles.every(candle => candle && typeof candle === 'object')
      && attached.series && typeof attached.series === 'object' && !Array.isArray(attached.series)
      && typeof attached.symbol === 'string') {
    const snapshot = matchingIndicatorSnapshot(attached, symbol, market, interval);
    const exchangeMatches = Boolean(snapshot?.exchange) && (!context.exchange || context.exchange === snapshot?.exchange);
    const settlementMatches = market !== 'futures' || matchesKronosRequest(symbol, attached.symbol, market);
    if (snapshot && exchangeMatches && settlementMatches && Number.isFinite(snapshot.asOf) && snapshot.asOf <= now) {
      const bars = snapshot.candles.slice(-48).map(c => ({ ...c, time: c.time / 1000, volume: c.volume ?? NaN }));
      const history = closedSimulationHistory(bars, interval, snapshot.asOf / 1000);
      const lastClose = ((history.at(-1)?.time ?? NaN) + simulationStepSeconds(interval)) * 1000;
      if (history.length === bars.length && lastClose === snapshot.lastClosedAt && complete(history, interval, true)) {
        return { history, interval, context: { ...context, priceTickSize: snapshot.priceTickSize ?? context.priceTickSize },
          official: true as const, asOf: snapshot.asOf, lastClose, exchange: snapshot.exchange };
      }
    }
  }

  const history = closedSimulationHistory(chartHistory, chartInterval, now / 1000);
  const genericContext: SimulationContext = { analysisInterval: chartInterval };
  return {
    history: complete(history, chartInterval, crypto) ? history : [],
    interval: chartInterval,
    context: genericContext,
    official: false as const,
    lastClose: history.length ? (history.at(-1)!.time + simulationStepSeconds(chartInterval)) * 1000 : null,
  };
}
