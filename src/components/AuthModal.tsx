import { useState, useEffect, type FormEvent } from "react";
import { validateEmail, validatePassword, validateNome } from "@/lib/auth";
import { useAuth } from "@/context/AuthContext";
import { IS_GOOGLE_CONFIGURED, IS_FACEBOOK_CONFIGURED, GOOGLE_CLIENT_ID, FACEBOOK_APP_ID } from "@/lib/auth-config";
import {
  Eye, EyeOff, Loader2, CheckCircle2, AlertCircle,
  Zap, Chrome, Facebook, ArrowRight, Shield,
  Star, Crown, X, TrendingUp, Lock, Sparkles, Settings,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

// â”€â”€â”€ Design Tokens â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const BG     = "#05070B";
const CARD   = "#0B1118";
const BORDER = "#1C2734";
const TEXT   = "#F5F7FA";
const MUTED  = "#92A2B5";
const BLUE   = "#0088FF";
const SUCCESS = "#22C55E";
const ERROR  = "#EF4444";
const GOLD   = "#D4AF37";

const AndrosLogo = ({ className = "w-6 h-6" }: { className?: string }) => (
  <svg viewBox="0 0 100 100" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="logo-gold" x1="50" y1="35" x2="50" y2="75" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFE57F" />
        <stop offset="40%" stopColor="#D4AF37" />
        <stop offset="100%" stopColor="#8C6D0F" />
      </linearGradient>
      <linearGradient id="logo-silver" x1="50" y1="15" x2="50" y2="75" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="35%" stopColor="#BFC5CE" />
        <stop offset="100%" stopColor="#4A525E" />
      </linearGradient>
    </defs>
    <path d="M47,15 L18,72 L36,72 L46,62 L38,62 L48,32 Z" fill="url(#logo-silver)" />
    <path d="M52,22 L82,72 L62,72 L54,62 L62,62 L52,42 Z" fill="url(#logo-silver)" />
    <path d="M50,35 L54,72 L46,72 Z" fill="url(#logo-gold)" />
  </svg>
);

// â”€â”€â”€ Social User creation helper (no password needed) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// â”€â”€â”€ Facebook SDK Loader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

declare global {
  interface Window {
    FB: {
      init: (options: { appId: string; cookie: boolean; xfbml: boolean; version: string }) => void;
      login: (callback: (response: { authResponse: { accessToken: string } | null; status: string }) => void, options: { scope: string }) => void;
      api: (path: string, callback: (response: { name: string; email: string; id: string; picture?: { data: { url: string } } }) => void) => void;
    };
    fbAsyncInit: () => void;
    google: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (res: { credential: string }) => void; auto_select?: boolean; cancel_on_tap_outside?: boolean }) => void;
          renderButton: (element: HTMLElement, config: { theme: string; size: string; width: string; text: string }) => void;
          prompt: () => void;
        };
      };
    };
  }
}

function loadFacebookSDK(): Promise<void> {
  return new Promise((resolve) => {
    if (document.getElementById("facebook-jssdk")) { resolve(); return; }
    window.fbAsyncInit = function () {
      window.FB.init({ appId: FACEBOOK_APP_ID, cookie: true, xfbml: true, version: "v18.0" });
      resolve();
    };
    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    document.head.appendChild(script);
  });
}

function loadGoogleSDK(): Promise<void> {
  return new Promise((resolve) => {
    if (document.getElementById("google-gsi")) { resolve(); return; }
    const script = document.createElement("script");
    script.id = "google-gsi";
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => resolve();
    document.head.appendChild(script);
  });
}

// â”€â”€â”€ Shared UI â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
      <label style={{ display: "block", fontSize: "12px", fontWeight: 600, color: TEXT, marginBottom: "6px" }}>{label}</label>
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
  const { t } = useI18n();
  return (
    <button type="submit" disabled={isLoading} style={{
      width: "100%", padding: "13px", borderRadius: "10px",
      background: isLoading ? "#1e2d47" : "linear-gradient(135deg, #3b82f6, #8b5cf6)",
      border: "none", cursor: isLoading ? "not-allowed" : "pointer",
      color: "white", fontWeight: 700, fontSize: "14px",
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      boxShadow: isLoading ? "none" : "0 4px 20px rgba(59,130,246,0.35)",
      fontFamily: "'Inter', sans-serif",
      transition: "opacity 0.2s",
    }}>
      {isLoading ? <><Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> {t("wait_please")}</> : children}
    </button>
  );
}

function Divider() {
  const { t } = useI18n();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "18px 0" }}>
      <div style={{ flex: 1, height: "1px", background: BORDER }} />
      <span style={{ fontSize: "11px", color: MUTED, letterSpacing: "0.5px" }}>{t("or")}</span>
      <div style={{ flex: 1, height: "1px", background: BORDER }} />
    </div>
  );
}

// â”€â”€â”€ Setup Required Banner â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function SetupBanner({ provider }: { provider: string }) {
  const { t } = useI18n();
  return (
    <div style={{ padding: "10px 14px", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: "8px", marginBottom: "12px", display: "flex", gap: "8px", alignItems: "flex-start" }}>
      <Settings size={13} color={GOLD} style={{ flexShrink: 0, marginTop: "2px" }} />
      <div>
        <p style={{ margin: "0 0 2px", fontSize: "11px", fontWeight: 700, color: GOLD }}>{t("not_configured", { provider })}</p>
        <p style={{ margin: 0, fontSize: "10px", color: MUTED }}>
          {t("configure_social_desc")}{" "}
          <a href={provider === "Google" ? "https://console.cloud.google.com/" : "https://developers.facebook.com/"} target="_blank" rel="noopener noreferrer" style={{ color: BLUE }}>
            {t("get_id")}
          </a>
        </p>
      </div>
    </div>
  );
}

// â”€â”€â”€ Google Login Button â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function GoogleLoginBtn({ onSuccess, onError }: { onSuccess: () => void; onError: (msg: string) => void }) {
  const [loading, setLoading] = useState(false);
  const { t } = useI18n();
  const { loginWithGoogle } = useAuth();

  const handleGoogle = async () => {
    setLoading(true);
    try {
      await loginWithGoogle();
      onSuccess(); 
    } catch (err) {
      onError(getUserFacingErrorMessage(err, t("google_error") || "Não foi possível entrar com Google. Tente novamente."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <button type="button" onClick={handleGoogle} disabled={loading} style={{
      flex: 1, padding: "11px 8px", borderRadius: "10px",
      background: "rgba(255,255,255,0.04)", border: `1px solid ${BORDER}`,
      cursor: loading ? "not-allowed" : "pointer", color: TEXT, fontWeight: 600, fontSize: "13px",
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      transition: "all 0.2s", fontFamily: "'Inter', sans-serif",
    }}
    onMouseEnter={(e) => { if (!loading) { e.currentTarget.style.borderColor = "#ea4335"; e.currentTarget.style.background = "#ea433512"; } }}
    onMouseLeave={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.background = "rgba(255,255,255,0.04)"; }}>
      {loading ? <Loader2 size={15} style={{ animation: "spin 0.8s linear infinite" }} /> : <Chrome size={17} color="#ea4335" />}
      Google
    </button>
  );
}

// â”€â”€â”€ Facebook Login Button â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function FacebookLoginBtn({ onError }: { onSuccess: () => void; onError: (msg: string) => void }) {
  const handleFacebook = () => {
    onError("Login com Facebook está desativado no app público. Use Google ou e-mail.");
  };

  return (
    <button type="button" onClick={handleFacebook} style={{
      flex: 1, padding: "11px 8px", borderRadius: "10px",
      background: "rgba(255,255,255,0.04)", border: `1px solid ${BORDER}`,
      cursor: "pointer", color: TEXT, fontWeight: 600, fontSize: "13px",
      display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
      transition: "all 0.2s", fontFamily: "'Inter', sans-serif",
    }}
    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#1877f2"; e.currentTarget.style.background = "#1877f212"; }}
    onMouseLeave={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.background = "rgba(255,255,255,0.04)"; }}>
      <Facebook size={17} color="#1877f2" />
      Facebook
    </button>
  );
}

// â”€â”€â”€ Social Section â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function SocialSection({ onSuccess }: { onSuccess: () => void }) {
  const [socialError, setSocialError] = useState("");
  const hasSocial = IS_GOOGLE_CONFIGURED || IS_FACEBOOK_CONFIGURED;

  return (
    <div>
      {socialError && (
        <div style={{ padding: "9px 12px", background: `${ERROR}12`, border: `1px solid ${ERROR}30`, borderRadius: "8px", marginBottom: "10px", display: "flex", gap: "7px", alignItems: "center" }}>
          <AlertCircle size={12} color={ERROR} />
          <span style={{ fontSize: "11px", color: ERROR }}>{socialError}</span>
        </div>
      )}
      {hasSocial && (
        <div style={{ display: "flex", gap: "10px", marginBottom: "4px" }}>
          <GoogleLoginBtn onSuccess={onSuccess} onError={setSocialError} />
          <FacebookLoginBtn onSuccess={onSuccess} onError={setSocialError} />
        </div>
      )}
    </div>
  );
}

// â”€â”€â”€ Login Form â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function LoginForm({ onSwitch }: { onSwitch: () => void }) {
  const { loginWithEmail, verifyEmailCode } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpPending, setOtpPending] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSocialSuccess = () => {
    setDone(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const eErr = validateEmail(email); if (eErr) errs.email = eErr;
    if (!password) errs.password = "Senha é obrigatória";
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({}); setGlobalError(""); setIsLoading(true);
    try {
      const result = await loginWithEmail(email, password);
      if (result.requireOTP) {
        setOtpPending(true);
        setGlobalError("");
        return;
      }
      setDone(true);
    } catch (error) {
      setGlobalError(getUserFacingErrorMessage(error, "Não foi possível entrar. Confira suas credenciais e tente novamente."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim()) {
      setGlobalError("Informe o código enviado ao seu e-mail.");
      return;
    }
    setGlobalError("");
    setIsLoading(true);
    try {
      await verifyEmailCode(email, otpCode.trim());
      setDone(true);
    } catch (error) {
      setGlobalError(getUserFacingErrorMessage(error, "Não foi possível confirmar o código. Confira os dados e tente novamente."));
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "30px 0" }}>
      <CheckCircle2 size={52} color={SUCCESS} style={{ marginBottom: "14px" }} />
      <h3 style={{ margin: "0 0 6px", color: TEXT, fontSize: "18px", fontWeight: 700 }}>{t("welcome_back")}</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>{t("loading_dashboard")}</p>
    </div>
  );

  return (
    <>
      <SocialSection onSuccess={handleSocialSuccess} />
      <Divider />
      {otpPending ? (
      <form onSubmit={handleOtpSubmit} noValidate>
        <InputField label="Código de verificação" value={otpCode} onChange={setOtpCode} error={errors.otp} placeholder="000000" autoComplete="one-time-code" />
        <p style={{ margin: "0 0 14px", color: MUTED, fontSize: "12px", lineHeight: 1.5 }}>
          Enviamos um código para {email}. Confirme para concluir a verificação e entrar na sua conta.
        </p>
        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}
        <SubmitBtn isLoading={isLoading}><span>Verificar código</span> <ArrowRight size={15} /></SubmitBtn>
      </form>
      ) : (
      <form onSubmit={handleSubmit} noValidate>
        <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
        <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder={t("password")} autoComplete="current-password" rightAdorn={<EyeBtn show={showPw} toggle={() => setShowPw(v => !v)} />} />

        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}
        <SubmitBtn isLoading={isLoading}><span>{t("do_login")}</span> <ArrowRight size={15} /></SubmitBtn>
      </form>
      )}
      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        {t("no_account")}{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          {t("create_free_account")}
        </button>
      </p>
    </>
  );
}

// â”€â”€â”€ Register Form â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function RegisterForm({ onSwitch }: { onSwitch: () => void }) {
  const { registerWithEmail, verifyEmailCode } = useAuth();
  const { t } = useI18n();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpPending, setOtpPending] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showCf, setShowCf] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSocialSuccess = () => {
    setDone(true);
  };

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
      await registerWithEmail(nome, email, password);
      setOtpPending(true);
    } catch (error) {
      setGlobalError(getUserFacingErrorMessage(error, "Não foi possível criar sua conta. Confira os dados e tente novamente."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim()) {
      setGlobalError("Informe o código enviado ao seu e-mail.");
      return;
    }
    setGlobalError("");
    setIsLoading(true);
    try {
      await verifyEmailCode(email, otpCode.trim());
      setDone(true);
    } catch (error) {
      setGlobalError(getUserFacingErrorMessage(error, "Não foi possível confirmar o código. Confira os dados e tente novamente."));
    } finally {
      setIsLoading(false);
    }
  };

  if (done) return (
    <div style={{ textAlign: "center", padding: "30px 0" }}>
      <CheckCircle2 size={52} color={SUCCESS} style={{ marginBottom: "14px" }} />
      <h3 style={{ margin: "0 0 6px", color: TEXT, fontSize: "18px", fontWeight: 700 }}>{t("account_created")}</h3>
      <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>{t("welcome_to_alpha")}, {nome}!</p>
    </div>
  );

  return (
    <>
      <SocialSection onSuccess={handleSocialSuccess} />
      <Divider />
      {otpPending ? (
      <form onSubmit={handleOtpSubmit} noValidate>
        <InputField label="Código de verificação" value={otpCode} onChange={setOtpCode} error={errors.otp} placeholder="000000" autoComplete="one-time-code" />
        <p style={{ margin: "0 0 14px", color: MUTED, fontSize: "12px", lineHeight: 1.5 }}>
          Enviamos um código para {email}. Confirme para ativar sua conta.
        </p>
        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}
        <SubmitBtn isLoading={isLoading}><span>Verificar código</span> <ArrowRight size={15} /></SubmitBtn>
      </form>
      ) : (
      <form onSubmit={handleSubmit} noValidate>
        <InputField label="Nome" value={nome} onChange={setNome} error={errors.nome} placeholder="Seu nome" autoComplete="name" />
        <InputField label="Email" type="email" value={email} onChange={setEmail} error={errors.email} placeholder="seu@email.com" autoComplete="email" />
        <InputField label="Senha" type={showPw ? "text" : "password"} value={password} onChange={setPassword} error={errors.password} placeholder={t("min_6_chars")} autoComplete="new-password" rightAdorn={<EyeBtn show={showPw} toggle={() => setShowPw(v => !v)} />} />
        <InputField label="Confirmar Senha" type={showCf ? "text" : "password"} value={confirm} onChange={setConfirm} error={errors.confirm} placeholder={t("repeat_password")} autoComplete="new-password" rightAdorn={<EyeBtn show={showCf} toggle={() => setShowCf(v => !v)} />} />

        {globalError && (
          <div style={{ padding: "10px 14px", background: `${ERROR}12`, border: `1px solid ${ERROR}35`, borderRadius: "8px", marginBottom: "14px", display: "flex", gap: "8px", alignItems: "center" }}>
            <AlertCircle size={14} color={ERROR} />
            <span style={{ fontSize: "12px", color: ERROR }}>{globalError}</span>
          </div>
        )}
        <SubmitBtn isLoading={isLoading}><span>{t("create_free_account")}</span> <ArrowRight size={15} /></SubmitBtn>
      </form>
      )}
      <p style={{ textAlign: "center", marginTop: "16px", fontSize: "12px", color: MUTED }}>
        {t("already_have_account")}{" "}
        <button type="button" onClick={onSwitch} style={{ background: "none", border: "none", cursor: "pointer", color: BLUE, fontWeight: 600, fontSize: "12px" }}>
          {t("do_login")}
        </button>
      </p>
    </>
  );
}

// â”€â”€â”€ Auth Modal (Full-page gate) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface AuthModalProps {
  defaultMode?: "login" | "register";
  onClose?: () => void;
}

export function AuthModal({ defaultMode = "login", onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">(defaultMode);
  const { t } = useI18n();

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999, fontFamily: "'Inter', sans-serif",
      background: BG,
      backgroundImage: "radial-gradient(ellipse at 15% 50%, rgba(59,130,246,0.07) 0%, transparent 55%), radial-gradient(ellipse at 85% 20%, rgba(139,92,246,0.07) 0%, transparent 55%)",
      display: "flex", flexDirection: "row", minHeight: "100vh",
    }}>

      {/* Left branding panel */}
      <div style={{ flex: 1, display: "none", flexDirection: "column", justifyContent: "center", padding: "60px", background: "linear-gradient(135deg, #0B1118 0%, #05070B 100%)", borderRight: "1px solid #1C2734" }} className="auth-left">
        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "60px" }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "rgba(255,255,255,0.03)", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid #1C2734", overflow: "hidden", padding: "4px" }}>
            <img src="/alpha-logo.png?v=10" alt="ANDROS AI" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </div>
          <span style={{ fontSize: "20px", fontWeight: 900, color: TEXT }}>ANDROS AI</span>
        </div>
        <h2 style={{ margin: "0 0 16px", fontSize: "36px", fontWeight: 800, color: TEXT, lineHeight: 1.2 }}>
          {t("auth_panel_title")}
        </h2>
        <p style={{ margin: "0 0 48px", fontSize: "16px", color: MUTED, lineHeight: 1.7 }}>
          {t("auth_panel_desc")}
        </p>
        {[
          { icon: <TrendingUp size={16} />, text: t("feature_realtime_signals") },
          { icon: <Shield size={16} />, text: t("feature_fundamental_score") },
          { icon: <Sparkles size={16} />, text: t("feature_ai_brain") },
          { icon: <Lock size={16} />, text: t("feature_safe_private") },
        ].map((f) => (
          <div key={f.text} style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" }}>
            <div style={{ width: "30px", height: "30px", borderRadius: "8px", background: "rgba(59,130,246,0.12)", border: "1px solid rgba(59,130,246,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: BLUE, flexShrink: 0 }}>{f.icon}</div>
            <span style={{ fontSize: "14px", color: "#94a3b8" }}>{f.text}</span>
          </div>
        ))}
      </div>

      {/* Right form panel */}
      <div style={{ width: "100%", maxWidth: "480px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "32px 24px", margin: "0 auto", overflowY: "auto" }}>
        {/* Mobile logo */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "28px" }}>
          <div style={{ width: "36px", height: "36px", borderRadius: "9px", background: "rgba(255,255,255,0.03)", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid #1C2734", overflow: "hidden", padding: "4px" }}>
            <img src="/alpha-logo.png?v=10" alt="ANDROS AI" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </div>
          <span style={{ fontSize: "18px", fontWeight: 800, color: TEXT }}>ANDROS AI</span>
        </div>

        <div style={{ width: "100%", background: CARD, border: `1px solid ${BORDER}`, borderRadius: "18px", padding: "28px 28px", boxShadow: "0 24px 80px rgba(0,0,0,0.4)" }}>
          {/* Tab switcher */}
          <div style={{ display: "flex", background: "rgba(255,255,255,0.04)", borderRadius: "10px", padding: "4px", marginBottom: "22px" }}>
            {(["login", "register"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setMode(tab)} style={{
                flex: 1, padding: "9px", borderRadius: "8px", border: "none",
                background: mode === tab ? "linear-gradient(135deg, rgba(59,130,246,0.3), rgba(139,92,246,0.3))" : "transparent",
                color: mode === tab ? TEXT : MUTED, fontSize: "13px", fontWeight: 600,
                cursor: "pointer", transition: "all 0.2s", fontFamily: "'Inter', sans-serif",
                boxShadow: mode === tab ? "0 2px 8px rgba(0,0,0,0.3)" : "none",
              }}>
                {tab === "login" ? t("do_login") : t("create_account")}
              </button>
            ))}
          </div>

          <h3 style={{ margin: "0 0 4px", fontSize: "18px", fontWeight: 700, color: TEXT }}>
            {mode === "login" ? t("welcome_back") : t("start_now")}
          </h3>
          <p style={{ margin: "0 0 18px", fontSize: "13px", color: MUTED }}>
            {mode === "login" ? t("access_your_account") : t("create_free_account")}
          </p>

          {mode === "login"
            ? <LoginForm onSwitch={() => setMode("register")} />
            : <RegisterForm onSwitch={() => setMode("login")} />}
        </div>

        <div style={{ marginTop: "18px", display: "flex", alignItems: "center", gap: "8px", padding: "8px 16px", background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)", borderRadius: "20px" }}>
          <Star size={13} color={BLUE} />
          <span style={{ fontSize: "12px", color: BLUE }}>Plano Free incluído · Upgrade disponível</span>
        </div>
        <p style={{ marginTop: "14px", fontSize: "11px", color: "#334155", textAlign: "center" }}>
          Sem cartão necessário · Dados protegidos localmente
        </p>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (min-width: 900px) { .auth-left { display: flex !important; } }
        input { font-family: 'Inter', sans-serif; }
        input::placeholder { color: #334155; }
      `}</style>
    </div>
  );
}

// â”€â”€â”€ Plan Badge â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function PlanBadge({ plano }: { plano: "free" | "plus" | "pro" | "ultra" | "premium" | "admin" }) {
  if (plano === "admin") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px", background: "rgba(239,68,68,0.15)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)" }}>
      <Shield size={10} /> ADMIN
    </span>
  );
  if (plano === "ultra" || plano === "premium") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px", background: "rgba(245,158,11,0.15)", color: GOLD, border: "1px solid rgba(245,158,11,0.3)" }}>
      <Crown size={10} /> ULTRA
    </span>
  );
  if (plano === "pro" || plano === "plus") return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px", background: "rgba(59,130,246,0.15)", color: BLUE, border: "1px solid rgba(59,130,246,0.3)" }}>
      {plano.toUpperCase()}
    </span>
  );
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "10px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px", background: "rgba(100,116,139,0.1)", color: MUTED, border: "1px solid rgba(100,116,139,0.2)" }}>
      FREE
    </span>
  );
}

// â”€â”€â”€ Upgrade Modal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function UpgradeModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();

  const openPricing = () => {
    window.dispatchEvent(new CustomEvent("open-pricing-modal"));
    onClose();
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.8)", backdropFilter: "blur(8px)", padding: "16px", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "20px", padding: "36px 32px", maxWidth: "420px", width: "100%", position: "relative" }}>
        <button onClick={onClose} style={{ position: "absolute", top: "16px", right: "16px", background: "none", border: "none", cursor: "pointer", color: MUTED }}><X size={18} /></button>
        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <Crown size={40} color={GOLD} style={{ marginBottom: "12px" }} />
          <h3 style={{ margin: "0 0 6px", color: TEXT, fontSize: "20px", fontWeight: 800 }}>{t("upgrade")}</h3>
          <p style={{ margin: 0, color: MUTED, fontSize: "13px" }}>Escolha PLUS ou PRO nos planos oficiais.</p>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "20px" }}>
          {[
            { plan: "Free", color: MUTED, features: [t("limit_10_daily"), t("active_market"), t("news")] },
            { plan: "PRO", color: GOLD, features: [t("unlimited"), t("fundamental_analysis"), "Live Pro"] },
          ].map((p) => (
            <div key={p.plan} style={{ padding: "14px", background: "rgba(255,255,255,0.03)", border: `1px solid ${p.color}30`, borderRadius: "10px" }}>
              <p style={{ margin: "0 0 8px", fontSize: "12px", fontWeight: 700, color: p.color }}>{p.plan}</p>
              {p.features.map((f) => <div key={f} style={{ display: "flex", gap: "5px", alignItems: "center", marginBottom: "4px" }}><CheckCircle2 size={10} color={p.color} /><span style={{ fontSize: "11px", color: MUTED }}>{f}</span></div>)}
            </div>
          ))}
        </div>
        <div style={{ padding: "10px", background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.15)", borderRadius: "8px", marginBottom: "16px", textAlign: "center" }}>
          <span style={{ fontSize: "10px", color: GOLD }}>Android usara Google Play Billing quando os produtos forem publicados. Sem simulacao de plano.</span>
        </div>
        <button onClick={openPricing} style={{ width: "100%", padding: "13px", borderRadius: "10px", background: `linear-gradient(135deg, ${GOLD}, #f97316)`, border: "none", cursor: "pointer", color: "white", fontWeight: 700, fontSize: "14px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", fontFamily: "'Inter', sans-serif" }}>
          <Crown size={16} /> Ver planos
        </button>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// Login Wall
export function LoginWall({ feature }: { feature: string }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const { t } = useI18n();
  return (
    <div style={{ padding: "40px 16px", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: "420px", margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: "24px" }}>
          <div style={{ width: "52px", height: "52px", borderRadius: "14px", background: "linear-gradient(135deg, #3b82f6, #8b5cf6)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", boxShadow: "0 8px 24px rgba(59,130,246,0.3)" }}>
            <Lock size={22} color="white" />
          </div>
          <h3 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 800, color: TEXT }}>{t("restricted_access")}</h3>
          <p style={{ margin: 0, fontSize: "13px", color: MUTED, lineHeight: 1.6 }}>
            <strong style={{ color: BLUE }}>{feature}</strong> {t("requires_login")}
          </p>
        </div>
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: "16px", padding: "24px" }}>
          <div style={{ display: "flex", background: "rgba(255,255,255,0.04)", borderRadius: "10px", padding: "4px", marginBottom: "18px" }}>
            {(["login", "register"] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setMode(tab)} style={{ flex: 1, padding: "8px", borderRadius: "8px", border: "none", background: mode === tab ? "rgba(59,130,246,0.2)" : "transparent", color: mode === tab ? TEXT : MUTED, fontSize: "12px", fontWeight: 600, cursor: "pointer", fontFamily: "'Inter', sans-serif" }}>
                {tab === "login" ? t("do_login") : t("create_account")}
              </button>
            ))}
          </div>
          {mode === "login" ? <LoginForm onSwitch={() => setMode("register")} /> : <RegisterForm onSwitch={() => setMode("login")} />}
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } input::placeholder { color: #334155; }`}</style>
    </div>
  );
}

// â”€â”€â”€ Upgrade Wall â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function UpgradeWall({ feature, requiredPlan = "PLUS" }: { feature: string; requiredPlan?: "PLUS" | "PRO" }) {
  const plans = requiredPlan === "PRO"
    ? [
        { name: "PLUS", color: "#00D1FF", locked: true,  price: "R$ 29,90/mês", features: ["Sinais automáticos", "Live Pro", "Análise Institucional"] },
        { name: "PRO",  color: "#4F46E5", locked: false, price: "R$ 49,90/mês", features: ["Tudo do PLUS", "Nexus Motor", "ICO Scanner"] },
      ]
    : [
        { name: "PLUS", color: "#00D1FF", locked: false, price: "R$ 29,90/mês", features: ["Sinais automáticos", "Live Pro", "Análise Institucional"] },
        { name: "PRO",  color: "#4F46E5", locked: false, price: "R$ 49,90/mês", features: ["Tudo do PLUS", "Nexus Motor", "ICO Scanner"] },
      ];

  return (
    <div style={{ padding: "40px 16px", fontFamily: "'Inter', sans-serif" }}>
      <div style={{ maxWidth: "480px", margin: "0 auto", textAlign: "center" }}>
        {/* Icon */}
        <div style={{ width: "60px", height: "60px", borderRadius: "18px", background: "linear-gradient(135deg, #4F46E5, #00D1FF)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px", boxShadow: "0 8px 28px rgba(79,70,229,0.35)" }}>
          <Lock size={26} color="white" />
        </div>

        <h3 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 800, color: TEXT }}>
          Recurso exclusivo para assinantes
        </h3>
        <p style={{ margin: "0 0 28px", fontSize: "13px", color: MUTED, lineHeight: 1.7 }}>
          <strong style={{ color: "#00D1FF" }}>{feature}</strong> está disponível nos planos{" "}
          {requiredPlan === "PRO" ? <strong style={{ color: "#4F46E5" }}>PRO</strong> : <><strong style={{ color: "#00D1FF" }}>PLUS</strong> e <strong style={{ color: "#4F46E5" }}>PRO</strong></>}.
          Faça upgrade e desbloqueie todas as ferramentas profissionais.
        </p>

        {/* Mini plan cards */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "24px", textAlign: "left" }}>
          {plans.map((p) => (
            <div key={p.name} style={{ padding: "16px", background: p.locked ? "rgba(255,255,255,0.02)" : `rgba(${p.name === "PLUS" ? "0,209,255" : "79,70,229"},0.08)`, border: `1px solid ${p.locked ? "rgba(255,255,255,0.07)" : p.color + "40"}`, borderRadius: "14px", opacity: p.locked ? 0.45 : 1, position: "relative" }}>
              {!p.locked && (
                <div style={{ position: "absolute", top: "10px", right: "10px", background: p.color, borderRadius: "6px", padding: "2px 6px", fontSize: "8px", fontWeight: 700, color: p.name === "PLUS" ? "#000" : "#fff", letterSpacing: "0.08em" }}>
                  RECOMENDADO
                </div>
              )}
              <p style={{ margin: "0 0 4px", fontSize: "13px", fontWeight: 800, color: p.color }}>{p.name}</p>
              <p style={{ margin: "0 0 10px", fontSize: "11px", color: MUTED }}>{p.price}</p>
              {p.features.map((f) => (
                <div key={f} style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "5px" }}>
                  <CheckCircle2 size={11} color={p.locked ? MUTED : p.color} />
                  <span style={{ fontSize: "10px", color: p.locked ? MUTED : "#cbd5e1" }}>{f}</span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* CTA Button */}
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("open-pricing-modal"))}
          style={{
            width: "100%", padding: "14px", borderRadius: "12px",
            background: "linear-gradient(135deg, #4F46E5, #00D1FF)",
            border: "none", cursor: "pointer", color: "white",
            fontWeight: 800, fontSize: "14px", letterSpacing: "0.06em",
            display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
            boxShadow: "0 6px 24px rgba(79,70,229,0.4)",
            fontFamily: "'Inter', sans-serif",
            transition: "opacity 0.2s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.opacity = "0.9"; }}
          onMouseLeave={(e) => { e.currentTarget.style.opacity = "1"; }}
        >
          <Crown size={17} />
          Ver Planos e Fazer Upgrade
        </button>

        <p style={{ marginTop: "14px", fontSize: "11px", color: "#334155" }}>
          Cancele quando quiser Â· Pagamento seguro
        </p>
      </div>
    </div>
  );
}
