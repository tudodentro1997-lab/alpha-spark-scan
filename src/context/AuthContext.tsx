import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getMe, logout as authLogout, hasValidSession, type PublicUser } from "@/lib/auth";

const GUEST_USER: PublicUser = {
  id: "guest-alpha-scan",
  nome: "Modo Offline",
  email: "offline@alpha-spark.scan",
  dataCriacao: new Date().toISOString(),
  plano: "premium",
  analisesHoje: 0,
  ultimaAnalise: null,
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  setUser: (user: PublicUser | null) => void;
  logout: () => void;
}

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

// ─── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(GUEST_USER);
  const [isLoading, setIsLoading] = useState(false);

  // Autenticação temporariamente desativada (Modo Bypass por erro no login)
  /*
  useEffect(() => {
    const restore = async () => {
      if (!hasValidSession()) {
        setIsLoading(false);
        return;
      }
      try {
        const me = await getMe();
        setUser(me);
      } catch {
        // Invalid session — ignore
      } finally {
        setIsLoading(false);
      }
    };
    restore();
  }, []);
  */

  const logout = () => {
    authLogout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, setUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
