export type ScenarioQuality = 'STRONG' | 'MEDIUM' | 'WEAK' | 'INVALID' | string;
export type ScenarioDirection = 'LONG' | 'SHORT';

export interface ValidationMapScenario {
  direction?: ScenarioDirection;
  enabled?: boolean;
  scenarioQuality?: ScenarioQuality;
  title?: string;
  invalidationCondition?: string;
  confirmationRules?: string[];
  rejectedBecause?: string[];
  breakoutLevel?: number | null;
  breakdownLevel?: number | null;
  resistanceLevel?: number | null;
  supportLevel?: number | null;
  resistanceZone?: ZoneAnnotation | null;
  supportZone?: ZoneAnnotation | null;
  retestZone?: { min?: number | null; max?: number | null } | null;
  suggestedEntryZone?: { min?: number | null; max?: number | null } | null;
  stopLoss?: number | null;
  targets?: { tp1?: number | null; tp2?: number | null; tp3?: number | null } | null;
  riskReward?: { tp1?: number | null; tp2?: number | null; tp3?: number | null } | null;
}

export interface ValidationMapContextZone {
  role?: 'support' | 'resistance' | string;
  top?: number | null;
  bottom?: number | null;
  midpoint?: number | null;
  label?: string;
  opacity?: number;
}

export interface ValidationMapLike {
  currentPrice?: number | null;
  symbol?: string;
  currentDecision?: { message?: string; mainReason?: string; missingConfirmations?: string[] };
  marketContext?: {
    relevantZones?: ValidationMapContextZone[];
    trend1D?: string;
    trend4H?: string;
    trend1H?: string;
    volumeState?: string;
    volatilityState?: string;
    structureQuality?: string;
    notes?: string[];
  };
  longScenario?: ValidationMapScenario | null;
  shortScenario?: ValidationMapScenario | null;
}

export interface ZoneAnnotation {
  top: number;
  bottom: number;
  midpoint?: number | null;
  score?: number | null;
  label?: string;
  opacity?: number;
}

export interface RetestZoneAnnotation extends ZoneAnnotation {
  direction: ScenarioDirection;
  color: 'green' | 'red';
  style: 'conditional';
  label: string;
  opacity: number;
}

export interface ChartAnnotations {
  currentPriceLine: {
    price: number;
    style: 'solid';
    color: 'neutral';
    label: string;
  };
  supportLines: ZoneAnnotation[];
  resistanceLines: ZoneAnnotation[];
  retestZones: RetestZoneAnnotation[];
  conditionalProjections: Array<{
    direction: ScenarioDirection;
    fromPrice: number;
    toPrice: number;
    arrowStyle: 'dashed-low-opacity';
    opacity: number;
  }>;
  targetLines: Array<{
    direction: ScenarioDirection;
    level: 'TP1' | 'TP2' | 'TP3';
    price: number;
    riskReward: number | null;
    style: 'dashed';
    opacity: number;
  }>;
  stopLines: Array<{
    direction: ScenarioDirection;
    price: number;
    style: 'dashed';
    color: 'red';
    opacity: number;
  }>;
  labels: Array<{
    text: string;
    anchor: { price: number; position: 'above' | 'below' | 'at' };
    style: 'conditional-badge' | 'wait-badge';
  }>;
}

export const OPACITY_BY_QUALITY: Record<string, number> = Object.freeze({
  STRONG: 0.85,
  MEDIUM: 0.55,
  WEAK: 0.25,
  INVALID: 0,
});

export const CONDITIONAL_STYLE = Object.freeze({
  strokeDasharray: '6,4',
  zIndex: 24,
  confirmedTradeZIndexFloor: 30,
});

function numeric(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getAnnotationOpacity(scenarioQuality: ScenarioQuality | undefined): number {
  return OPACITY_BY_QUALITY[String(scenarioQuality || '').toUpperCase()] ?? 0;
}

export function shouldRenderScenario(scenario: ValidationMapScenario | null | undefined): boolean {
  if (!scenario?.enabled) return false;
  if (String(scenario.scenarioQuality || '').toUpperCase() === 'INVALID') return false;
  return true;
}

export function shouldRenderWithFullDetail(scenario: ValidationMapScenario | null | undefined): boolean {
  const quality = String(scenario?.scenarioQuality || '').toUpperCase();
  return quality === 'STRONG' || quality === 'MEDIUM';
}

function getRetestZone(scenario: ValidationMapScenario): { min: number; max: number } | null {
  const source = scenario.retestZone || scenario.suggestedEntryZone;
  const min = numeric(source?.min);
  const max = numeric(source?.max);
  if (min === null || max === null) return null;
  return { min: Math.min(min, max), max: Math.max(min, max) };
}

function getPrimaryTarget(scenario: ValidationMapScenario): number | null {
  return numeric(scenario.targets?.tp1);
}

function getScenarioAnchor(scenario: ValidationMapScenario, direction: ScenarioDirection): number | null {
  if (direction === 'LONG') {
    return numeric(scenario.breakoutLevel ?? scenario.resistanceLevel ?? scenario.retestZone?.max);
  }
  return numeric(scenario.breakdownLevel ?? scenario.supportLevel ?? scenario.retestZone?.min);
}

function normalizeContextZone(zone: ValidationMapContextZone, label: string): ZoneAnnotation | null {
  const top = numeric(zone.top);
  const bottom = numeric(zone.bottom);
  if (top === null || bottom === null) return null;
  return {
    top: Math.max(top, bottom),
    bottom: Math.min(top, bottom),
    midpoint: numeric(zone.midpoint),
    label,
    opacity: zone.opacity ?? 0.4,
  };
}

function appendScenarioAnnotations(
  annotations: ChartAnnotations,
  scenario: ValidationMapScenario,
  direction: ScenarioDirection
) {
  const retestZone = getRetestZone(scenario);
  if (!retestZone) return;

  const opacity = getAnnotationOpacity(scenario.scenarioQuality);
  const color = direction === 'LONG' ? 'green' : 'red';

  annotations.retestZones.push({
    direction,
    top: retestZone.max,
    bottom: retestZone.min,
    opacity,
    color,
    style: 'conditional',
    label: `${direction} condicional - aguardando confirmacao`,
  });

  const tp1 = getPrimaryTarget(scenario);
  if (tp1 !== null) {
    annotations.conditionalProjections.push({
      direction,
      fromPrice: direction === 'LONG' ? retestZone.max : retestZone.min,
      toPrice: tp1,
      arrowStyle: 'dashed-low-opacity',
      opacity: opacity * 0.6,
    });
  }

  if (shouldRenderWithFullDetail(scenario)) {
    (['tp1', 'tp2', 'tp3'] as const).forEach((tpKey, index) => {
      const price = numeric(scenario.targets?.[tpKey]);
      if (price === null) return;
      annotations.targetLines.push({
        direction,
        level: `TP${index + 1}` as 'TP1' | 'TP2' | 'TP3',
        price,
        riskReward: numeric(scenario.riskReward?.[tpKey]),
        style: 'dashed',
        opacity,
      });
    });

    const stopLoss = numeric(scenario.stopLoss);
    if (stopLoss !== null) {
      annotations.stopLines.push({
        direction,
        price: stopLoss,
        style: 'dashed',
        color: 'red',
        opacity,
      });
    }
  }

  const anchorPrice = getScenarioAnchor(scenario, direction);
  if (anchorPrice !== null) {
    annotations.labels.push({
      text: scenario.title || `${direction} condicional`,
      anchor: {
        price: anchorPrice,
        position: direction === 'LONG' ? 'above' : 'below',
      },
      style: 'conditional-badge',
    });
  }
}

export function buildChartAnnotations(validationMap: ValidationMapLike | null | undefined): ChartAnnotations | null {
  const currentPrice = numeric(validationMap?.currentPrice);
  if (!validationMap || currentPrice === null) return null;

  const annotations: ChartAnnotations = {
    currentPriceLine: {
      price: currentPrice,
      style: 'solid',
      color: 'neutral',
      label: 'Preco atual',
    },
    supportLines: [],
    resistanceLines: [],
    retestZones: [],
    conditionalProjections: [],
    targetLines: [],
    stopLines: [],
    labels: [
      {
        text: 'Sem entrada agora',
        anchor: { price: currentPrice, position: 'at' },
        style: 'wait-badge',
      },
    ],
  };

  const contextZones = validationMap.marketContext?.relevantZones || [];
  annotations.resistanceLines = contextZones
    .filter((zone) => zone.role === 'resistance')
    .map((zone) => normalizeContextZone(zone, 'Resistencia'))
    .filter((zone): zone is ZoneAnnotation => Boolean(zone));
  annotations.supportLines = contextZones
    .filter((zone) => zone.role === 'support')
    .map((zone) => normalizeContextZone(zone, 'Suporte'))
    .filter((zone): zone is ZoneAnnotation => Boolean(zone));

  if (shouldRenderScenario(validationMap.longScenario)) {
    appendScenarioAnnotations(annotations, validationMap.longScenario, 'LONG');
  }
  if (shouldRenderScenario(validationMap.shortScenario)) {
    appendScenarioAnnotations(annotations, validationMap.shortScenario, 'SHORT');
  }

  return annotations;
}

export interface ValidationMapLayerApi {
  clearValidationMapLayer: () => void;
  drawLine: (annotation: unknown, options?: unknown) => void;
  drawZone: (annotation: unknown, options?: unknown) => void;
  drawArrow: (annotation: unknown, options?: unknown) => void;
  drawLabel: (annotation: unknown, options?: unknown) => void;
}

export function renderValidationMapAnnotations(chartInstance: ValidationMapLayerApi, annotations: ChartAnnotations | null) {
  chartInstance.clearValidationMapLayer();
  if (!annotations) return;

  chartInstance.drawLine(annotations.currentPriceLine);
  annotations.resistanceLines.forEach((zone) => chartInstance.drawZone(zone, { style: 'context' }));
  annotations.supportLines.forEach((zone) => chartInstance.drawZone(zone, { style: 'context' }));
  annotations.retestZones.forEach((zone) => chartInstance.drawZone(zone, { style: CONDITIONAL_STYLE }));
  annotations.conditionalProjections.forEach((projection) => chartInstance.drawArrow(projection, { style: CONDITIONAL_STYLE }));
  annotations.targetLines.forEach((target) => chartInstance.drawLine(target, { style: CONDITIONAL_STYLE }));
  annotations.stopLines.forEach((stop) => chartInstance.drawLine(stop, { style: CONDITIONAL_STYLE }));
  annotations.labels.forEach((label) => chartInstance.drawLabel(label));
}
