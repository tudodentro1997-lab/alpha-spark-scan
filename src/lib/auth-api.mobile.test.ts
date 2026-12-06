import { beforeEach, describe, expect, it, vi } from "vitest";

const isNativePlatformMock = vi.hoisted(() => vi.fn(() => false));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: isNativePlatformMock,
  },
}));

vi.mock("./firebase", () => ({ auth: null }));

import { authApi } from "./auth-api";

describe("auth API on mobile", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    isNativePlatformMock.mockReturnValue(false);
  });

  it("resolves the native API URL when the request is made, not at module import", async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ success: false, error: "Credenciais inválidas." }), { status: 401 }));
    vi.stubGlobal("fetch", fetchSpy);

    await expect(authApi.login("invalid@example.com", "invalid-password")).rejects.toThrow();
    isNativePlatformMock.mockReturnValue(true);
    await expect(authApi.login("invalid@example.com", "invalid-password")).rejects.toThrow();

    expect(String(fetchSpy.mock.calls[0][0])).toContain("http://localhost:3001/api/auth/login");
    expect(String(fetchSpy.mock.calls[1][0])).toContain("https://alpha-spark-scan-1.onrender.com/api/auth/login");
  });
});
