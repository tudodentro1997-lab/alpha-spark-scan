import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RadarSchedule } from './RadarSchedule';

const request = vi.fn();
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: (...args: unknown[]) => request(...args), getApiBaseUrl: () => '/api' }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('RadarSchedule', () => {
  it('does not poll while inactive', () => {
    render(<RadarSchedule active={false} />);
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText('Não confirmada')).toBeTruthy();
  });
  it('shows a scheduled countdown only for an initialized running scheduler', async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ success: true, initialized: true, timers: { scan: true }, status: 'IDLE', nextRunTime: Date.now() + 90000, interval: 15 }) });
    render(<RadarSchedule active />);
    expect(await screen.findByText(/^1:3[01]$/)).toBeTruthy();
    expect(screen.getByText('Intervalo: 15 min')).toBeTruthy();
  });
  it('does not show a countdown for an unconfirmed scheduler', async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ success: true, initialized: false, timers: { scan: false }, nextRunTime: Date.now() + 90000 }) });
    render(<RadarSchedule active />);
    expect(await screen.findByText('Não confirmada')).toBeTruthy();
  });
});
