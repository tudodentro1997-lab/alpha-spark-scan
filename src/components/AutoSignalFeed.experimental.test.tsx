import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AutoSignalFeed } from './AutoSignalFeed';

const { fetchAutoSignalFeed } = vi.hoisted(() => ({ fetchAutoSignalFeed:vi.fn() }));
vi.mock('@/lib/exchange-hub-api', () => ({ fetchAutoSignalFeed, fetchNexusRadarDetection:vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth:() => ({ user:{ email:'viewer@example.test', plano:'pro', autoSignalsEnabled:true }, refreshProfile:vi.fn() }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast:() => ({ toast:vi.fn() }) }));
vi.mock('@/lib/auth-api', () => ({ authApi:{ toggleAutoSignals:vi.fn(), unlockSignal:vi.fn() } }));

const diagnostic = { experimental:true, operational:false, executionPermission:'NOT_EVALUATED', status:'INSUFFICIENT_DATA',
  geometryOriginal:'NOT_EVALUATED', geometryRounded:'NOT_EVALUATED', grossRR:null, netRR:null, metadata:'NOT_EVALUATED',
  costs:'NOT_EVALUATED', structure:'NOT_EVALUATED', missing:['INSTRUMENT_METADATA_UNAVAILABLE'], blockers:[] };

function fixture(withDiagnostic = true) {
  const now = Date.now();
  return { market:'spot', mode:'safe', status:'ACTIVE', generatedAt:new Date(now).toISOString(), signals:[{
    id:'btc-phase2', symbol:'BTC/USDT', market:'spot', direction:'LONG', directionLabel:'COMPRA', stage:'SETUP',
    readyToTrade:false, executionBlocked:true, executionBlockers:['WAITING_TRIGGER'], score:70, setup:'Pullback', timeframe:'15m',
    entry:100, entryLow:99, entryHigh:101, stopLoss:95, takeProfit1:110, takeProfit2:null, takeProfit3:null,
    riskReward:2, invalidation:'Invalida abaixo do stop', reason:'Aguardando gatilho', detectedAt:new Date(now).toISOString(),
    technicalValidUntil:now + 60_000, ...(withDiagnostic ? { experimentalPlanDiagnostic:diagnostic } : {})
  }], watchlist:[], history:[] };
}

afterEach(() => { cleanup(); fetchAutoSignalFeed.mockReset(); });

describe('diagnostico experimental no Autoscan', () => {
  it('shows the diagnostic in the admin card on mobile without expanding it', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable:true, value:390 });
    fetchAutoSignalFeed.mockResolvedValue(fixture());
    render(<AutoSignalFeed market="spot" isAdmin isAuthenticated />);
    const region = await screen.findByRole('region', { name:'Diagnóstico experimental do plano' });
    expect(within(region).getByText('Dados insuficientes')).toBeInTheDocument();
    expect(within(region).getByText(/Nao autoriza entrada/)).toBeInTheDocument();
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it('does not show an unexpected admin-only diagnostic to a non-admin', async () => {
    fetchAutoSignalFeed.mockResolvedValue(fixture());
    render(<AutoSignalFeed market="spot" isAdmin={false} isAuthenticated />);
    await screen.findByText('BTC/USDT');
    expect(screen.queryByRole('region', { name:'Diagnóstico experimental do plano' })).toBeNull();
  });

  it('does not render a diagnostic when the backend response has no diagnostic', async () => {
    fetchAutoSignalFeed.mockResolvedValue(fixture(false));
    render(<AutoSignalFeed market="spot" isAdmin isAuthenticated />);
    await screen.findByText('BTC/USDT');
    expect(screen.queryByRole('region', { name:'Diagnóstico experimental do plano' })).toBeNull();
  });
});
