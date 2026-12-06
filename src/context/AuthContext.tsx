import { createContext, useContext, useEffect, useState, useRef, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { auth } from "@/lib/firebase";
import {
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  User as FirebaseUser
} from "firebase/auth";
import { FirebaseAuthentication, type User as NativeFirebaseUser } from "@capacitor-firebase/authentication";
import { Capacitor } from "@capacitor/core";
import { type PublicUser } from "@/lib/auth";
import { authApi } from "@/lib/auth-api";
import { clearStoredAuthSession, getStoredAuthToken } from "@/lib/exchange-hub-api";
import { getGoogleLoginErrorMessage, isNativeGoogleCredentialUnavailable } from "@/lib/auth-login-flow";
import { beginAuthDiagnosticAttempt, getAuthDiagnosticCode, recordAuthDiagnostic } from "@/lib/auth-diagnostics";

const GOOGLE_BACKEND_AUTH_ERROR = "Login Google conectado, mas não foi possível autenticar no servidor. Tente novamente.";

interface AuthContextValue {
  user: PublicUser | null;
  firebaseUserLocal: FirebaseUser | null;
  backendAuthenticatedUser: PublicUser | null;
  authError: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  setUser: Dispatch<SetStateAction<PublicUser | null>>;
  refreshProfile: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<{ requireOTP: boolean }>;
  registerWithEmail: (name: string, email: string, pass: string) => Promise<void>;
  verifyEmailCode: (email: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const mapFirebaseToProfile = async (fbUser: FirebaseUser) => {
  const idToken = await fbUser.getIdToken(true);
  return {
    uid: fbUser.uid,
    email: fbUser.email || "",
    name: fbUser.displayName || "Usuario",
    photo: fbUser.photoURL || undefined,
    idToken
  };
};

const mapNativeFirebaseToProfile = async (nativeUser: NativeFirebaseUser) => {
  const { token: idToken } = await FirebaseAuthentication.getIdToken({ forceRefresh: true });
  if (!idToken) {
    throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
  }

  return {
    uid: nativeUser.uid,
    email: nativeUser.email || "",
    name: nativeUser.displayName || "Usuario",
    photo: nativeUser.photoUrl || undefined,
    idToken
  };
};

type BackendUserProfile = Partial<PublicUser> & { _id?: string; uid?: string; name?: string; createdAt?: string };

const normalizeBackendUser = (raw: BackendUserProfile, fallbackEmail = ""): PublicUser => {
  const email = raw?.email || fallbackEmail;
  const isBackendAdmin = Boolean(raw?.isAdmin);
  return {
    id: raw?.id || raw?._id || raw?.uid || email,
    nome: raw?.nome || raw?.name || email || "Usuario",
    email,
    dataCriacao: raw?.dataCriacao || raw?.createdAt || new Date().toISOString(),
    plano: String(isBackendAdmin ? "ultra" : (raw?.plano || "free")).toLowerCase() as PublicUser["plano"],
    analisesHoje: Number(raw?.analisesHoje || 0),
    ultimaAnalise: raw?.ultimaAnalise || null,
    creditBalance: raw?.creditBalance,
    autoSignalsEnabled: raw?.autoSignalsEnabled,
    alphaRadarEnabled: raw?.alphaRadarEnabled,
    onboardingCompleted: raw?.onboardingCompleted,
    activeSegment: raw?.activeSegment,
    isAdmin: isBackendAdmin,
  };
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(() => {
    if (!getStoredAuthToken()) {
      localStorage.removeItem("alpha_spark_user_profile");
      return null;
    }

    const saved = localStorage.getItem("alpha_spark_user_profile");
    try { return saved ? JSON.parse(saved) : null; }
    catch { localStorage.removeItem("alpha_spark_user_profile"); return null; }
  });
  const [firebaseUserLocal, setFirebaseUserLocal] = useState<FirebaseUser | null>(null);
  const [backendSessionVerified, setBackendSessionVerified] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const googlePopupActive = useRef(false);
  const loggingOut = useRef(false);
  const sessionEpoch = useRef(0);

  const isAdmin = Boolean(user?.isAdmin);
  const isAuthenticated = Boolean(user && backendSessionVerified && getStoredAuthToken());

  const clearOperationalSession = (reason = "AUTH_REQUIRED") => {
    clearStoredAuthSession(reason);
    setBackendSessionVerified(false);
    setUser(null);
  };

  const setVerifiedBackendUser = (rawUser: BackendUserProfile, fallbackEmail = "") => {
    const email = rawUser?.email || fallbackEmail;
    const backendAdmin = Boolean(rawUser?.isAdmin);
    const nextUser: PublicUser = {
      ...normalizeBackendUser(rawUser, email),
      plano: backendAdmin ? "ultra" : (rawUser?.plano || "free"),
      isAdmin: backendAdmin
    };
    setUser(nextUser);
    setBackendSessionVerified(true);
    setAuthError(null);
    return nextUser;
  };

  const hydrateBackendSession = async (fallbackEmail = "", diagnosticAttemptId?: string | null) => {
    const epoch = sessionEpoch.current;
    const profile = await authApi.getMe(diagnosticAttemptId);
    if (epoch !== sessionEpoch.current) throw new Error("A sessão mudou. Tente novamente.");
    if (!profile) {
      clearOperationalSession("AUTH_ME_EMPTY");
      throw new Error("Login obrigatorio. Entre novamente para acessar este recurso.");
    }
    return setVerifiedBackendUser(profile, fallbackEmail);
  };

  const syncGoogleProfileWithBackend = async (
    profile: { uid: string; email: string; name: string; photo?: string; idToken?: string },
    localUser: FirebaseUser | null = null,
    diagnosticAttemptId?: string | null
  ) => {
    const epoch = sessionEpoch.current;
    if (localUser) setFirebaseUserLocal(localUser);
    try {
      const res = await authApi.googleLogin(profile, diagnosticAttemptId);
      if (!res.success || !res.token) {
        throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
      }

      await hydrateBackendSession(profile.email || "", diagnosticAttemptId);
    } catch (err) {
      if (epoch !== sessionEpoch.current) throw new Error("A sessão mudou. Tente novamente.");
      setBackendSessionVerified(false);
      if (!getStoredAuthToken()) setUser(null);
      setAuthError(GOOGLE_BACKEND_AUTH_ERROR);
      throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
    }
  };

  const syncFirebaseUserWithBackend = async (fbUser: FirebaseUser, diagnosticAttemptId?: string | null) => {
    await syncGoogleProfileWithBackend(await mapFirebaseToProfile(fbUser), fbUser, diagnosticAttemptId);
  };

  const refreshProfile = async () => {
    if (!user || !getStoredAuthToken()) {
      clearOperationalSession("AUTH_TOKEN_MISSING");
      return;
    }

    try {
      await hydrateBackendSession(user.email);
    } catch (error) {
      if (!getStoredAuthToken()) clearOperationalSession("AUTH_REFRESH_FAILED");
      else setAuthError("Não foi possível atualizar o perfil. Tente novamente em instantes.");
    }
  };

  useEffect(() => {
    if (user && backendSessionVerified && getStoredAuthToken()) {
      localStorage.setItem("alpha_spark_user_profile", JSON.stringify(user));
    } else {
      localStorage.removeItem("alpha_spark_user_profile");
    }
  }, [user, backendSessionVerified]);

  useEffect(() => {
    if (!auth) {
      if (getStoredAuthToken()) {
        hydrateBackendSession()
          .catch(() => setAuthError("Não foi possível validar a sessão. Tente entrar novamente em instantes."))
          .finally(() => setIsLoading(false));
      } else {
        clearOperationalSession("NO_AUTH_PROVIDER");
        setIsLoading(false);
      }
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUserLocal(fbUser || null);
      if (googlePopupActive.current || loggingOut.current) return;

      try {
        if (getStoredAuthToken()) {
          await hydrateBackendSession();
        } else if (fbUser) {
          await syncFirebaseUserWithBackend(fbUser);
        } else {
          clearOperationalSession("NO_AUTH_SESSION");
        }
      } catch (_) {
        // The helper already cleared unsafe operational state.
      } finally {
        setIsLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const onSessionCleared = () => {
      sessionEpoch.current += 1;
      setBackendSessionVerified(false);
      setUser(null);
    };
    window.addEventListener("auth-session-cleared", onSessionCleared);
    return () => window.removeEventListener("auth-session-cleared", onSessionCleared);
  }, []);

  const loginWithEmail = async (email: string, pass: string) => {
    clearOperationalSession("NEW_LOGIN");
    loggingOut.current = false;
    const res = await authApi.login(email, pass);
    if (res.success && !res.requireOTP && res.token) {
      localStorage.setItem("auth_token", res.token);
      try {
        await hydrateBackendSession(email);
      } catch (error) {
        setBackendSessionVerified(false);
        throw error;
      }
    }
    return res;
  };

  const registerWithEmail = async (name: string, email: string, pass: string) => {
    await authApi.register(name, email, pass);
  };

  const verifyEmailCode = async (email: string, code: string) => {
    clearOperationalSession("NEW_LOGIN");
    const res = await authApi.verifyOTP(email, code);
    if (res.success && res.tokens?.accessToken) {
      localStorage.setItem("auth_token", res.tokens.accessToken);
      try {
        await hydrateBackendSession(email);
      } catch (error) {
        setBackendSessionVerified(false);
        throw error;
      }
    } else {
      throw new Error(res.error || "Codigo invalido");
    }
  };

  const loginWithGoogle = async () => {
    if (googlePopupActive.current) return;
    const diagnosticAttemptId = beginAuthDiagnosticAttempt(Capacitor.isNativePlatform() ? "native" : "web");
    let loginPhase: "provider" | "backend" = "provider";
    googlePopupActive.current = true;
    loggingOut.current = false;
    clearOperationalSession("NEW_LOGIN");
    setIsLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        let signInResult;
        recordAuthDiagnostic(diagnosticAttemptId, "google_provider_started", { platform: "native" });
        try {
          signInResult = await FirebaseAuthentication.signInWithGoogle();
        } catch (error) {
          if (!isNativeGoogleCredentialUnavailable(error)) throw error;

          // Some Android devices return "No credentials available" from the
          // Credential Manager even with Google accounts configured. The
          // legacy selector remains a native Google flow and lets the user
          // choose an account directly.
          signInResult = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
        }
        const nativeUser = signInResult.user || (await FirebaseAuthentication.getCurrentUser()).user;
        if (!nativeUser) {
          throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
        }
        recordAuthDiagnostic(diagnosticAttemptId, "google_provider_succeeded", { platform: "native" });

        // Native Firebase authentication does not guarantee an immediate
        // Firebase JS SDK currentUser in the WebView. Use the native result
        // and its ID token to authenticate the Andros backend directly.
        loginPhase = "backend";
        recordAuthDiagnostic(diagnosticAttemptId, "google_backend_sync_started", { platform: "native" });
        await syncGoogleProfileWithBackend(await mapNativeFirebaseToProfile(nativeUser), null, diagnosticAttemptId);
      } else {
        const provider = new GoogleAuthProvider();
        recordAuthDiagnostic(diagnosticAttemptId, "google_provider_started", { platform: "web" });
        const credential = await signInWithPopup(auth!, provider);
        recordAuthDiagnostic(diagnosticAttemptId, "google_provider_succeeded", { platform: "web" });
        loginPhase = "backend";
        recordAuthDiagnostic(diagnosticAttemptId, "google_backend_sync_started", { platform: "web" });
        await syncFirebaseUserWithBackend(credential.user, diagnosticAttemptId);
      }
    } catch (error) {
      recordAuthDiagnostic(diagnosticAttemptId, loginPhase === "provider" ? "google_provider_failed" : "google_backend_sync_failed", {
        code: getAuthDiagnosticCode(error),
      });
      const message = error instanceof Error && error.message === GOOGLE_BACKEND_AUTH_ERROR
        ? GOOGLE_BACKEND_AUTH_ERROR : getGoogleLoginErrorMessage(error);
      setAuthError(message);
      throw new Error(message);
    } finally {
      googlePopupActive.current = false;
      setIsLoading(false);
    }
  };

  const logout = async () => {
    loggingOut.current = true;
    setIsLoading(true);
    const backendLogout = authApi.logout(user?.email);
    setBackendSessionVerified(false);
    setUser(null);
    try {
      if (Capacitor.isNativePlatform()) {
        await FirebaseAuthentication.signOut();
      }
      if (auth) {
        await signOut(auth);
      }
      setBackendSessionVerified(false);
      setUser(null);
      localStorage.removeItem("alpha_spark_user_profile");
      await backendLogout;
    } catch (error) {
      console.warn("Não foi possível confirmar o logout no provedor.");
      clearOperationalSession("LOGOUT_FAILED");
    } finally {
      setIsLoading(false);
    }
  };

  const value: AuthContextValue = {
    user,
    firebaseUserLocal,
    backendAuthenticatedUser: user,
    authError,
    isLoading,
    isAuthenticated,
    isAdmin,
    setUser,
    refreshProfile,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    verifyEmailCode,
    logout
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
