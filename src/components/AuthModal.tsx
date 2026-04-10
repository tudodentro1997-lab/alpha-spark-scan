import { useState, type FormEvent } from "react";
import { register, login, validateEmail, validatePassword, validateNome } from "@/lib/auth";
import { useAuth } from "@/context/AuthContext";
import { Eye, EyeOff, Brain, Loader2, X, CheckCircle2, AlertCircle, Zap } from "lucide-react";

// ─── Design tokens ────────────────────────────────────────────────────────────

const BG = "#0d1117";
const CARD = "#161b22";
const BORDER = "#21262d";
const TEXT = "#c9d1d9";
const MUTED = "#6e7681";
const BLUE = "#4a90e2";
const SUCCESS = "#26a69a";
const ERROR = "#ef5350";

// ─── Shared UI ────────────────────────────────────────────────────────────────

interface InputFieldProps {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  placeholder?: string;
  autoComplete?: string;
  rightAdornment?: React.ReactNode;
}

function InputField({ label, type = "text", value, onChange, error, placeholder, autoComplete, rightAdornment }: InputFieldProps) {
  return (
    <div style={{ marginBottom: "16px" }}>
      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: TEXT, marginBottom: "6px" }}>{label}</label>
      <div style={{ position: "relative" }}>
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          style={{
            width: "100%", boxSizing: "border-box",
            background: BG, border: `1px solid ${error ? ERROR : BORDER}`,
            borderRadius: "8px", padding: "11px 14px", color: TEXT, fontSize: "14px",
            outline: "none", transition: "border-color 0.2s",
            paddingRight: rightAdornment ? "44px" : "14px",
          }}
          onFocus={(e) => !error && (e.target.style.borderColor = BLUE)}
          onBlur={(e) => !error && (e.target.style.borderColor = BORDER)}
        />
        {rightAdornment && (
          <div style={{ position: "absolute", right: "12px", top: "50%", transform: "translateY(-50%)" }}>
            {rightAdornment}
          </div>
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

function EyeButton({ show, toggle }: { show: boolean; toggle: () => void }) {
  return (
    <button type="button" onClick={toggle} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 0, display: "flex" }}>
      {show ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );
}

// ─── Header ───────────────────────────────────────────────────────────────────

function AuthHeader() {
  return (
    <div style={{ textAlign: "center", marginBottom: "28px" }}>
      <div style={{ width: "52px", height: "52px", borderRadius: "14px", background: "linear-gradient(135deg, #1f6feb, #7c3aed)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
        <Zap size={24} color="white" />
      </div>
      <h1 style={{ margin: "0 0 4px", fontSize: "22px", fontWeight: 800, color: "#e6edf3" }}>Alpha Spark Scan</h1>
      <p style={{ margin: 0, fontSize: "13px", color: MUTED }}>Análise Técnica Avançada de Criptomoedas</p>
    </div>
  );
}

// ─── Register Form ────────────────────────────────────────────────────────────

function RegisterForm({ onSuccess, onSwitch }: { onSuccess: () => void; onSwitch: () => void }) {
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
      setTimeout(() => { setUser(result.user!); onSuccess(); }, 1200);
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "20px 0" }}>
      <CheckCircle2 size={48} color={SUCCESS} style={{ marginBottom: "12px" }} />
      <h3 style={{ margin: "0 0 6px", color: "#e6edf3" }}>Conta criada!</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Bem-vindo ao Alpha Spark, {nome}!</p>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <InputField label="Nome" value={nome} onChange={setNome} error={errors.nome} placeholder="Seu nome completo" autoComplete="name" />
      <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
      <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder="Mínimo 6 caracteres" autoComplete="new-password" rightAdornment={<EyeButton show={showPw} toggle={() => setShowPw((v) => !v)} />} />
      <InputField label="Confirmar Senha" type={showCf ? "text" : "password"} value={confirm} onChange={setConfirm} error={errors.confirm} placeholder="Repita sua senha" autoComplete="new-password" rightAdornment={<EyeButton show={showCf} toggle={() => setShowCf((v) => !v)} />} />

      {globalError && (
        <div style={{ padding: "10px 14px", background: `${ERROR}15`, border: `1px solid ${ERROR}40`, borderRadius: "8px", marginBottom: "16px", display: "flex", gap: "8px", alignItems: "center" }}>
          <AlertCircle size={14} color={ERROR} />
          <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
        </div>
      )}

      <button type="submit" disabled={isLoading} style={{
        width: "100%", padding: "13px", borderRadius: "8px",
        background: isLoading ? BORDER : "linear-gradient(135deg, #1f6feb, #7c3aed)",
        border: "none", cursor: isLoading ? "not-allowed" : "pointer",
        color: "white", fontWeight: 700, fontSize: "14px",
        display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      }}>
        {isLoading ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Criando conta...</> : "Criar conta grátis"}
      </button>

      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        Já tem conta?{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          Fazer login
        </button>
      </p>
    </form>
  );
}

// ─── Login Form ───────────────────────────────────────────────────────────────

function LoginForm({ onSuccess, onSwitch }: { onSuccess: () => void; onSwitch: () => void }) {
  const { setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);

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
      setTimeout(() => { setUser(result.user!); onSuccess(); }, 900);
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "20px 0" }}>
      <CheckCircle2 size={48} color={SUCCESS} style={{ marginBottom: "12px" }} />
      <h3 style={{ margin: "0 0 6px", color: "#e6edf3" }}>Login realizado!</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Carregando seu painel...</p>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
      <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder="Sua senha" autoComplete="current-password" rightAdornment={<EyeButton show={showPw} toggle={() => setShowPw((v) => !v)} />} />

      {globalError && (
        <div style={{ padding: "10px 14px", background: `${ERROR}15`, border: `1px solid ${ERROR}40`, borderRadius: "8px", marginBottom: "16px", display: "flex", gap: "8px", alignItems: "center" }}>
          <AlertCircle size={14} color={ERROR} />
          <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
        </div>
      )}

      <button type="submit" disabled={isLoading} style={{
        width: "100%", padding: "13px", borderRadius: "8px",
        background: isLoading ? BORDER : "linear-gradient(135deg, #1f6feb, #7c3aed)",
        border: "none", cursor: isLoading ? "not-allowed" : "pointer",
        color: "white", fontWeight: 700, fontSize: "14px",
        display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      }}>
        {isLoading ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Entrando...</> : "Entrar"}
      </button>

      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        Não tem conta?{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          Cadastre-se grátis
        </button>
      </p>
    </form>
  );
}

// ─── Auth Modal (full-page overlay) ──────────────────────────────────────────

interface AuthModalProps {
  defaultMode?: "login" | "register";
  onClose?: () => void;          // optional: if null, modal is not dismissable
}

export function AuthModal({ defaultMode = "login", onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(defaultMode);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999,
      background: "rgba(0,0,0,0.85)", backdropFilter: "blur(8px)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "16px",
    }}>
      <div style={{
        background: CARD, border: `1px solid ${BORDER}`,
        borderRadius: "16px", width: "100%", maxWidth: "400px",
        padding: "32px", position: "relative",
        boxShadow: "0 24px 80px rgba(0,0,0,0.6)",
      }}>
        {onClose && (
          <button onClick={onClose} style={{ position: "absolute", top: "16px", right: "16px", background: "none", border: "none", cursor: "pointer", color: MUTED }}>
            <X size={18} />
          </button>
        )}

        <AuthHeader />

        {/* Plan info */}
        <div style={{ padding: "10px 14px", background: "#1f6feb10", border: "1px solid #1f6feb30", borderRadius: "8px", marginBottom: "24px", display: "flex", alignItems: "center", gap: "8px" }}>
          <Brain size={14} color={BLUE} />
          <span style={{ fontSize: "11px", color: BLUE }}>Plano Free · 10 análises/dia · Cérebro IA incluído</span>
        </div>

        {mode === "login"
          ? <LoginForm onSuccess={() => {}} onSwitch={() => setMode("register")} />
          : <RegisterForm onSuccess={() => {}} onSwitch={() => setMode("login")} />}

        <p style={{ textAlign: "center", fontSize: "10px", color: "#444c56", marginTop: "20px", lineHeight: 1.5 }}>
          Ao continuar você concorda com os Termos de Uso. Dados armazenados localmente com segurança.
        </p>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } } input { font-family: 'Inter', sans-serif; } input::placeholder { color: #444c56; }`}</style>
    </div>
  );
}

// ─── Inline login wall (for protected sections) ───────────────────────────────

export function LoginWall({ feature }: { feature: string }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const { setUser } = useAuth();

  return (
    <div style={{ padding: "40px 16px", textAlign: "center", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: "380px", margin: "0 auto" }}>
        <div style={{ width: "52px", height: "52px", borderRadius: "14px", background: "linear-gradient(135deg, #1f6feb, #7c3aed)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
          <Brain size={24} color="white" />
        </div>
        <h3 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 800, color: "#e6edf3" }}>Acesso necessário</h3>
        <p style={{ margin: "0 0 24px", fontSize: "13px", color: MUTED, lineHeight: 1.6 }}>
          <strong style={{ color: BLUE }}>{feature}</strong> requer login. Crie sua conta gratuita em segundos.
        </p>
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "12px", padding: "24px" }}>
          {mode === "login"
            ? <LoginForm onSuccess={() => {}} onSwitch={() => setMode("register")} />
            : <RegisterForm onSuccess={() => {}} onSwitch={() => setMode("login")} />}
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } input::placeholder { color: #444c56; }`}</style>
    </div>
  );
}
