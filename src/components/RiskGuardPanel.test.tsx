import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RiskGuardPanel } from './RiskGuardPanel';

const request = vi.fn();
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: (...args: unknown[]) => request(...args), getApiBaseUrl: () => '/api' }));
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (value: string) => value }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('RiskGuardPanel', () => {
  it.each([[false, 'Sem pausa informada'], [undefined, 'Estado não confirmado']])('does not claim global safety for pause state %s', async (isPaused, expected) => {
    request.mockResolvedValue({ json: async () => ({ success: true, isPaused, dailyPnl: 0, pnlPercentage: 0, consecutiveLosses: 0, tradesToday: 0, limits: { dailyLossLimitPct: 3, maxConsecutiveLosses: 2, maxTradesPerDay: 4 } }) });
    render(<RiskGuardPanel />);
    expect(await screen.findByText(expected)).toBeTruthy();
    expect(screen.queryByText('SISTEMA SEGURO')).toBeNull();
  });
});
