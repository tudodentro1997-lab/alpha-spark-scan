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

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthContextValue {
  user: PublicUser | null;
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

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Mapping ──────────────────────────────────────────────────────────────────

const mapFirebaseToProfile = async (fbUser: FirebaseUser) => {
  const idToken = await fbUser.getIdToken(true);
  return {
    uid: fbUser.uid,
    email: fbUser.email || "",
    name: fbUser.displayName || "Usuário",
    photo: fbUser.photoURL || undefined,
    idToken
  };
};

const normalizeBackendUser = (raw: any, fallbackEmail = ""): PublicUser => {
  const email = raw?.email || fallbackEmail;
  return {
    id: raw?.id || raw?._id || raw?.uid || email,
    nome: raw?.nome || raw?.name || email || "Usuário",
    email,
    dataCriacao: raw?.dataCriacao || raw?.createdAt || new Date().toISOString(),
    plano: String(raw?.plano || "free").toLowerCase() as PublicUser["plano"],
    analisesHoje: Number(raw?.analisesHoje || 0),
    ultimaAnalise: raw?.ultimaAnalise || null,
    creditBalance: raw?.creditBalance,
    autoSignalsEnabled: raw?.autoSignalsEnabled,
    alphaRadarEnabled: raw?.alphaRadarEnabled,
    onboardingCompleted: raw?.onboardingCompleted,
  };
};

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(() => {
    const saved = localStorage.getItem("alpha_spark_user_profile");
    return saved ? JSON.parse(saved) : null;
  });
  const [isLoading, setIsLoading] = useState(true);
  const adminEmail = import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com';
  const isAdmin = user?.email === adminEmail;

  const refreshProfile = async () => {
    if (!user) return;
    try {
      const profile = await authApi.getMe();
      if (!profile) return;
      setUser((current) => current ? {
        ...current,
        ...normalizeBackendUser(profile, current.email),
        plano: isAdmin ? "ultra" : (profile.plano || current.plano)
      } : current);
    } catch (error) {
      console.warn("Nao foi possivel atualizar o saldo de creditos.", error);
    }
  };

  useEffect(() => {
    if (user) {
      localStorage.setItem("alpha_spark_user_profile", JSON.stringify(user));
    } else {
      localStorage.removeItem("alpha_spark_user_profile");
    }
  }, [user]);

  useEffect(() => {
    if (!auth) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        // Tenta sincronizar com o backend para obter o perfil completo e token
        try {
          const profile = await mapFirebaseToProfile(fbUser);
          const res = await authApi.googleLogin(profile);
          if (res.success) {
            const isAdmin = fbUser.email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
            const baseUser = {
              ...normalizeBackendUser(res.user, fbUser.email || ""),
              plano: isAdmin ? "ultra" : (res.user.plano || "free")
            };
            setUser(baseUser);
            // Busca o perfil completo do backend (inclui autoSignalsEnabled, creditBalance, etc.)
            try {
              const fullProfile = await authApi.getMe();
              if (fullProfile) {
                setUser((current) => current ? {
                  ...current,
                  ...normalizeBackendUser(fullProfile, current.email),
                  plano: isAdmin ? "ultra" : (fullProfile.plano || current.plano)
                } : current);
              }
            } catch (_) { /* silencioso — já temos os dados básicos */ }
          } else {
            console.warn("Falha na sincronização do backend, usando dados do Firebase.");
            const isAdmin = fbUser.email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
            setUser({
              id: fbUser.uid,
              nome: fbUser.displayName || "Usuário",
              email: fbUser.email || "",
              dataCriacao: new Date().toISOString(),
              plano: isAdmin ? "ultra" : "free",
              analisesHoje: 0,
              ultimaAnalise: null,
            });
          }
        } catch (err) {
          console.error("Erro ao sincronizar com backend:", err);
          // Fallback para dados locais se API estiver offline
          const isAdmin = fbUser.email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
          setUser({
            id: fbUser.uid,
            nome: fbUser.displayName || "Usuário",
            email: fbUser.email || "",
            dataCriacao: new Date().toISOString(),
            plano: isAdmin ? "ultra" : "free",
            analisesHoje: 0,
            ultimaAnalise: null,
          });
        }
      } else {
        setUser(null);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const loginWithEmail = async (email: string, pass: string) => {
    const res = await authApi.login(email, pass);
    if (res.success && !res.requireOTP && res.token) {
      localStorage.setItem('auth_token', res.token);
      const isAdmin = email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
      setUser({
        ...normalizeBackendUser(res.user, email),
        plano: isAdmin ? "ultra" : (res.user?.plano || "free")
      });
    }
    return res;
  };

  const registerWithEmail = async (name: string, email: string, pass: string) => {
    await authApi.register(name, email, pass);
  };

  const verifyEmailCode = async (email: string, code: string) => {
    const res = await authApi.verifyOTP(email, code);
    if (res.success && res.tokens?.accessToken) {
      localStorage.setItem('auth_token', res.tokens.accessToken);
      const isAdmin = email === (import.meta.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com');
      setUser({
        ...normalizeBackendUser(res.user, email),
        plano: isAdmin ? "ultra" : (res.user?.plano || "free")
      });
    } else {
      throw new Error(res.error || "Código inválido");
    }
  };

  const loginWithGoogle = async () => {
    setIsLoading(true);
    try {
      if (Capacitor.isNativePlatform()) {
        await FirebaseAuthentication.signInWithGoogle();
      } else {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth!, provider);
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
      setUser(null);
      localStorage.removeItem("alpha_spark_user_profile");
      authApi.logout(currentUser?.email); 
    } catch (error) {
      console.error("Erro no logout:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const value: AuthContextValue = {
    user,
    isLoading,
    isAuthenticated: !!user,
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

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    // Garante que nunca retorne undefined, mesmo que useAuth seja chamado fora do provider
    // Embora o erro lance abaixo, o tipo de retorno é forçado pelo contrato do contexto.
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
