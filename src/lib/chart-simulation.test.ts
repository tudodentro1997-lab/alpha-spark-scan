import { describe, expect, it } from 'vitest';
import { buildChartSimulation, closedSimulationHistory } from './chart-simulation';

const history = Array.from({ length: 55 }, (_, index) => {
  const open = 100 + Math.sin(index) * .4;
  const close = 100 + Math.sin(index + 1) * .4;
  return { time: index * 900, open, close, high: Math.max(open, close) + .55, low: Math.min(open, close) - .3, volume: 120 };
});
const context = { analysisInterval: '15m', supports: [99], resistances: [101] };

describe('gráfico hipotético do ativo', () => {
  it('rejeita a confirmação de reteste sem tocar a faixa oficial', () => {
    const bars = history.map(bar => ({ ...bar, open: 100, close: 100, high: 101, low: 99 }));
    const result = buildChartSimulation(bars, 'LONG', {
      ...context,
      validationMap: { longScenario: { enabled: true, breakoutLevel: 101, retestZone: { min: 104, max: 105 } } },
    })!;
    expect(result.candles.some(bar => bar.event === 'Reteste')).toBe(false);
    expect(result.checks[1].status).toBe('pendente');
  });

  it.each(['LONG', 'SHORT'] as const)('mantém a borda oficial usada no RR %s', direction => {
    const scenario = { enabled: true, breakoutLevel: 101, breakdownLevel: 99, suggestedEntryZone: { min: 99.8, max: 100.2 }, riskReward: { tp1: 1 } };
    const result = buildChartSimulation(history, direction, {
      ...context, validationMap: direction === 'LONG' ? { longScenario: scenario } : { shortScenario: scenario },
    })!;
    expect(result.levels.find(level => level.label.includes('Entrada de referência'))?.price).toBe(direction === 'LONG' ? 100.2 : 99.8);
    expect(result.rr).toBe(1);
  });
  it('exclui o candle aberto e o futuro, deduplica e mantém a ordem cronológica', () => {
    const closed = closedSimulationHistory([history[10], ...[...history].reverse(), history[10]], '15m', 54 * 900);
    expect(closed).toHaveLength(48);
    expect(closed.at(-1)?.time).toBe(53 * 900);
    expect(new Set(closed.map(bar => bar.time)).size).toBe(48);
    expect(closed).toEqual([...closed].sort((a, b) => a.time - b.time));
  });

  it('ignora preços NaN e candles com geometria inválida', () => {
    const malformed = [{ ...history[0], time: 1, high: 90 }, { ...history[1], time: 2, low: NaN }];
    const closed = closedSimulationHistory(malformed, '15m', 90000);
    expect(closed).toEqual([]);
  });

  it('recusa um período legado inválido ou referência de tempo ausente', () => {
    expect(closedSimulationHistory(history, '5min' as '5m', 90000)).toEqual([]);
    expect(closedSimulationHistory(history, '15m', NaN)).toEqual([]);
  });

  it('recusa histórico curto e preço sem variação', () => {
    expect(buildChartSimulation(history.slice(0, 19), 'LONG', context)).toBeNull();
    expect(buildChartSimulation(history.map(bar => ({ ...bar, open: 100, close: 100, high: 100, low: 100 })), 'LONG', context)).toBeNull();
  });

  it.each(['LONG', 'SHORT'] as const)('desenha fechamento, reteste e continuidade em %s', mode => {
    const result = buildChartSimulation(history, mode, context)!;
    const level = mode === 'LONG' ? 101 : 99;
    const sign = mode === 'LONG' ? 1 : -1;
    const breakIndex = result.candles.findIndex(bar => bar.event === 'Fechamento além do nível');
    const retestIndex = result.candles.findIndex(bar => bar.event === 'Reteste');
    expect(breakIndex).toBeGreaterThanOrEqual(0);
    expect(retestIndex).toBeGreaterThan(breakIndex);
    const retest = result.candles[retestIndex];
    expect(retest.low).toBeLessThanOrEqual(level);
    expect(retest.high).toBeGreaterThanOrEqual(level);
    expect((retest.close - level) * sign).toBeGreaterThan(0);
    expect(result.checks.slice(0, 3).map(check => check.status)).toEqual(['ilustrado', 'ilustrado', 'ilustrado']);
  });

  it.each(['LONG', 'SHORT'] as const)('simula falso rompimento na direção %s da análise', direction => {
    const result = buildChartSimulation(history, 'FAKEOUT', { ...context, direction })!;
    expect(result.direction).toBe(direction);
    expect(result.checks.slice(0, 3).map(check => check.status)).toEqual(['ilustrado', 'ilustrado', 'invalidado']);
  });

  it('mantém abertura contínua, pavios assimétricos e o histórico intacto', () => {
    const frozen = Object.freeze(history.map(bar => Object.freeze({ ...bar })));
    const result = buildChartSimulation(frozen, 'LONG', context)!;
    expect(result.candles[0].open).toBe(frozen.at(-1)?.close);
    for (const [i, bar] of result.candles.entries()) {
      if (i > 0) expect(bar.open).toBe(result.candles[i - 1].close);
      expect(bar.low).toBeLessThan(Math.min(bar.open, bar.close));
      expect(bar.high).toBeGreaterThan(Math.max(bar.open, bar.close));
      expect(bar).not.toHaveProperty('volume');
    }
    const directions = new Set(result.candles.map(bar => Math.sign(bar.close - bar.open)));
    expect(directions).toEqual(new Set([-1, 1]));
    expect(buildChartSimulation(frozen, 'LONG', context)).toEqual(result);
  });

  it('preserva a escala de ativos com preço subcentavo', () => {
    const micro = history.map(bar => ({ ...bar, open: bar.open * 1e-8, close: bar.close * 1e-8, high: bar.high * 1e-8, low: bar.low * 1e-8 }));
    const result = buildChartSimulation(micro, 'LONG', { ...context, resistances: [101e-8], supports: [99e-8] })!;
    expect(result.candles.every(bar => bar.low > 0 && bar.high < 2e-6)).toBe(true);
    expect(result.checks[0].status).toBe('ilustrado');
  });

  it('deixa confirmação pendente quando o nível oficial está longe', () => {
    const result = buildChartSimulation(history, 'LONG', {
      ...context, validationMap: { longScenario: { enabled: true, breakoutLevel: 150 } },
    })!;
    expect(result.reachable).toBe(false);
    expect(result.candles.some(bar => bar.event || bar.high >= 150)).toBe(false);
    expect(result.checks[0].status).toBe('pendente');
  });

  it('identifica níveis didáticos e preserva a numeração esparsa dos alvos', () => {
    const input = { analysisInterval: '15m', direction: 'LONG' as const, plan: { entry: 100, stop: 98, targets: [102, undefined, 106] } };
    const long = buildChartSimulation(history, 'LONG', input)!;
    const short = buildChartSimulation(history, 'SHORT', input)!;
    expect(long.derivedLevel).toBe(true);
    expect(long.levels.filter(level => level.label.startsWith('TP')).map(level => level.label)).toEqual(['TP1', 'TP3']);
    expect(short.levels.some(level => level.label.startsWith('TP'))).toBe(false);
  });

  it('separa regras oficiais e impede uso do plano invalidado', () => {
    const invalid = buildChartSimulation(history, 'LONG', {
      ...context, direction: 'LONG', analysisStatus: 'NO_TRADE',
      plan: { entry: 101, targets: [200] },
      validationMap: { longScenario: { enabled: true, breakoutLevel: 101, stopLoss: 100 } },
    })!;
    expect(invalid.rejected).toBe(true);
    expect(invalid.levels.some(level => level.label.includes('TP1') || level.label.includes('Stop'))).toBe(false);
    const result = buildChartSimulation(history, 'LONG', {
      ...context, direction: 'LONG', confirmation: 'Aguardar confirmação de estrutura.',
      validationMap: { longScenario: { enabled: true, breakoutLevel: 101, stopLoss: 100, confirmationRules: ['Volume acima da média no rompimento e reteste'] } },
    })!;
    expect(result.officialChecks.map(check => check.status)).toEqual(['pendente', 'pendente']);
    expect(result.checks.find(check => check.label.includes('stop'))?.status).toBe('invalidado');
  });

  it('preserva limites e identidade da zona composta sem erigir seu centro em gatilho', () => {
    const zone = { id: 'sr-1', top: 102, bottom: 98, midpoint: 99, timeframes: ['15m', '4h'], source: 'confluence' };
    const result = buildChartSimulation(history, 'LONG', { ...context, zoneMap: { primaryResistance: zone } })!;
    expect(result.bands[0]).toMatchObject({ min: 98, max: 102, zone });
    expect(result.levels[0]).toMatchObject({ label: 'Nível de teste ilustrativo', price: 102 });
  });

  it('substitui zona expirada apenas por outra zona oficial válida', () => {
    const stale = { top: 101, bottom: 100, status: 'stale' };
    const valid = { top: 105, bottom: 103, id: 'next' };
    const result = buildChartSimulation(history, 'LONG', { ...context, zoneMap: { primaryResistance: stale, resistances: [stale, valid] } })!;
    expect(result.bands[0].zone?.id).toBe('next');
  });

  it('agrupa linhas coincidentes com o mesmo preço bruto', () => {
    const result = buildChartSimulation(history, 'LONG', context)!;
    const lines = result.levels.filter(line => line.price === 101);
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toContain('Nível de teste ilustrativo');
  });
});
