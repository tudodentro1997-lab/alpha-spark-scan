import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanResult } from '@/domain/Asset';

const fakeToken = 'fixture-token-not-a-secret';
const fakeChat = 'fixture-chat';
const fetchMock = vi.fn();
const timeoutMock = vi.fn(() => new AbortController().signal);
let adapter: typeof import('./telegram');

const scan = (): ScanResult => ({
  asset: { symbol: 'FIXTUREUSDT', price: 10, volume24h: 0, liquidity: 0, fdv: 0, chain: '', pairAddress: '', candles15m: [], candles1h: [] },
  precursor: { bbSqueeze: false, priceCoiling: false, volAccumulating: false, oiRisingPriceFlat: false, fundingNeutralOrNeg: false, total: 0 },
  trigger: { emaCrossConfirmed: false, rsiExitOversold: false, macdHistogramTurning: false, obvDivergence: false, breakoutConfirmed: false, total: 0 },
  risk: { lowLiquidity: false, isolatedVolumeSpike: false, inDowntrend: false, level: 'MEDIUM', score: 0 },
  confluenceScore: 0, label: 'WATCHING', shouldSend: false, reasons: ['fixture'], timestamp: 1700000000000,
});

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('TELEGRAM_TOKEN', fakeToken);
  vi.stubEnv('CHAT_ID', fakeChat);
  vi.stubGlobal('fetch', fetchMock);
  // JSDOM does not provide Node's AbortSignal.timeout used by the server adapter.
  timeoutMock.mockClear();
  vi.stubGlobal('AbortSignal', { timeout: timeoutMock });
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  adapter = await import('./telegram');
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function serverContext() { vi.stubGlobal('window', undefined); }

describe('disabled legacy Telegram adapter, offline only', () => {
  it('does not send from a browser', async () => {
    await adapter.sendTelegramMessage('fixture');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['TELEGRAM_TOKEN', 'CHAT_ID'])('does not send without %s', async key => {
    serverContext(); vi.stubEnv(key, '');
    await adapter.sendTelegramMessage('fixture');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('uses JSON POST, bounded timeout and refuses redirects', async () => {
    serverContext();
    await adapter.sendTelegramMessage('fixture');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${fakeToken}/sendMessage`);
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' } });
    expect(JSON.parse(String(init.body))).toMatchObject({ chat_id: fakeChat, text: 'fixture' });
    expect(timeoutMock).toHaveBeenCalledWith(10000);
    expect(console.error).not.toHaveBeenCalled();
  });
  it.each([
    { ok: false, json: async () => ({ ok: false, error_code: 429 }) },
    { ok: true, json: async () => ({ ok: false }) },
    { ok: true, json: async () => null },
    { ok: true, json: async () => ({ ok: 'true' }) },
    { ok: true, json: async () => { throw new SyntaxError('bad JSON'); } },
  ])('rejects HTTP or payload failures without claiming success (%#)', async response => {
    serverContext(); fetchMock.mockResolvedValue(response);
    await adapter.sendTelegramMessage('fixture');
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'Legacy Telegram delivery failed' }));
    expect(console.log).not.toHaveBeenCalled();
  });
  it.each(['network', 'timeout'])('does not leak token-bearing %s errors', async reason => {
    serverContext(); fetchMock.mockRejectedValue(new Error(`${reason}: https://api.telegram.org/bot${fakeToken}/sendMessage`));
    await adapter.sendTelegramMessage('fixture');
    expect(fetchMock).toHaveBeenCalledOnce();
    const output = vi.mocked(console.error).mock.calls.map(args => args.map(String).join(' ')).join('\n');
    expect(output).not.toContain(fakeToken);
    expect(output).toContain('Legacy Telegram delivery failed');
  });
  it('starts the cooldown only after accepted delivery and expires it after four hours', async () => {
    serverContext(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-04T12:00:00Z'));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await adapter.sendAlert(scan());
    await adapter.sendAlert(scan());
    await adapter.sendAlert(scan());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-10-04T16:00:01Z'));
    await adapter.sendAlert(scan());
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  it('does not send an empty scan summary', async () => {
    serverContext(); await adapter.sendScanSummary([], 0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
