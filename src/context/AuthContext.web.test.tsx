import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  listener: null as null | ((user: unknown) => void),
  popup: vi.fn(), google: vi.fn(), me: vi.fn(), logout: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock("@capacitor-firebase/authentication", () => ({ FirebaseAuthentication: {} }));
vi.mock("@/lib/firebase", () => ({ auth: {} }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, cb: (user: unknown) => void) => { mocks.listener = cb; cb(null); return () => {}; },
  signInWithPopup: mocks.popup, GoogleAuthProvider: vi.fn(), signOut: vi.fn(),
}));
vi.mock("@/lib/auth-api", () => ({ authApi: { googleLogin: mocks.google, getMe: mocks.me, logout: mocks.logout } }));
import { AuthProvider, useAuth } from "./AuthContext";
import { clearStoredAuthSession } from "@/lib/exchange-hub-api";
const wrapper = ({ children }: { children: React.ReactNode }) => <AuthProvider>{children}</AuthProvider>;
const fbUser = { uid: "uid", email: "fixture@example.com", getIdToken: async () => "fixture-id-token" };
const profile = { id: "user", email: "fixture@example.com", nome: "Fixture" };
describe("web Google and backend session", () => {
  beforeEach(() => {
    localStorage.clear(); vi.clearAllMocks();
    mocks.me.mockResolvedValue(profile);
    mocks.google.mockImplementation(async () => {
      localStorage.setItem("auth_token", "fixture-access");
      return { success: true, token: "fixture-access", user: profile };
    });
    mocks.popup.mockImplementation(async () => { mocks.listener?.(fbUser); return { user: fbUser }; });
    mocks.logout.mockImplementation(async () => clearStoredAuthSession("LOGOUT"));
  });
  it("syncs Google once even when popup triggers the auth observer", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await result.current.loginWithGoogle(); });
    expect(mocks.google).toHaveBeenCalledTimes(1);
    expect(mocks.me).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(true);
  });
  it("can sign out from the account and re-enter with Google", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => { await result.current.loginWithGoogle(); });
    expect(result.current.isAuthenticated).toBe(true);

    await act(async () => { await result.current.logout(); });
    expect(result.current.isAuthenticated).toBe(false);
    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(mocks.logout).toHaveBeenCalledTimes(1);

    await act(async () => { await result.current.loginWithGoogle(); });
    expect(result.current.isAuthenticated).toBe(true);
    expect(mocks.popup).toHaveBeenCalledTimes(2);
    expect(mocks.google).toHaveBeenCalledTimes(2);
    expect(mocks.me).toHaveBeenCalledTimes(2);
  });
  it("does not create a session when backend Google authentication fails", async () => {
    mocks.google.mockRejectedValueOnce(new Error("fixture backend failure detail"));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await expect(result.current.loginWithGoogle()).rejects.toThrow(
        "Login Google conectado, mas não foi possível autenticar no servidor. Tente novamente."
      );
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.authError).not.toContain("fixture backend failure detail");
    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(mocks.me).not.toHaveBeenCalled();
  });
  it("never grants operational access before /me validation completes", async () => {
    let finish!: (value: typeof profile) => void;
    mocks.me.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    let pending!: Promise<void>;
    await act(async () => { pending = result.current.loginWithGoogle(); await Promise.resolve(); });
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(result.current.isAuthenticated).toBe(false);
    await act(async () => { finish(profile); await pending; });
    expect(result.current.isAuthenticated).toBe(true);
  });
  it("keeps a previously verified session on a temporary profile failure", async () => {
    localStorage.setItem("auth_token", "fixture-access");
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    mocks.me.mockRejectedValueOnce(new Error("temporarily unavailable"));
    await act(async () => { await result.current.refreshProfile(); });
    expect(result.current.isAuthenticated).toBe(true);
    expect(localStorage.getItem("auth_token")).toBe("fixture-access");
  });
  it("does not authorize an unverified bootstrap while the server is offline", async () => {
    localStorage.setItem("auth_token", "fixture-access");
    mocks.me.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isAuthenticated).toBe(false);
  });
  it("ignores corrupt cached profile JSON", async () => {
    localStorage.setItem("auth_token", "fixture-access");
    localStorage.setItem("alpha_spark_user_profile", "{broken");
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
  });
  it("explains an unauthorized public domain without exposing Firebase details", async () => {
    mocks.popup.mockRejectedValue({ code: "auth/unauthorized-domain", message: "internal Firebase details" });
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await expect(result.current.loginWithGoogle()).rejects.toThrow(/endereço.*autorizado/); });
    expect(mocks.google).not.toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(false);
  });
  it("does not infer administrator privileges from a frontend e-mail setting", async () => {
    vi.stubEnv("VITE_ADMIN_EMAIL", "fixture@example.com");
    localStorage.setItem("auth_token", "fixture-access");
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    expect(result.current.isAdmin).toBe(false);
    vi.unstubAllEnvs();
  });
});
