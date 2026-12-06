import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isNativePlatformMock = vi.hoisted(() => vi.fn(() => true));
const signInWithGoogleMock = vi.hoisted(() => vi.fn());
const getCurrentUserMock = vi.hoisted(() => vi.fn());
const getIdTokenMock = vi.hoisted(() => vi.fn());
const googleLoginMock = vi.hoisted(() => vi.fn());
const getMeMock = vi.hoisted(() => vi.fn());
const clearStoredAuthSessionMock = vi.hoisted(() => vi.fn());

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: isNativePlatformMock,
  },
}));

vi.mock("@capacitor-firebase/authentication", () => ({
  FirebaseAuthentication: {
    signInWithGoogle: signInWithGoogleMock,
    getCurrentUser: getCurrentUserMock,
    getIdToken: getIdTokenMock,
    signOut: vi.fn(),
  },
}));

vi.mock("@/lib/firebase", () => ({ auth: null }));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn(),
  signInWithPopup: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/auth-api", () => ({
  authApi: {
    googleLogin: googleLoginMock,
    getMe: getMeMock,
  },
}));

vi.mock("@/lib/exchange-hub-api", () => ({
  clearStoredAuthSession: clearStoredAuthSessionMock,
  getStoredAuthToken: () => window.localStorage.getItem("auth_token"),
}));

import { AuthProvider, useAuth } from "./AuthContext";

describe("AuthContext native Google login", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    isNativePlatformMock.mockReturnValue(true);
    signInWithGoogleMock.mockResolvedValue({
      user: {
        uid: "native-google-uid",
        email: "social@example.com",
        displayName: "Usuario Google",
        photoUrl: null,
      },
      credential: null,
      additionalUserInfo: null,
    });
    getCurrentUserMock.mockResolvedValue({ user: null });
    getIdTokenMock.mockResolvedValue({ token: "firebase-native-id-token" });
    googleLoginMock.mockImplementation(async () => {
      window.localStorage.setItem("auth_token", "backend-token");
      return {
        success: true,
        token: "backend-token",
        user: {
          id: "backend-user-id",
          email: "social@example.com",
          nome: "Usuario Google",
        },
      };
    });
    getMeMock.mockResolvedValue({
      id: "backend-user-id",
      email: "social@example.com",
      nome: "Usuario Google",
    });
  });

  it("uses the native Firebase user and ID token before validating the backend session", async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.loginWithGoogle();
    });

    expect(signInWithGoogleMock).toHaveBeenCalledOnce();
    expect(getIdTokenMock).toHaveBeenCalledWith({ forceRefresh: true });
    expect(googleLoginMock).toHaveBeenCalledWith(expect.objectContaining({
      uid: "native-google-uid",
      email: "social@example.com",
      idToken: "firebase-native-id-token",
    }));
    expect(getMeMock).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("auth_token")).toBe("backend-token");
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
  });

  it("falls back to the native account selector when Credential Manager has no credentials", async () => {
    signInWithGoogleMock
      .mockRejectedValueOnce(new Error("No credentials available"))
      .mockResolvedValueOnce({
        user: {
          uid: "native-google-uid",
          email: "social@example.com",
          displayName: "Usuario Google",
          photoUrl: null,
        },
        credential: null,
        additionalUserInfo: null,
      });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.loginWithGoogle();
    });

    expect(signInWithGoogleMock).toHaveBeenNthCalledWith(1);
    expect(signInWithGoogleMock).toHaveBeenNthCalledWith(2, { useCredentialManager: false });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
  });
});
