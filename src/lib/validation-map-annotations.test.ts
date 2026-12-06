import { describe, expect, it, vi } from 'vitest';
import {
  CONDITIONAL_STYLE,
  buildChartAnnotations,
  renderValidationMapAnnotations,
  shouldRenderScenario,
} from './validation-map-annotations';

const baseScenario = {
  enabled: true,
  scenarioQuality: 'MEDIUM',
  retestZone: { min: 101, max: 102 },
  stopLoss: 98,
  targets: { tp1: 106, tp2: 110, tp3: 114 },
  riskReward: { tp1: 2, tp2: 3, tp3: 4 },
};

const baseValidationMap = {
  currentPrice: 100,
  marketContext: {
    relevantZones: [
      { role: 'support', top: 98.2, bottom: 97.8 },
      { role: 'resistance', top: 102.2, bottom: 101.8 },
    ],
  },
  longScenario: {
    ...baseScenario,
    direction: 'LONG' as const,
    title: 'LONG condicional',
    breakoutLevel: 102,
  },
  shortScenario: null,
};

describe('validation map annotations', () => {
  it('blocks INVALID scenario even when enabled is true', () => {
    expect(shouldRenderScenario({ ...baseScenario, enabled: true, scenarioQuality: 'INVALID' })).toBe(false);
    const annotations = buildChartAnnotations({
      ...baseValidationMap,
      longScenario: { ...baseValidationMap.longScenario, scenarioQuality: 'INVALID' },
    });

    expect(annotations?.retestZones).toHaveLength(0);
    expect(annotations?.targetLines).toHaveLength(0);
    expect(annotations?.stopLines).toHaveLength(0);
  });

  it('renders WEAK scenario with faint retest zone but without full stop/target detail', () => {
    const annotations = buildChartAnnotations({
      ...baseValidationMap,
      longScenario: { ...baseValidationMap.longScenario, scenarioQuality: 'WEAK' },
    });

    expect(annotations?.retestZones).toHaveLength(1);
    expect(annotations?.retestZones[0].opacity).toBe(0.25);
    expect(annotations?.targetLines).toHaveLength(0);
    expect(annotations?.stopLines).toHaveLength(0);
  });

  it('renders simultaneous LONG and SHORT MEDIUM scenarios with distinct colors', () => {
    const annotations = buildChartAnnotations({
      ...baseValidationMap,
      shortScenario: {
        ...baseScenario,
        direction: 'SHORT',
        title: 'SHORT condicional',
        breakdownLevel: 98,
        retestZone: { min: 98, max: 99 },
        stopLoss: 103,
        targets: { tp1: 94, tp2: 90, tp3: 86 },
      },
    });

    expect(annotations?.retestZones).toHaveLength(2);
    expect(annotations?.retestZones.map((zone) => zone.direction)).toEqual(['LONG', 'SHORT']);
    expect(annotations?.retestZones.map((zone) => zone.color)).toEqual(['green', 'red']);
  });

  it('returns null and clears layer without drawing when validationMap is null', () => {
    const chart = mockChartLayer();
    const annotations = buildChartAnnotations(null);

    renderValidationMapAnnotations(chart, annotations);

    expect(annotations).toBeNull();
    expect(chart.clearValidationMapLayer).toHaveBeenCalledTimes(1);
    expect(chart.drawLine).not.toHaveBeenCalled();
    expect(chart.drawZone).not.toHaveBeenCalled();
  });

  it('clears previous validation map layer before drawing a new one', () => {
    const chart = mockChartLayer();
    const annotations = buildChartAnnotations(baseValidationMap);

    renderValidationMapAnnotations(chart, annotations);

    expect(chart.calls[0]).toBe('clear');
    expect(chart.clearValidationMapLayer).toHaveBeenCalledTimes(1);
    expect(chart.drawLine).toHaveBeenCalled();
  });

  it('keeps conditional style dashed and below confirmed trade overlay z-index', () => {
    expect(CONDITIONAL_STYLE.strokeDasharray).toBe('6,4');
    expect(CONDITIONAL_STYLE.zIndex).toBeLessThan(CONDITIONAL_STYLE.confirmedTradeZIndexFloor);
  });
});

function mockChartLayer() {
  const calls: string[] = [];
  return {
    calls,
    clearValidationMapLayer: vi.fn(() => calls.push('clear')),
    drawLine: vi.fn(() => calls.push('line')),
    drawZone: vi.fn(() => calls.push('zone')),
    drawArrow: vi.fn(() => calls.push('arrow')),
    drawLabel: vi.fn(() => calls.push('label')),
  };
}
