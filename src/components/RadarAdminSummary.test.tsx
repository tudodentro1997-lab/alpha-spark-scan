import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RadarAdminSummary } from './RadarAdminSummary';

const request = vi.fn();
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: (...args: unknown[]) => request(...args), getApiBaseUrl: () => '/api' }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('RadarAdminSummary', () => {
  it('does not request administrative data when inactive', () => {
    render(<RadarAdminSummary active={false} />);
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText('Estado de risco indisponível')).toBeTruthy();
  });
  it('does not display a synthetic initial point as a history', async () => {
    request.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/logs') ? { mode: 'REAL', logs: [] } : url.includes('/risk') ? { success: true, isPaused: false } : { success: true, data: [{ date: 'Início', balance: 0 }] } }));
    render(<RadarAdminSummary active />);
    expect(await screen.findByText('Sem pausa informada')).toBeTruthy();
    expect(await screen.findByText('Histórico insuficiente ou indisponível.')).toBeTruthy();
    expect(screen.getByText(/não é saldo/i)).toBeTruthy();
  });
  it('identifies an incomplete history and unverified costs', async () => {
    request.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/logs') ? { mode: 'REAL', logs: [] } : url.includes('/risk') ? { success: true, isPaused: false } : { success: true, data: [], unreconciledCount: 1, missingClosedAtCount: 0 } }));
    render(<RadarAdminSummary active />);
    expect(await screen.findByText(/Histórico parcial: há resultados não verificados ou sem data/)).toBeTruthy();
    expect(screen.getByText(/Taxas e funding não verificados/)).toBeTruthy();
  });
});
