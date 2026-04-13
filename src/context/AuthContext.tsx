import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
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
  setUser: (user: PublicUser | null) => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Mapping ──────────────────────────────────────────────────────────────────

const mapFirebaseToProfile = (fbUser: FirebaseUser) => ({
  email: fbUser.email || "",
  name: fbUser.displayName || "Usuário",
  photo: fbUser.photoURL || undefined
});

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!auth) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        // Tenta sincronizar com o backend para obter o perfil completo e token
        try {
          const res = await authApi.googleLogin(mapFirebaseToProfile(fbUser));
          if (res.success) {
            setUser(res.user);
          } else {
            console.warn("Falha na sincronização do backend, usando dados do Firebase.");
            setUser({
              id: fbUser.uid,
              nome: fbUser.displayName || "Usuário",
              email: fbUser.email || "",
              dataCriacao: new Date().toISOString(),
              plano: "premium",
              analisesHoje: 0,
              ultimaAnalise: null,
            });
          }
        } catch (err) {
          console.error("Erro ao sincronizar com backend:", err);
          // Fallback para dados locais se API estiver offline
          setUser({
            id: fbUser.uid,
            nome: fbUser.displayName || "Usuário",
            email: fbUser.email || "",
            dataCriacao: new Date().toISOString(),
            plano: "premium",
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
      authApi.logout(); // Limpa tokens locais
      setUser(null);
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
    setUser,
    loginWithGoogle,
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
