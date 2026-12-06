export function getPricePrecision(value: number): number {
  const absolute = Math.abs(Number(value));
  if (!Number.isFinite(absolute) || absolute === 0) return 2;
  if (absolute >= 1000) return 2;
  if (absolute >= 1) return 4;

  const leadingDecimalZeros = Math.max(0, Math.floor(-Math.log10(absolute)));
  return Math.min(12, Math.max(6, leadingDecimalZeros + 4));
}

export function formatAssetPrice(
  value: number | null | undefined,
  options: { currency?: boolean; empty?: string } = {},
): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return options.empty ?? '--';

  const precision = getPricePrecision(numeric);
  const formatted = Math.abs(numeric) >= 1000
    ? numeric.toLocaleString('en-US', {
        minimumFractionDigits: precision,
        maximumFractionDigits: precision,
      })
    : numeric.toFixed(precision);

  return options.currency ? `$${formatted}` : formatted;
}

export function getChartPriceFormat(value: number | null | undefined) {
  const precision = getPricePrecision(Number(value));
  return {
    type: 'price' as const,
    precision,
    minMove: 10 ** -precision,
  };
}

export function getSimulationPriceFormat(value: number, tick?: number) {
  if (typeof tick !== 'number' || !Number.isFinite(tick) || tick <= 0) return getChartPriceFormat(value);
  for (let precision = 0; precision <= 12; precision++) {
    const scaled = tick * 10 ** precision;
    if (scaled >= 1 && Math.abs(scaled - Math.round(scaled)) < 1e-8) {
      return { type: 'price' as const, precision, minMove: tick };
    }
  }
  return getChartPriceFormat(value);
}
