import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./exchange-hub-api', () => ({ getApiBaseUrl: () => '/api' }));
import { startNewsMonitor } from './news-api';

describe('monitor de noticias', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it('preserva a lista recebida quando a atualizacao falha e reporta falha parcial', async () => {
    const callback = vi.fn(), error = vi.fn();
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, data: [{id:'1'}], meta: {status:'partial',failedSources:['rss'],lastSuccessfulCollectionAt:'2026-10-29T10:00:00Z'} }) }).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetch);
    const stop = startNewsMonitor(callback, 1000, error);
    await vi.advanceTimersByTimeAsync(0);
    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][1].status).toBe('partial');
    await vi.advanceTimersByTimeAsync(1000);
    expect(error).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledOnce();
    stop();
  });
  it('nao entrega resposta atrasada depois do desmontar', async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { resolveFetch = resolve; })));
    const callback = vi.fn(); const stop = startNewsMonitor(callback);
    stop(); resolveFetch({ok:true,json:async()=>({success:true,data:[]})});
    await vi.advanceTimersByTimeAsync(0);
    expect(callback).not.toHaveBeenCalled();
  });
});
