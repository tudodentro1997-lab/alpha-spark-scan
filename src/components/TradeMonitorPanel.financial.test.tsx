import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TradeMonitorPanel } from './TradeMonitorPanel';

const request = vi.fn();
vi.mock('@/lib/exchange-hub-api', () => ({ authFetch: (...args: unknown[]) => request(...args), getApiBaseUrl: () => '/api', checkHealth: async () => true }));
vi.mock('@/lib/polling', () => ({ startPollingLoop: (work: () => Promise<unknown>) => { void work(); return () => {}; } }));
vi.mock('./RiskGuardPanel', () => ({ RiskGuardPanel: () => null }));
vi.mock('recharts', () => {
  const Container = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const Chart = ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>;
  const Item = () => null;
  return { AreaChart:Chart, Area:Item, XAxis:Item, YAxis:Item, CartesianGrid:Item, Tooltip:Item, ResponsiveContainer:Container };
});

it('does not show a win rate when no outcome sample is available', async () => {
  request.mockImplementation(async (url: string) => ({ ok:true, json:async () => {
    if (url.includes('/bot/trade-monitor')) return {success:true,trades:[]};
    if (url.includes('/bot/logs')) return {mode:'REAL',balance:0,profit:0,totalProfit:0,winRate:null,dailyPnlComplete:false,logs:[]};
    if (url.includes('/bot/equity')) return {success:true,data:[]};
    if (url.includes('/bot/scheduler')) return {success:true,status:'IDLE'};
    return {success:true};
  }}));
  render(<TradeMonitorPanel active />);
  const balanceLabel = await screen.findByText('Saldo Futuros');
  await waitFor(() => expect(balanceLabel.parentElement?.textContent).toContain('$0.00'));
  expect(screen.getByText('Taxa de Acerto').parentElement?.parentElement?.parentElement?.textContent).toContain('Indisponível');
  expect(screen.getByText('Resultado diário parcial; sem manuais')).toBeTruthy();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('shows unavailable rather than a fabricated real balance', async () => {
  request.mockImplementation(async (url: string) => ({ ok:true, json:async () => {
    if (url.includes('/bot/trade-monitor')) return {success:true,trades:[]};
    if (url.includes('/bot/logs')) return {mode:'REAL',balance:null,profit:10,totalProfit:15,winRate:50,dailyPnlComplete:false,unreconciledCount:2,logs:[]};
    if (url.includes('/bot/equity')) return {success:true,data:[]};
    if (url.includes('/bot/scheduler')) return {success:true,status:'IDLE'};
    return {success:true};
  }}));
  render(<TradeMonitorPanel active />);
  const label = await screen.findByText('Saldo Futuros');
  await waitFor(() => expect(label.parentElement?.textContent).toContain('Indisponível'));
  expect(label.parentElement?.textContent).not.toContain('$100');
  expect(screen.getByText('Sem manuais; taxas e funding não verificados')).toBeTruthy();
  expect(screen.getByText('2 resultado(s) com reconciliação pendente fora do total')).toBeTruthy();
  expect(screen.getByText('Resultado diário parcial; sem manuais')).toBeTruthy();
});
