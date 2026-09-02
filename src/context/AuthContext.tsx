import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { auth } from "@/lib/firebase";
import {
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  User as FirebaseUser
} from "firebase/auth";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { Capacitor } from "@capacitor/core";
import { type PublicUser } from "@/lib/auth";
import { authApi } from "@/lib/auth-api";
import { clearStoredAuthSession, getStoredAuthToken } from "@/lib/exchange-hub-api";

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

const normalizeBackendUser = (raw: any, fallbackEmail = ""): PublicUser => {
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
    return saved ? JSON.parse(saved) : null;
  });
  const [firebaseUserLocal, setFirebaseUserLocal] = useState<FirebaseUser | null>(null);
  const [backendSessionVerified, setBackendSessionVerified] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const adminEmail = String(import.meta.env.VITE_ADMIN_EMAIL || "admin@andros.app").trim().toLowerCase();
  const isAdmin = Boolean(user?.isAdmin || (user?.email && user.email.trim().toLowerCase() === adminEmail));
  const isAuthenticated = Boolean(user && backendSessionVerified && getStoredAuthToken());

  const clearOperationalSession = (reason = "AUTH_REQUIRED") => {
    clearStoredAuthSession(reason);
    setBackendSessionVerified(false);
    setUser(null);
  };

  const setVerifiedBackendUser = (rawUser: any, fallbackEmail = "") => {
    const email = rawUser?.email || fallbackEmail;
    const backendAdmin = Boolean(rawUser?.isAdmin);
    const nextUser = {
      ...normalizeBackendUser(rawUser, email),
      plano: backendAdmin || String(email).trim().toLowerCase() === adminEmail ? "ultra" : (rawUser?.plano || "free"),
      isAdmin: backendAdmin || String(email).trim().toLowerCase() === adminEmail
    };
    setUser(nextUser);
    setBackendSessionVerified(true);
    setAuthError(null);
    return nextUser;
  };

  const hydrateBackendSession = async (fallbackEmail = "") => {
    const profile = await authApi.getMe();
    if (!profile) {
      clearOperationalSession("AUTH_ME_EMPTY");
      throw new Error("Login obrigatorio. Entre novamente para acessar este recurso.");
    }
    return setVerifiedBackendUser(profile, fallbackEmail);
  };

  const syncFirebaseUserWithBackend = async (fbUser: FirebaseUser) => {
    setFirebaseUserLocal(fbUser);
    try {
      const profile = await mapFirebaseToProfile(fbUser);
      const res = await authApi.googleLogin(profile);
      if (!res.success || !res.token) {
        throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
      }

      setVerifiedBackendUser(res.user, fbUser.email || "");
      await hydrateBackendSession(fbUser.email || "");
    } catch (err) {
      console.error("Erro ao sincronizar Google com backend:", err);
      clearOperationalSession("GOOGLE_BACKEND_SYNC_FAILED");
      setAuthError(GOOGLE_BACKEND_AUTH_ERROR);
      throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
    }
  };

  const refreshProfile = async () => {
    if (!user || !getStoredAuthToken()) {
      clearOperationalSession("AUTH_TOKEN_MISSING");
      return;
    }

    try {
      await hydrateBackendSession(user.email);
    } catch (error) {
      console.warn("Nao foi possivel atualizar o perfil autenticado.", error);
      clearOperationalSession("AUTH_REFRESH_FAILED");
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
          .catch(() => clearOperationalSession("AUTH_BOOTSTRAP_FAILED"))
          .finally(() => setIsLoading(false));
      } else {
        clearOperationalSession("NO_AUTH_PROVIDER");
        setIsLoading(false);
      }
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUserLocal(fbUser || null);

      try {
        if (fbUser) {
          await syncFirebaseUserWithBackend(fbUser);
        } else if (getStoredAuthToken()) {
          await hydrateBackendSession();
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
      setBackendSessionVerified(false);
      setUser(null);
    };
    window.addEventListener("auth-session-cleared", onSessionCleared);
    return () => window.removeEventListener("auth-session-cleared", onSessionCleared);
  }, []);

  const loginWithEmail = async (email: string, pass: string) => {
    const res = await authApi.login(email, pass);
    if (res.success && !res.requireOTP && res.token) {
      localStorage.setItem("auth_token", res.token);
      await hydrateBackendSession(email);
    }
    return res;
  };

  const registerWithEmail = async (name: string, email: string, pass: string) => {
    await authApi.register(name, email, pass);
  };

  const verifyEmailCode = async (email: string, code: string) => {
    const res = await authApi.verifyOTP(email, code);
    if (res.success && res.tokens?.accessToken) {
      localStorage.setItem("auth_token", res.tokens.accessToken);
      await hydrateBackendSession(email);
    } else {
      throw new Error(res.error || "Codigo invalido");
    }
  };

  const loginWithGoogle = async () => {
    setIsLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        await FirebaseAuthentication.signInWithGoogle();
        if (auth?.currentUser) {
          await syncFirebaseUserWithBackend(auth.currentUser);
        } else {
          throw new Error(GOOGLE_BACKEND_AUTH_ERROR);
        }
      } else {
        const provider = new GoogleAuthProvider();
        const credential = await signInWithPopup(auth!, provider);
        await syncFirebaseUserWithBackend(credential.user);
      }
    } catch (error) {
      console.error("Erro no login com Google:", error);
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        await FirebaseAuthentication.signOut();
      }
      if (auth) {
        await signOut(auth);
      }
      const currentUser = user;
      setBackendSessionVerified(false);
      setUser(null);
      localStorage.removeItem("alpha_spark_user_profile");
      authApi.logout(currentUser?.email);
    } catch (error) {
      console.error("Erro no logout:", error);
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
