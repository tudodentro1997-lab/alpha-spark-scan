import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutoSignalFeed } from './AutoSignalFeed';

const { fetchAutoSignalFeed } = vi.hoisted(() => ({ fetchAutoSignalFeed: vi.fn() }));
vi.mock('@/lib/exchange-hub-api', () => ({ fetchAutoSignalFeed, fetchNexusRadarDetection: vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({
  user: { email: 'viewer@example.test', plano: 'pro', autoSignalsEnabled: true },
  refreshProfile: vi.fn(),
}) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/auth-api', () => ({ authApi: { toggleAutoSignals: vi.fn(), unlockSignal: vi.fn() } }));

afterEach(() => { cleanup(); fetchAutoSignalFeed.mockReset(); });

describe('Phase 1 observation candidates', () => {
  it.each(['LONG', 'SHORT'])('shows the %s hypothesis as waiting, not an entry', async (direction) => {
    const now = Date.now();
    fetchAutoSignalFeed.mockResolvedValue({
      market: 'spot', mode: 'safe', status: 'ACTIVE', generatedAt: new Date(now).toISOString(),
      signals: [], history: [], watchlist: [{
        id: `candidate-${direction}`, symbol: 'BTC/USDT', market: 'spot', direction,
        directionLabel: direction === 'LONG' ? 'HIPOTESE DE ALTA' : 'HIPOTESE DE BAIXA',
        directionAuthority: 'OBSERVATIONAL_ONLY', officialDirection: 'NO_TRADE', stage: 'WATCHING',
        readyToTrade: false, technicalEligibility: 'NOT_CONFIRMED', executionPermission: 'NOT_EVALUATED',
        executionBlocked: true, executionBlockers: ['RADAR_OBSERVATION_ONLY'],
        score: 82, setup: 'Observacao', timeframe: '15m', entry: 65000,
        entryLow: 65000, entryHigh: 65000, stopLoss: direction === 'LONG' ? 64000 : 66000,
        takeProfit1: direction === 'LONG' ? 67000 : 63000, riskReward: 2,
        detectedAt: new Date(now).toISOString(), lastSeenAt: new Date(now).toISOString(),
      }],
    });
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    fireEvent.click(await screen.findByRole('tab', { name: /Em Observação/ }));
    expect(await screen.findByText('BTC/USDT')).toBeInTheDocument();
    expect(screen.getByText('EM OBSERVAÇÃO')).toBeInTheDocument();
    expect(screen.getByText(direction)).toBeInTheDocument();
    expect(screen.queryByText('ENTRADA VALIDADA')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /executar|entrar/i })).not.toBeInTheDocument();
  });
});
