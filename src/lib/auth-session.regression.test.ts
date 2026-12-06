import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./firebase", () => ({ auth: null }));
import { authFetch, clearStoredAuthSession, fetchPrice } from "./exchange-hub-api";
import { authApi } from "./auth-api";

const reply = (status: number, data: object = {}) => new Response(JSON.stringify(data), { status });
describe("session refresh resilience", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    localStorage.setItem("auth_token", "old-access");
    localStorage.setItem("refresh_token", "old-refresh");
  });
  for (const status of [429, 503]) {
    it(`keeps credentials when refresh returns ${status}`, async () => {
      vi.stubGlobal("fetch", vi.fn(async (url) => reply(String(url).endsWith("/refresh") ? status : 401)));
      await expect(authFetch("/api/auth/me")).rejects.toThrow(/temporariamente|instantes/i);
      expect(localStorage.getItem("auth_token")).toBe("old-access");
      expect(localStorage.getItem("refresh_token")).toBe("old-refresh");
    });
  }
  it("keeps credentials on a refresh network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      if (String(url).endsWith("/refresh")) throw new TypeError("offline");
      return reply(401);
    }));
    await expect(authFetch("/api/auth/me")).rejects.toThrow();
    expect(localStorage.getItem("auth_token")).toBe("old-access");
  });
  it("shares one refresh and replaces stale explicit Authorization", async () => {
    const fetchMock = vi.fn(async (url, init?: RequestInit) => {
      if (String(url).endsWith("/refresh")) {
        await Promise.resolve();
        return reply(200, { success: true, data: { accessToken: "new-access", refreshToken: "new-refresh" } });
      }
      return reply(new Headers(init?.headers).get("Authorization") === "Bearer new-access" ? 200 : 401);
    });
    vi.stubGlobal("fetch", fetchMock);
    const responses = await Promise.all([authFetch("/api/a", { headers: { Authorization: "Bearer old-access" } }), authFetch("/api/b")]);
    expect(responses.map(r => r.status)).toEqual([200, 200]);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/refresh"))).toHaveLength(1);
  });
  it("clears credentials on a revoked refresh", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(401)));
    expect((await authFetch("/api/auth/me")).status).toBe(401);
    expect(localStorage.getItem("auth_token")).toBeNull();
  });
  it("does not resurrect a session cleared during refresh", async () => {
    let finish!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(async (url) => String(url).endsWith("/refresh") ? new Promise<Response>(resolve => { finish = resolve; }) : reply(401)));
    const pending = authFetch("/api/auth/me");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    clearStoredAuthSession("LOGOUT");
    finish(reply(200, { success: true, data: { accessToken: "new-access", refreshToken: "new-refresh" } }));
    await pending;
    expect(localStorage.getItem("auth_token")).toBeNull();
  });
  it("clears credentials if the refreshed access token is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn(async url => String(url).endsWith("/refresh")
      ? reply(200, { success: true, data: { accessToken: "new-access" } }) : reply(401)));
    await authFetch("/api/auth/me");
    expect(localStorage.getItem("auth_token")).toBeNull();
  });
  it("never retries an old user's request with another user's token", async () => {
    let finish!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(r => { finish = r; })));
    const pending = authFetch("/api/auth/me");
    const rejected = expect(pending).rejects.toThrow(/sessão mudou/i);
    clearStoredAuthSession("NEW_LOGIN");
    localStorage.setItem("auth_token", "different-user-access");
    finish(reply(401));
    await rejected;
    expect(localStorage.getItem("auth_token")).toBe("different-user-access");
  });
  it("discards a private response that arrives after logout", async () => {
    let finish!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(r => { finish = r; })));
    const pending = authFetch("/api/auth/me");
    const rejected = expect(pending).rejects.toThrow(/sessão mudou/i);
    clearStoredAuthSession("LOGOUT");
    finish(reply(200, { private: 'old-user-fixture' }));
    await rejected;
  });
  it("identifies authenticated public reads without requiring login for visitors", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => reply(200, { success: true, data: { price: 1 } }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchPrice("BTC/USDT");
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer old-access");
    clearStoredAuthSession("LOGOUT");
    await fetchPrice("BTC/USDT");
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).has("Authorization")).toBe(false);
  });
  it("sends the captured Bearer on logout after clearing local credentials", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      expect(localStorage.getItem("auth_token")).toBeNull();
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer old-access");
      return reply(200, { success: true });
    });
    vi.stubGlobal("fetch", fetchMock);
    await authApi.logout("fixture@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("persists refresh credentials returned by Google login", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { success: true, data: { token: "new-access", refreshToken: "new-refresh", user: {} } })));
    await authApi.googleLogin({ uid: "fixture", email: "fixture@example.com", name: "Fixture", idToken: "fixture" });
    expect(localStorage.getItem("refresh_token")).toBe("new-refresh");
  });
  it("does not clear a new user's session when an old Google login fails late", async () => {
    let finish!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(r => { finish = r; })));
    const pending = authApi.googleLogin({ uid: "old", email: "old@example.com", name: "Fixture", idToken: "fixture" });
    const rejected = expect(pending).rejects.toThrow(/sessão mudou/i);
    clearStoredAuthSession("NEW_LOGIN");
    localStorage.setItem("auth_token", "different-user-access");
    finish(reply(401, { success: false, error: "AUTH_INVALID" }));
    await rejected;
    expect(localStorage.getItem("auth_token")).toBe("different-user-access");
  });
});
