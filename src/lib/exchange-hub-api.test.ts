import { beforeEach, describe, expect, it, vi } from "vitest";
import { authFetch, fetchAutoSignalFeed } from "./exchange-hub-api";

describe("exchange-hub auth client", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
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
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await authFetch("/api/market/analyze?symbol=BTCUSDT&market=spot");

    const [, init] = fetchSpy.mock.calls[0];
    const headers = new Headers(init.headers);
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
});
