import type { ChartInterval, OHLCBar } from '@/hooks/useTradingChart';
import type { ScenarioDirection, ValidationMapLike } from '@/lib/validation-map-annotations';
import { formatAssetPrice as levelLabel } from '@/lib/price-format';

export type SimulationMode = ScenarioDirection | 'FAKEOUT';
export interface SimulationZone {
  id?: string;
  top: number;
  bottom: number;
  midpoint?: number;
  timeframe?: string;
  timeframes?: string[];
  source?: string;
  sources?: string[];
  status?: string;
  type?: string;
}

export interface SimulationZoneMap {
  primarySupport?: SimulationZone | null;
  primaryResistance?: SimulationZone | null;
  supports?: SimulationZone[];
  resistances?: SimulationZone[];
}

export interface SimulationContext {
  analysisInterval: string;
  analysisRevision?: number;
  exchange?: string;
  analysisStatus?: string | null;
  analysisMessage?: string;
  zoneMap?: SimulationZoneMap;
  priceTickSize?: number;
  direction?: ScenarioDirection;
  supports?: readonly number[];
  resistances?: readonly number[];
  validationMap?: ValidationMapLike | null;
  plan?: { entry?: number; stop?: number; targets: readonly (number | undefined)[]; rr?: string | number };
  trend?: string;
  movement?: string;
  confirmation?: string;
  invalidation?: string;
  blockers?: readonly string[];
}

export interface HypotheticalCandle {
  step: number;
  open: number;
  high: number;
  low: number;
  close: number;
  event?: string;
}

export interface SimulationCheck {
  label: string;
  status: 'ilustrado' | 'pendente' | 'invalidado' | 'indisponível';
}

const SECONDS: Record<ChartInterval, number> = {
  '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800,
};
export const simulationStepSeconds = (interval: ChartInterval) => SECONDS[interval];
export const isSimulationInterval = (interval: string): interval is ChartInterval => Object.prototype.hasOwnProperty.call(SECONDS, interval);
const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value / values.length, 0);
const validRange = (range?: { min?: number | null; max?: number | null } | null) =>
  positive(range?.min) && positive(range?.max) && range.min <= range.max ? { min: range.min, max: range.max } : null;
const zoneRange = (zone?: SimulationZone | null) => validRange({ min: zone?.bottom, max: zone?.top });
const isUsableZone = (zone?: SimulationZone | null): zone is SimulationZone =>
  Boolean(zone && zoneRange(zone) && !['invalidated', 'invalid', 'stale', 'mitigated'].includes(String(zone.status).toLowerCase()));

export function closedSimulationHistory(candles: readonly OHLCBar[], interval: ChartInterval, nowSeconds: number) {
  const duration = SECONDS[interval];
  if (!positive(duration) || !Number.isFinite(nowSeconds)) return [];
  const unique = new Map<number, OHLCBar>();
  for (const candle of candles) {
    if (!Number.isSafeInteger(candle.time) || candle.time < 0 || candle.time + duration > nowSeconds) continue;
    const { open, high, low, close } = candle;
    if (![open, high, low, close].every(positive) || high < Math.max(open, close) || low > Math.min(open, close)) continue;
    unique.set(candle.time, candle);
  }
  return Array.from(unique.values()).sort((a, b) => a.time - b.time).slice(-48);
}

export function buildChartSimulation(history: readonly OHLCBar[], mode: SimulationMode, context: SimulationContext) {
  if (history.length < 20) return null;
  const recent = history.slice(-24);
  const last = recent[recent.length - 1];
  const anchor = last.close;
  const shape = recent.map((bar, i) => ({
    body: Math.abs(bar.close - bar.open),
    upper: bar.high - Math.max(bar.open, bar.close),
    lower: Math.min(bar.open, bar.close) - bar.low,
    range: bar.high - bar.low,
    velocity: i ? bar.close - recent[i - 1].close : 0,
    trueRange: i ? Math.max(bar.high - bar.low, Math.abs(bar.high - recent[i - 1].close), Math.abs(bar.low - recent[i - 1].close)) : bar.high - bar.low,
  }));
  const atr = mean(shape.slice(-14).map(bar => bar.trueRange));
  if (!positive(atr)) return null;
  const range = mean(shape.map(bar => bar.range));
  const body = mean(shape.map(bar => bar.body));
  const upper = mean(shape.map(bar => bar.upper));
  const lower = mean(shape.map(bar => bar.lower));
  const velocity = mean(shape.slice(-8).map(bar => Math.abs(bar.velocity)));
  const slope = mean(shape.slice(-8).map(bar => bar.velocity));
  const volatility = Math.sqrt(mean(shape.slice(-14).map(bar => ((bar.velocity - slope) / atr) ** 2)));
  const rhythm = clamp((range * .38 + body * .24 + velocity * .18 + atr * .20) / atr, .28, 1.15) * atr;
  // Keep geometry proportional on unusually volatile or very low-priced assets.
  const unit = Math.min(rhythm, anchor * .035);
  if (!positive(unit) || !Number.isFinite(anchor + unit * 20) || anchor + unit === anchor) return null;
  const map = context.validationMap;
  const primary = (role: 'Support' | 'Resistance') => {
    const zone = context.zoneMap?.[`primary${role}`];
    const alternatives = role === 'Support' ? context.zoneMap?.supports : context.zoneMap?.resistances;
    return isUsableZone(zone) ? zone : Array.isArray(alternatives) ? alternatives.find(isUsableZone) : undefined;
  };
  const supportZone = primary('Support');
  const resistanceZone = primary('Resistance');
  const nearest = (levels: readonly unknown[], sign: number) => levels.filter(positive)
    .filter(level => (level - anchor) * sign >= 0)
    .sort((a, b) => sign * (a - b))[0];
  const resistance = resistanceZone?.top ?? (context.zoneMap ? undefined : nearest(context.resistances ?? [], 1));
  const support = supportZone?.bottom ?? (context.zoneMap ? undefined : nearest(context.supports ?? [], -1));
  const direction = mode === 'FAKEOUT' ? context.direction ?? (slope < 0 ? 'SHORT' : 'LONG') : mode;
  const sign = direction === 'LONG' ? 1 : -1;
  const candidate = direction === 'LONG' ? map?.longScenario : map?.shortScenario;
  const rejected = context.analysisStatus === 'NO_TRADE' || candidate?.enabled === false || candidate?.scenarioQuality === 'INVALID'
    || Boolean(candidate?.direction && candidate.direction !== direction);
  const scenario = !rejected && candidate?.enabled === true ? candidate : undefined;
  const mapLevel = direction === 'LONG' ? scenario?.breakoutLevel : scenario?.breakdownLevel;
  const technicalLevel = positive(mapLevel) ? mapLevel : direction === 'LONG' ? resistance : support;
  const recentLevel = direction === 'LONG' ? Math.max(...recent.slice(-14).map(bar => bar.high)) : Math.min(...recent.slice(-14).map(bar => bar.low));
  const level = technicalLevel ?? recentLevel;
  const distance = (level - anchor) * sign;
  const reachable = Math.abs(distance) <= unit * 7;
  // Keep the map's conditional geometry together. An active plan is a separate source.
  const conditional = positive(mapLevel) && scenario;
  const plan = !rejected && !conditional && context.direction === direction ? context.plan : undefined;
  const entryZone = validRange(scenario?.suggestedEntryZone);
  const entry = plan?.entry ?? (direction === 'LONG' ? entryZone?.max : entryZone?.min);
  const stop = plan ? plan.stop : scenario?.stopLoss;
  const targets = plan ? plan.targets : [scenario?.targets?.tp1, scenario?.targets?.tp2, scenario?.targets?.tp3];
  const officialRetest = validRange(scenario?.retestZone);
  const referenceRange = direction === 'LONG' ? zoneRange(resistanceZone) : zoneRange(supportZone);
  const retestRange = scenario ? officialRetest : referenceRange ?? { min: level, max: level };
  const bands = [
    { label: 'Zona de suporte', range: zoneRange(supportZone), tone: 'positive', zone: supportZone },
    { label: 'Zona de resistência', range: zoneRange(resistanceZone), tone: 'negative', zone: resistanceZone },
    { label: 'Faixa de reteste', range: officialRetest, tone: 'gold', zone: undefined },
    { label: 'Faixa de entrada', range: entryZone, tone: 'info', zone: undefined },
  ].flatMap(({ range, ...band }) => range ? [{ ...band, ...range }] : []);
  const byPrice = new Map<number, { label: string; price: number; tone: string }>();
  for (const line of [
    { label: 'Suporte (referência pontual)', price: supportZone ? undefined : support, tone: 'positive' },
    { label: 'Resistência (referência pontual)', price: resistanceZone ? undefined : resistance, tone: 'negative' },
    { label: positive(mapLevel) ? 'Gatilho do mapa' : technicalLevel === undefined ? 'Extremo recente' : 'Nível de teste ilustrativo', price: level, tone: 'gold' },
    { label: 'Entrada de referência', price: entry, tone: 'info' },
    { label: 'Stop informado', price: stop, tone: 'negative' },
    ...targets.map((price, index) => ({ label: 'TP' + (index + 1), price, tone: 'positive' })),
  ]) {
    if (!positive(line.price)) continue;
    const existing = byPrice.get(line.price);
    if (existing) existing.label += ' / ' + line.label;
    else byPrice.set(line.price, { ...line, price: line.price });
  }
  const levels = [...byPrice.values()];

  const candles: HypotheticalCandle[] = [];
  const near = Math.abs(distance) <= unit * .6;
  const alreadyBeyond = distance < 0;
  const drift = clamp(slope / atr, -.65, .65);
  const beyond = (price: number) => (price - level) * sign > 0;
  const nearLevel = (offset: number) => level + sign * unit * offset;
  const add = (desired: number, event?: string, touch?: number) => {
    const step = candles.length + 1;
    const open = candles[step - 2]?.close ?? anchor;
    const sample = shape[(step * 7 + (last.time % shape.length) + (sign > 0 ? 0 : 5)) % shape.length];
    const movement = clamp(desired - open, -unit * 2.1, unit * 2.1);
    const close = Math.max(anchor * .1, open + movement);
    const upperRatio = (.55 * sample.upper + .45 * upper) / atr;
    const lowerRatio = (.55 * sample.lower + .45 * lower) / atr;
    const high = Math.max(open, close) + unit * clamp(upperRatio, .05, .95);
    const low = Math.min(open, close) - unit * clamp(lowerRatio, .05, .95);
    const touched = positive(touch) && Math.abs(touch - close) <= unit * 1.25 ? touch : close;
    const candle = { step, open, high: Math.max(high, touched), low: Math.max(anchor * .08, Math.min(low, touched)), close, event };
    candles.push(candle);
    return candle;
  };

  if (!reachable) {
    const towards = Math.sign(level - anchor);
    [ .3, .85, .54, 1.24, 1.65, 1.35, 2.15, 2.55, 2.27, 3.05, 3.5, 3.2 ].forEach(offset => add(anchor + towards * unit * offset));
  } else {
    const start = sign * (anchor - level) / unit;
    const approach = alreadyBeyond && mode !== 'FAKEOUT' ? .25 : -.45;
    for (let i = 1; i <= 4; i++) {
      let offset = start + (approach - start) * (i / 4) + ([.07, -.16, .19, 0][i - 1]) * (1 + Math.min(volatility, 1)) + (i === 1 ? sign * drift * .35 : 0);
      if (!alreadyBeyond) offset = Math.min(offset, -.08);
      add(nearLevel(offset));
    }

    if (mode === 'FAKEOUT') {
      const attempt = add(nearLevel(near ? .49 : .64), 'Tentativa de rompimento');
      add(nearLevel(.21));
      const failure = add(nearLevel(-.52), 'Retorno para dentro');
      [ -.92, -.61, -1.38, -1.12, -1.8 ].forEach(offset => add(nearLevel(offset)));
      if (!beyond(attempt.close)) attempt.event = undefined;
      if ((failure.close - level) * sign >= 0) failure.event = undefined;
    } else {
      const edge = direction === 'LONG' ? retestRange?.max : retestRange?.min;
      const edgeOffset = edge === undefined ? 0 : (edge - level) * sign / unit;
      const beyondBand = edgeOffset > 0 && edgeOffset <= 1.2 ? edgeOffset + .16 : 0;
      const breakout = add(nearLevel(Math.max(alreadyBeyond ? .72 : 1.04, beyondBand)), alreadyBeyond ? 'Aceitação' : 'Fechamento além do nível');
      const beforeRetest = add(nearLevel(Math.max(.62, beyondBand)));
      const retestPrice = retestRange ? clamp(level, retestRange.min, retestRange.max) : undefined;
      const retest = add(nearLevel(.22), undefined, retestPrice);
      const touchesRange = retestRange && retest.low <= retestRange.max && retest.high >= retestRange.min;
      const directionalWick = direction === 'LONG'
        ? retestRange && retest.low <= retestRange.max && retest.low < Math.min(retest.open, retest.close)
        : retestRange && retest.high >= retestRange.min && retest.high > Math.max(retest.open, retest.close);
      const priorBreak = !alreadyBeyond || recent.some((bar, i) =>
        i > 0 && beyond(bar.close) && !beyond(recent[i - 1].close));
      const approachedFromBreak = edge !== undefined && (beforeRetest.close - edge) * sign >= 0;
      const retested = priorBreak && beyond(breakout.close) && beyond(retest.close) && touchesRange && directionalWick && approachedFromBreak;
      if (retested) retest.event = 'Reteste';
      add(nearLevel(.92), retested ? 'Reação ao reteste' : undefined);
      add(nearLevel(.6));
      add(nearLevel(1.6));
      add(nearLevel(1.28));
      add(nearLevel(2.05 + clamp(sign * drift, -.2, .4)), retested ? 'Continuação ilustrada' : undefined);
      if (!beyond(breakout.close)) breakout.event = undefined;
    }
  }

  const pastLevel = candles.some(bar => bar.event === 'Tentativa de rompimento' || bar.event === 'Aceitação' || bar.event === 'Fechamento além do nível');
  const retestIndex = candles.findIndex(bar => bar.event === 'Reteste');
  const defended = retestIndex >= 0 && candles.slice(retestIndex).every(bar => beyond(bar.close));
  const failed = candles.some(bar => bar.event === 'Retorno para dentro') && pastLevel;
  const continued = defended && beyond(candles[candles.length - 1].close) && Math.abs(candles[candles.length - 1].close - level) > unit;
  const checks: SimulationCheck[] = mode === 'FAKEOUT' ? [
    { label: 'Tentar romper o nível em ' + levelLabel(level), status: pastLevel ? 'ilustrado' : 'pendente' },
    { label: 'Fechar de volta no lado anterior', status: failed ? 'ilustrado' : 'pendente' },
    { label: 'Sustentar o rompimento', status: failed ? 'invalidado' : 'pendente' },
  ] : [
    { label: (alreadyBeyond ? 'Sustentar o fechamento além de ' : 'Fechar ' + (sign > 0 ? 'acima de ' : 'abaixo de ')) + levelLabel(level), status: reachable && pastLevel ? 'ilustrado' : 'pendente' },
    { label: 'Tocar e rejeitar a faixa no reteste', status: !retestRange ? 'indisponível' : defended ? 'ilustrado' : 'pendente' },
    { label: 'Continuidade do movimento ilustrado', status: continued ? 'ilustrado' : 'pendente' },
  ];
  if (positive(stop)) {
    const invalidated = candles.some(bar => sign > 0 ? bar.low <= stop : bar.high >= stop);
    checks.push({ label: 'Preservar o stop informado em ' + levelLabel(stop), status: invalidated ? 'invalidado' : 'ilustrado' });
  }
  const rules = Array.isArray(scenario?.confirmationRules) ? scenario.confirmationRules : [];
  const pending = context.direction === direction && context.confirmation ? [context.confirmation] : [];
  const officialChecks: SimulationCheck[] = [...new Set([...rules, ...pending])].filter(rule => typeof rule === 'string' && rule.trim())
    .map(label => ({ label, status: rejected ? 'indisponível' : 'pendente' }));
  const reasons = Array.isArray(candidate?.rejectedBecause) ? candidate.rejectedBecause.filter(reason => typeof reason === 'string') : [];
  return {
    candles, checks, officialChecks, levels, bands, direction, reachable, derivedLevel: technicalLevel === undefined,
    conditional: Boolean(conditional), rejected, reasons,
    invalidation: scenario?.invalidationCondition || (context.direction === direction && !rejected ? context.invalidation : undefined),
    rr: plan ? plan.rr : scenario?.riskReward?.tp1,
  };
}
