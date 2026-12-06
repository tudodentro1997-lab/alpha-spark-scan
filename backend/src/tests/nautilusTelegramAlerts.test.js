import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatAndrosNautilusResultAlert,
  notifyExecutableSignalComparison,
  notifyNautilusComparisonResult,
  resetNautilusTelegramDeduplication,
} from '../services/nautilus/nautilusTelegramAlerts.js';

const signal = {
  feedId: 'feed-btc-1', generatedAt: '2026-09-02T12:00:00.000Z', symbol: 'BTC/USDT', direction: 'LONG',
  score: 82, entry: 100, stopLoss: 95, takeProfit1: 105, takeProfit2: 110, takeProfit3: 115,
};

describe('Nautilus Telegram comparison alerts', () => {
  beforeEach(() => resetNautilusTelegramDeduplication());

  it('is opt-in and never sends while disabled', async () => {
    const sendMessage = vi.fn();
    const response = await notifyExecutableSignalComparison(signal, { env: {}, sendMessage });
    expect(response.reason).toBe('NAUTILUS_TELEGRAM_ALERTS_DISABLED');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends each generated signal once and labels Nautilus pending', async () => {
    const sendMessage = vi.fn().mockResolvedValue(undefined);
    const env = { NAUTILUS_TELEGRAM_ALERTS_ENABLED: 'true', NAUTILUS_ENABLED: 'true', NAUTILUS_MODE: 'shadow' };
    const first = await notifyExecutableSignalComparison(signal, { env, sendMessage });
    const duplicate = await notifyExecutableSignalComparison(signal, { env, sendMessage });
    expect(first).toEqual({ sent: true, nautilusState: 'PENDING' });
    expect(duplicate.duplicate).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][0]).toContain('aguardando simulação shadow');
    expect(sendMessage.mock.calls[0][0]).toContain('não cria direção');
  });

  it('reports missing Telegram credentials instead of claiming delivery', async () => {
    const response = await notifyExecutableSignalComparison(signal, { env: { NAUTILUS_TELEGRAM_ALERTS_ENABLED: 'true' }, telegramConfigured: false });
    expect(response).toEqual({ sent: false, reason: 'TELEGRAM_NOT_CONFIGURED' });
  });

  it('sends actual result without presenting shadow as real execution', async () => {
    const sendMessage = vi.fn().mockResolvedValue(undefined);
    const result = { runId: 'run-1', status: 'COMPLETED', averageFillPrice: 100.1, exitPrice: 105, fees: 0.2, slippage: 0.1, netPnl: 4.7, pnlR: 0.47, exitReason: 'TP1' };
    await notifyNautilusComparisonResult(signal, result, { reasonCodes: ['FEE_MISMATCH'] }, { env: { NAUTILUS_TELEGRAM_ALERTS_ENABLED: 'true' }, sendMessage });
    const message = sendMessage.mock.calls[0][0];
    expect(message).toBe(formatAndrosNautilusResultAlert(signal, result, { reasonCodes: ['FEE_MISMATCH'] }));
    expect(message).toContain('nenhuma ordem real foi enviada');
  });
});
