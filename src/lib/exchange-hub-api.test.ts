import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_REQUEST_TIMEOUT_MS, authFetch, fetchAssetAnalysis, fetchAutoSignalFeed, fetchPrice, getWsUrl } from "./exchange-hub-api";

describe("exchange-hub auth client", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("never places the access token in a WebSocket URL", () => {
    localStorage.setItem("auth_token", "private-fixture-token");
    const url = new URL(getWsUrl());
    expect(url.protocol).toMatch(/^wss?:$/);
    expect(url.search).toBe("");
    expect(url.href).not.toContain("private-fixture-token");
  });

  it("blocks protected requests before fetch when auth_token is missing", async () => {
    localStorage.setItem("alpha_spark_user_profile", JSON.stringify({ email: "fake@example.com" }));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(fetchAutoSignalFeed("spot", "safe")).rejects.toThrow(/Login obrigatorio/i);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(localStorage.getItem("alpha_spark_user_profile")).toBeNull();
  });

  it("sends Authorization Bearer when auth_token exists", async () => {
    localStorage.setItem("auth_token", "backend-token");
    const fetchSpy = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await authFetch("/api/market/analyze?symbol=BTCUSDT&market=spot");

    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer backend-token");
  });

  it("clears local session when backend returns AUTH_REQUIRED", async () => {
    localStorage.setItem("auth_token", "expired-token");
    localStorage.setItem("alpha_spark_user_profile", JSON.stringify({ email: "user@example.com" }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: false, error: "AUTH_REQUIRED" }), { status: 401 }))
    );

    await authFetch("/api/market/scan?market=spot&mode=safe");

    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(localStorage.getItem("alpha_spark_user_profile")).toBeNull();
  });

  it("fails with a controlled message when a protected request times out", async () => {
    vi.useFakeTimers();
    localStorage.setItem("auth_token", "backend-token");
    const fetchSpy = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const pendingRequest = authFetch("/api/auth/me");
    const rejection = expect(pendingRequest).rejects.toThrow(/demorou para responder/i);
    await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);

    await rejection;
  });

  it('propagates caller cancellation without reporting it as a timeout', async () => {
    localStorage.setItem('auth_token', 'backend-token');
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new DOMException('Aborted', 'AbortError'));
      else init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })));
    const controller = new AbortController();
    const request = fetchAssetAnalysis('ETH/USDT', 'spot', { timeframe: '1h', signal: controller.signal });
    const result = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await result;
  });

  it('requests the specified market when fetching a price', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ success: true, data: { symbol: 'BTC/USDT', price: 100 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await fetchPrice('BTC/USDT', 'futures');
    expect(String(fetchSpy.mock.calls[0][0])).toMatch(/\/market\/price\/BTC-USDT\?market=futures$/);
  });
});
