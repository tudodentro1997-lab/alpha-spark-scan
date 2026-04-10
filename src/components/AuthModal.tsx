import { useState, type FormEvent } from "react";
import { register, login, validateEmail, validatePassword, validateNome } from "@/lib/auth";
import { useAuth } from "@/context/AuthContext";
import {
  Eye, EyeOff, Loader2, CheckCircle2, AlertCircle,
  Zap, Mail, Chrome, Facebook, ArrowRight, Shield,
  Star, Crown, X, LogOut, TrendingUp, Lock, Sparkles,
} from "lucide-react";

// ─── Design Tokens ────────────────────────────────────────────────────────────
const BG       = "#080c14";
const SURFACE  = "#0e1420";
const CARD     = "#141c2e";
const BORDER   = "#1e2d47";
const TEXT     = "#e2e8f0";
const MUTED    = "#64748b";
const BLUE     = "#3b82f6";
const PURPLE   = "#8b5cf6";
const SUCCESS  = "#10b981";
const ERROR    = "#ef4444";
const GOLD     = "#f59e0b";

// ─── Shared helpers ───────────────────────────────────────────────────────────

function GradientText({ children }: { children: string }) {
  return (
    <span style={{ background: "linear-gradient(135deg, #3b82f6, #a78bfa, #ec4899)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
      {children}
    </span>
  );
}

function InputField({
  label, type = "text", value, onChange, error, placeholder, autoComplete, rightAdorn,
}: {
  label: string; type?: string; value: string; onChange: (v: string) => void;
  error?: string | null; placeholder?: string; autoComplete?: string; rightAdorn?: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: "14px" }}>
      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: TEXT, marginBottom: "6px", letterSpacing: "0.3px" }}>{label}</label>
      <div style={{ position: "relative" }}>
        <input
          type={type} value={value} onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder} autoComplete={autoComplete}
          style={{
            width: "100%", boxSizing: "border-box",
            background: "rgba(255,255,255,0.04)", border: `1px solid ${error ? ERROR : BORDER}`,
            borderRadius: "10px", padding: "11px 14px", color: TEXT, fontSize: "14px",
            outline: "none", transition: "all 0.2s", paddingRight: rightAdorn ? "44px" : "14px",
            fontFamily: "'Inter', sans-serif",
          }}
          onFocus={(e) => { e.target.style.borderColor = BLUE; e.target.style.boxShadow = `0 0 0 3px ${BLUE}20`; }}
          onBlur={(e) => { e.target.style.borderColor = error ? ERROR : BORDER; e.target.style.boxShadow = "none"; }}
        />
        {rightAdorn && (
          <div style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)" }}>{rightAdorn}</div>
        )}
      </div>
      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: "5px", marginTop: "5px" }}>
          <AlertCircle size={11} color={ERROR} />
          <span style={{ fontSize: "11px", color: ERROR }}>{error}</span>
        </div>
      )}
    </div>
  );
}

function EyeBtn({ show, toggle }: { show: boolean; toggle: () => void }) {
  return (
    <button type="button" onClick={toggle} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 0, display: "flex" }}>
      {show ? <EyeOff size={15} /> : <Eye size={15} />}
    </button>
  );
}

function SubmitBtn({ isLoading, children }: { isLoading: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={isLoading} style={{
      width: "100%", padding: "13px", borderRadius: "10px",
      background: isLoading ? "#1e2d47" : "linear-gradient(135deg, #3b82f6, #8b5cf6)",
      border: "none", cursor: isLoading ? "not-allowed" : "pointer",
      color: "white", fontWeight: 700, fontSize: "14px", letterSpacing: "0.2px",
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      transition: "opacity 0.2s", boxShadow: isLoading ? "none" : "0 4px 20px rgba(59,130,246,0.35)",
    }}
    onMouseEnter={(e) => !isLoading && (e.currentTarget.style.opacity = "0.9")}
    onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}>
      {isLoading ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Aguarde...</> : children}
    </button>
  );
}

function SocialBtn({ icon, label, onClick, color }: { icon: React.ReactNode; label: string; onClick: () => void; color: string }) {
  return (
    <button type="button" onClick={onClick} style={{
      flex: 1, padding: "11px 8px", borderRadius: "10px",
      background: "rgba(255,255,255,0.04)", border: `1px solid ${BORDER}`,
      cursor: "pointer", color: TEXT, fontWeight: 600, fontSize: "13px",
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      transition: "all 0.2s",
    }}
    onMouseEnter={(e) => { e.currentTarget.style.borderColor = color; e.currentTarget.style.background = `${color}12`; }}
    onMouseLeave={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.background = "rgba(255,255,255,0.04)"; }}>
      <span style={{ color }}>{icon}</span> {label}
    </button>
  );
}

function Divider() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "18px 0" }}>
      <div style={{ flex: 1, height: "1px", background: BORDER }} />
      <span style={{ fontSize: "11px", color: MUTED, letterSpacing: "0.5px" }}>OU</span>
      <div style={{ flex: 1, height: "1px", background: BORDER }} />
    </div>
  );
}

// ─── Social Login Toast ───────────────────────────────────────────────────────

function SocialComingSoon({ provider, onClose }: { provider: string; onClose: () => void }) {
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center",
      background: "rgba(0,0,0,0.7)", backdropFilter: "blur(6px)",
    }}>
      <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "14px", padding: "28px 32px", maxWidth: "340px", width: "90%", textAlign: "center" }}>
        <div style={{ width: "48px", height: "48px", borderRadius: "50%", background: "linear-gradient(135deg, #f59e0b20, #f59e0b40)", border: "1px solid #f59e0b", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
          <Sparkles size={22} color={GOLD} />
        </div>
        <h3 style={{ margin: "0 0 8px", color: TEXT, fontSize: "16px", fontWeight: 700 }}>Login via {provider}</h3>
        <p style={{ margin: "0 0 20px", color: MUTED, fontSize: "13px", lineHeight: 1.6 }}>
          Login social estará disponível na próxima versão. Use email e senha por enquanto.
        </p>
        <button onClick={onClose} style={{ padding: "10px 24px", borderRadius: "8px", background: "linear-gradient(135deg, #3b82f6, #8b5cf6)", border: "none", cursor: "pointer", color: "white", fontWeight: 600 }}>
          Entendido
        </button>
      </div>
    </div>
  );
}

// ─── Login Form ───────────────────────────────────────────────────────────────

function LoginForm({ onSwitch }: { onSwitch: () => void }) {
  const { setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [socialPopup, setSocialPopup] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const eErr = validateEmail(email); if (eErr) errs.email = eErr;
    if (!password) errs.password = "Senha é obrigatória";
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({}); setGlobalError(""); setIsLoading(true);
    try {
      const result = await login(email, password);
      if (!result.success) { setGlobalError(result.error!); return; }
      setDone(true);
      setTimeout(() => { setUser(result.user!); }, 900);
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "30px 0" }}>
      <CheckCircle2 size={52} color={SUCCESS} style={{ marginBottom: "14px" }} />
      <h3 style={{ margin: "0 0 6px", color: TEXT, fontSize: "18px", fontWeight: 700 }}>Bem-vindo de volta!</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Carregando seu painel...</p>
    </div>
  );

  return (
    <>
      {socialPopup && <SocialComingSoon provider={socialPopup} onClose={() => setSocialPopup(null)} />}
      <div style={{ display: "flex", gap: "10px", marginBottom: "4px" }}>
        <SocialBtn icon={<Chrome size={17} />} label="Google" onClick={() => setSocialPopup("Google")} color="#ea4335" />
        <SocialBtn icon={<Facebook size={17} />} label="Facebook" onClick={() => setSocialPopup("Facebook")} color="#1877f2" />
      </div>
      <Divider />
      <form onSubmit={handleSubmit} noValidate>
        <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
        <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder="Sua senha" autoComplete="current-password" rightAdorn={<EyeBtn show={showPw} toggle={() => setShowPw(v => !v)} />} />

        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}

        <SubmitBtn isLoading={isLoading}>
          Entrar <ArrowRight size={15} />
        </SubmitBtn>
      </form>

      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        Não tem conta?{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          Criar conta grátis
        </button>
      </p>
    </>
  );
}

// ─── Register Form ────────────────────────────────────────────────────────────

function RegisterForm({ onSwitch }: { onSwitch: () => void }) {
  const { setUser } = useAuth();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showCf, setShowCf] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [socialPopup, setSocialPopup] = useState<string | null>(null);

  const validate = () => {
    const errs: Record<string, string> = {};
    const nErr = validateNome(nome); if (nErr) errs.nome = nErr;
    const eErr = validateEmail(email); if (eErr) errs.email = eErr;
    const pErr = validatePassword(password); if (pErr) errs.password = pErr;
    if (!confirm) errs.confirm = "Confirme sua senha";
    else if (confirm !== password) errs.confirm = "As senhas não coincidem";
    return errs;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({}); setGlobalError(""); setIsLoading(true);
    try {
      const result = await register(nome, email, password);
      if (!result.success) { setGlobalError(result.error!); return; }
      setDone(true);
      setTimeout(() => { setUser(result.user!); }, 1200);
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "30px 0" }}>
      <CheckCircle2 size={52} color={SUCCESS} style={{ marginBottom: "14px" }} />
      <h3 style={{ margin: "0 0 6px", color: TEXT, fontSize: "18px", fontWeight: 700 }}>Conta criada! 🎉</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Bem-vindo ao Alpha Spark, {nome}!</p>
    </div>
  );

  return (
    <>
      {socialPopup && <SocialComingSoon provider={socialPopup} onClose={() => setSocialPopup(null)} />}
      <div style={{ display: "flex", gap: "10px", marginBottom: "4px" }}>
        <SocialBtn icon={<Chrome size={17} />} label="Google" onClick={() => setSocialPopup("Google")} color="#ea4335" />
        <SocialBtn icon={<Facebook size={17} />} label="Facebook" onClick={() => setSocialPopup("Facebook")} color="#1877f2" />
      </div>
      <Divider />
      <form onSubmit={handleSubmit} noValidate>
        <InputField label="Nome" value={nome} onChange={setNome} error={errors.nome} placeholder="Seu nome" autoComplete="name" />
        <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
        <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder="Mínimo 6 caracteres" autoComplete="new-password" rightAdorn={<EyeBtn show={showPw} toggle={() => setShowPw(v => !v)} />} />
        <InputField label="Confirmar Senha" type={showCf ? "text" : "password"} value={confirm} onChange={setConfirm} error={errors.confirm} placeholder="Repita sua senha" autoComplete="new-password" rightAdorn={<EyeBtn show={showCf} toggle={() => setShowCf(v => !v)} />} />

        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}
        <SubmitBtn isLoading={isLoading}>
          Criar conta grátis <ArrowRight size={15} />
        </SubmitBtn>
      </form>

      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        Já tem conta?{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          Fazer login
        </button>
      </p>
    </>
  );
}

// ─── Auth Screen (full-page gate) ─────────────────────────────────────────────

interface AuthModalProps {
  defaultMode?: "login" | "register";
  onClose?: () => void;
}

export function AuthModal({ defaultMode = "login", onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(defaultMode);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999, fontFamily: "'Inter', sans-serif",
      background: BG,
      backgroundImage: "radial-gradient(ellipse at 15% 50%, rgba(59,130,246,0.08) 0%, transparent 55%), radial-gradient(ellipse at 85% 20%, rgba(139,92,246,0.08) 0%, transparent 55%)",
      display: "flex", flexDirection: "row", minHeight: "100vh",
    }}>

      {/* ── Left Panel: Branding ─────────────────────────────────────────── */}
      <div style={{
        flex: 1, display: "none", flexDirection: "column", justifyContent: "center", padding: "60px",
        background: "linear-gradient(135deg, #0f172a 0%, #0c1220 100%)",
        borderRight: "1px solid rgba(255,255,255,0.05)",
      }}
      className="auth-left-panel">
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "60px" }}>
          <div style={{ width: "44px", height: "44px", borderRadius: "12px", background: "linear-gradient(135deg, #3b82f6, #8b5cf6)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 24px rgba(59,130,246,0.3)" }}>
            <Zap size={22} color="white" />
          </div>
          <span style={{ fontSize: "20px", fontWeight: 800, color: TEXT, letterSpacing: "-0.5px" }}>Alpha Spark Scan</span>
        </div>

        <h2 style={{ margin: "0 0 16px", fontSize: "36px", fontWeight: 800, color: TEXT, lineHeight: 1.2 }}>
          Análise técnica<br />
          <GradientText>profissional</GradientText> de<br />
          criptomoedas
        </h2>
        <p style={{ margin: "0 0 48px", fontSize: "16px", color: MUTED, lineHeight: 1.7 }}>
          Cérebro IA, indicadores avançados, análise fundamental e muito mais — tudo em uma plataforma.
        </p>

        {/* Features */}
        {[
          { icon: <TrendingUp size={16} />, text: "Sinais técnicos em tempo real" },
          { icon: <Shield size={16} />, text: "Score de risco fundamental" },
          { icon: <Sparkles size={16} />, text: "Cérebro IA unificado com análise de imagem" },
          { icon: <Lock size={16} />, text: "Seguro e privado — dados locais" },
        ].map((f) => (
          <div key={f.text} style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
            <div style={{ width: "30px", height: "30px", borderRadius: "8px", background: "rgba(59,130,246,0.12)", border: "1px solid rgba(59,130,246,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: BLUE, flexShrink: 0 }}>
              {f.icon}
            </div>
            <span style={{ fontSize: "14px", color: "#94a3b8" }}>{f.text}</span>
          </div>
        ))}
      </div>

      {/* ── Right Panel: Form ─────────────────────────────────────────────── */}
      <div style={{
        width: "100%", maxWidth: "480px", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", padding: "32px 24px", margin: "0 auto",
      }}>
        {/* Mobile Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "32px" }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "11px", background: "linear-gradient(135deg, #3b82f6, #8b5cf6)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 20px rgba(59,130,246,0.3)" }}>
            <Zap size={20} color="white" />
          </div>
          <span style={{ fontSize: "18px", fontWeight: 800, color: TEXT }}>Alpha Spark Scan</span>
        </div>

        {/* Card */}
        <div style={{
          width: "100%", background: CARD, border: `1px solid ${BORDER}`,
          borderRadius: "18px", padding: "32px",
          boxShadow: "0 24px 80px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.02)",
        }}>
          {/* Tabs */}
          <div style={{ display: "flex", background: "rgba(255,255,255,0.04)", borderRadius: "10px", padding: "4px", marginBottom: "24px" }}>
            {(["login", "register"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setMode(tab)} style={{
                flex: 1, padding: "9px", borderRadius: "8px", border: "none",
                background: mode === tab ? "linear-gradient(135deg, rgba(59,130,246,0.3), rgba(139,92,246,0.3))" : "transparent",
                color: mode === tab ? TEXT : MUTED, fontSize: "13px", fontWeight: 600, cursor: "pointer",
                transition: "all 0.2s", fontFamily: "'Inter', sans-serif",
                boxShadow: mode === tab ? "0 2px 8px rgba(0,0,0,0.3)" : "none",
              }}>
                {tab === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

          <h3 style={{ margin: "0 0 6px", fontSize: "18px", fontWeight: 700, color: TEXT }}>
            {mode === "login" ? "Bem-vindo de volta" : "Comece agora"}
          </h3>
          <p style={{ margin: "0 0 20px", fontSize: "13px", color: MUTED }}>
            {mode === "login" ? "Acesse sua conta para continuar" : "Crie sua conta gratuita em segundos"}
          </p>

          {mode === "login"
            ? <LoginForm onSwitch={() => setMode("register")} />
            : <RegisterForm onSwitch={() => setMode("login")} />}
        </div>

        {/* Free plan badge */}
        <div style={{ marginTop: "20px", display: "flex", alignItems: "center", gap: "8px", padding: "8px 16px", background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)", borderRadius: "20px" }}>
          <Star size={13} color={BLUE} />
          <span style={{ fontSize: "12px", color: BLUE }}>Plano Free incluído · Upgrade disponível</span>
        </div>

        <p style={{ marginTop: "16px", fontSize: "11px", color: "#334155", textAlign: "center" }}>
          Dados armazenados com segurança · Sem cartão necessário
        </p>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (min-width: 900px) { .auth-left-panel { display: flex !important; } }
        input { font-family: 'Inter', sans-serif; }
        input::placeholder { color: #334155; }
      `}</style>
    </div>
  );
}

// ─── Plan Badge (for header) ──────────────────────────────────────────────────

export function PlanBadge({ plano }: { plano: "free" | "premium" | "admin" }) {
  if (plano === "admin") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, letterSpacing: "0.5px", padding: "2px 8px", borderRadius: "20px", background: "rgba(239,68,68,0.15)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)" }}>
      <Shield size={10} /> ADMIN
    </span>
  );
  if (plano === "premium") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, letterSpacing: "0.5px", padding: "2px 8px", borderRadius: "20px", background: "rgba(245,158,11,0.15)", color: GOLD, border: "1px solid rgba(245,158,11,0.3)" }}>
      <Crown size={10} /> PREMIUM
    </span>
  );
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, letterSpacing: "0.5px", padding: "2px 8px", borderRadius: "20px", background: "rgba(100,116,139,0.15)", color: MUTED, border: "1px solid rgba(100,116,139,0.2)" }}>
      FREE
    </span>
  );
}

// ─── Upgrade Modal ────────────────────────────────────────────────────────────

export function UpgradeModal({ onClose }: { onClose: () => void }) {
  const [simulating, setSimulating] = useState(false);
  const [done, setDone] = useState(false);
  const { user, setUser } = useAuth();

  const handleUpgrade = () => {
    setSimulating(true);
    setTimeout(() => {
      // Simula upgrade no localStorage
      const users = JSON.parse(localStorage.getItem("alpha_spark_users") ?? "[]");
      const updated = users.map((u: { id: string; plano: string }) => u.id === user?.id ? { ...u, plano: "premium" } : u);
      localStorage.setItem("alpha_spark_users", JSON.stringify(updated));
      if (user) setUser({ ...user, plano: "premium" });
      setSimulating(false);
      setDone(true);
    }, 2000);
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)", padding: "16px", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "20px", padding: "36px 32px", maxWidth: "420px", width: "100%", position: "relative", boxShadow: "0 32px 80px rgba(0,0,0,0.6)" }}>
        <button onClick={onClose} style={{ position: "absolute", top: "16px", right: "16px", background: "none", border: "none", cursor: "pointer", color: MUTED }}>
          <X size={18} />
        </button>

        {done ? (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <Crown size={52} color={GOLD} style={{ marginBottom: "14px" }} />
            <h3 style={{ margin: "0 0 8px", color: TEXT, fontSize: "20px", fontWeight: 800 }}>Upgrade realizado! 🎉</h3>
            <p style={{ margin: "0 0 20px", color: MUTED }}>Bem-vindo ao plano Premium. Todos os limites foram removidos.</p>
            <button onClick={onClose} style={{ padding: "12px 32px", borderRadius: "10px", background: `linear-gradient(135deg, ${GOLD}, #f97316)`, border: "none", cursor: "pointer", color: "white", fontWeight: 700, fontSize: "14px" }}>
              Continuar →
            </button>
          </div>
        ) : (
          <>
            <div style={{ textAlign: "center", marginBottom: "28px" }}>
              <div style={{ width: "56px", height: "56px", borderRadius: "50%", background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.3)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
                <Crown size={26} color={GOLD} />
              </div>
              <h3 style={{ margin: "0 0 8px", color: TEXT, fontSize: "20px", fontWeight: 800 }}>Upgrade para Premium</h3>
              <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Libere análises ilimitadas e recursos avançados</p>
            </div>

            {/* Plan comparison */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "24px" }}>
              {[
                { plan: "Free", color: MUTED, features: ["10 análises/dia", "Mercado Ativo", "Notícias", "Cérebro IA"] },
                { plan: "Premium", color: GOLD, features: ["Análises ilimitadas", "Análise Fundamental", "ICO Scanner", "Suporte prioritário"] },
              ].map((p) => (
                <div key={p.plan} style={{ padding: "14px", background: "rgba(255,255,255,0.03)", border: `1px solid ${p.color}30`, borderRadius: "12px" }}>
                  <p style={{ margin: "0 0 10px", fontSize: "12px", fontWeight: 700, color: p.color }}>{p.plan}</p>
                  {p.features.map((f) => (
                    <div key={f} style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" }}>
                      <CheckCircle2 size={10} color={p.color} />
                      <span style={{ fontSize: "11px", color: MUTED }}>{f}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div style={{ padding: "12px 16px", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: "10px", marginBottom: "20px", textAlign: "center" }}>
              <span style={{ fontSize: "11px", color: GOLD }}>⚠ Modo demo — integração com Stripe/Pix em breve</span>
            </div>

            <button onClick={handleUpgrade} disabled={simulating} style={{
              width: "100%", padding: "14px", borderRadius: "10px",
              background: simulating ? "#1e2d47" : `linear-gradient(135deg, ${GOLD}, #f97316)`,
              border: "none", cursor: simulating ? "not-allowed" : "pointer",
              color: "white", fontWeight: 700, fontSize: "14px",
              display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
              boxShadow: simulating ? "none" : "0 4px 20px rgba(245,158,11,0.3)",
            }}>
              {simulating ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Processando...</> : <><Crown size={16} /> Fazer Upgrade (Demo)</>}
            </button>
          </>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── LoginWall (inline protected) ────────────────────────────────────────────

export function LoginWall({ feature }: { feature: string }) {
  const [mode, setMode] = useState<"login" | "register">("login");

  return (
    <div style={{ padding: "40px 16px", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: "420px", margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <div style={{ width: "52px", height: "52px", borderRadius: "14px", background: "linear-gradient(135deg, #3b82f6, #8b5cf6)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", boxShadow: "0 8px 24px rgba(59,130,246,0.3)" }}>
            <Lock size={22} color="white" />
          </div>
          <h3 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 800, color: TEXT }}>Acesso restrito</h3>
          <p style={{ margin: 0, fontSize: "13px", color: MUTED, lineHeight: 1.6 }}>
            <strong style={{ color: BLUE }}>{feature}</strong> requer login. Crie sua conta grátis.
          </p>
        </div>
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px", padding: "28px" }}>
          <div style={{ display: "flex", background: "rgba(255,255,255,0.04)", borderRadius: "10px", padding: "4px", marginBottom: "20px" }}>
            {(["login", "register"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setMode(tab)} style={{
                flex: 1, padding: "8px", borderRadius: "8px", border: "none",
                background: mode === tab ? "rgba(59,130,246,0.2)" : "transparent",
                color: mode === tab ? TEXT : MUTED, fontSize: "12px", fontWeight: 600,
                cursor: "pointer", transition: "all 0.2s", fontFamily: "'Inter', sans-serif",
              }}>
                {tab === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>
          {mode === "login"
            ? <LoginForm onSwitch={() => setMode("register")} />
            : <RegisterForm onSwitch={() => setMode("login")} />}
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } input::placeholder { color: #334155; }`}</style>
    </div>
  );
}
