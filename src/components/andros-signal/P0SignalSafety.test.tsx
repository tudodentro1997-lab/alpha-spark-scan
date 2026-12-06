import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AndrosSignalCard } from './SignalExperience';
import type { AutoSignalFeedItem } from '@/lib/exchange-hub-api';

const base = { id: 'test', symbol: 'BTC/USDT', market: 'spot', direction: 'LONG', directionLabel: 'LONG', stage: 'ENTRY', readyToTrade: true,
  score: 80, setup: 'PULLBACK', timeframe: '15m', entry: 100, stopLoss: 98, takeProfit1: 104, takeProfit2: null, takeProfit3: null,
  riskReward: 2, invalidation: 'Stop', reason: 'Teste', detectedAt: '2026-10-15T12:00:00Z' } as AutoSignalFeedItem;

it('does not present a blocked entry as validated even with legacy ready=true', () => {
  render(<AndrosSignalCard signal={{ ...base, executionPermission: 'AUTHORIZED', executionBlocked: true, executionBlockers: ['DATA_STALE_5m'] }} isAdmin={false} mode="SIMPLE" />);
  expect(screen.getByText('AGUARDAR')).toBeInTheDocument();
  expect(screen.queryByText('Plano validado')).not.toBeInTheDocument();
  expect(screen.queryByText('ENTRAR')).not.toBeInTheDocument();
});

it('does not turn technical readiness into execution permission', () => {
  render(<AndrosSignalCard signal={{ ...base, executionPermission: 'NOT_EVALUATED' }} isAdmin={false} mode="SIMPLE" />);
  expect(screen.queryByText('ENTRAR')).not.toBeInTheDocument();
  expect(screen.queryByText('Plano validado')).not.toBeInTheDocument();
});

it('never presents an item requiring revalidation as actionable', () => {
  render(<AndrosSignalCard signal={{ ...base, executionPermission: 'AUTHORIZED', revalidationRequired: true }} isAdmin={false} mode="SIMPLE" />);
  expect(screen.queryByText('ENTRAR')).not.toBeInTheDocument();
  expect(screen.queryByText('Plano validado')).not.toBeInTheDocument();
});

it('distinguishes a current technical candidate from final execution permission', () => {
  render(<AndrosSignalCard signal={{ ...base, technicalEligibility: 'ELIGIBLE', executionPermission: 'NOT_EVALUATED', executionBlocked: false, executionBlockers: [] }} isAdmin={false} mode="SIMPLE" />);
  expect(screen.getByText('Leitura técnica pronta')).toBeInTheDocument();
  expect(screen.getAllByText(/Permissão de execução não avaliada/).length).toBeGreaterThan(0);
  expect(screen.queryByText('ENTRAR')).not.toBeInTheDocument();
  expect(screen.queryByText('Plano validado')).not.toBeInTheDocument();
});

it('shows technical status in compact mode without claiming execution', () => {
  render(<AndrosSignalCard signal={{ ...base, technicalEligibility: 'ELIGIBLE', executionPermission: 'NOT_EVALUATED', executionBlocked: false, executionBlockers: [] }} isAdmin={false} mode="SIMPLE" compact />);
  expect(screen.getByText('LEITURA TÉCNICA')).toBeInTheDocument();
  expect(screen.getByText(/Permissão de execução não avaliada/)).toBeInTheDocument();
  expect(screen.queryByText('ENTRADA VALIDADA')).not.toBeInTheDocument();
});
