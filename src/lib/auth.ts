// ============================================================
// AUTH ENGINE — 100% browser-native
// Hashing: Web Crypto API (SHA-256 + salt)
// Tokens:  HMAC-SHA256 pseudo-JWT
// Storage: localStorage (swap for real API in production)
// ============================================================
//
// MIGRATION PATH (when ready for real backend):
//   Replace the Storage* functions with fetch() calls to your API.
//   The AuthContext interface stays identical.
// ============================================================

const DB_KEY = "alpha_spark_users";
const SESSION_KEY = "alpha_spark_session";
const JWT_SECRET = "alpha-spark-secret-v1"; // In production: env variable on server

// ─── Types ────────────────────────────────────────────────────────────────────

export interface User {
  id: string;
  nome: string;
  email: string;
  senhaHash: string;
  salt: string;
  dataCriacao: string;
  plano: "free" | "plus" | "pro" | "ultra" | "premium";       // Future: monetização
  analisesHoje: number;             // Future: rate limiting
  ultimaAnalise: string | null;     // Future: rate limiting
  creditBalance?: number;
  autoSignalsEnabled?: boolean;
  alphaRadarEnabled?: boolean;
  whatsappAlerts?: {
    enabled: boolean;
    phone: string;
    minStage: "ENTRY" | "EXECUTABLE";
    minScore: number;
    cooldownMinutes: number;
    autoScan?: {
      enabled: boolean;
      intervalMinutes: number;
      market: "spot" | "futures";
      mode: "safe" | "aggressive";
      lastRunAt?: string | null;
      nextRunAt?: string | null;
    };
  };
  onboardingCompleted?: boolean;
}

export type PublicUser = Omit<User, "senhaHash" | "salt">;

export interface Session {
  token: string;
  userId: string;
  expiresAt: number; // Unix timestamp ms
}

export interface AuthResult {
  success: boolean;
  user?: PublicUser;
  token?: string;
  error?: string;
}

// ─── Crypto helpers ───────────────────────────────────────────────────────────

function generateId(): string {
  return crypto.randomUUID();
}

function generateSalt(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  // Multiple rounds for security (simulates bcrypt rounds)
  let hash = await sha256(password + salt);
  for (let i = 0; i < 10_000; i++) {
    hash = await sha256(hash + salt + i.toString());
  }
  return hash;
}

async function createToken(userId: string): Promise<string> {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days
  const payload = btoa(JSON.stringify({ sub: userId, exp: expiresAt, iat: Date.now() }));
  const signature = await sha256(`${header}.${payload}${JWT_SECRET}`);
  return `${header}.${payload}.${signature}`;
}

async function verifyToken(token: string): Promise<{ userId: string; expiresAt: number } | null> {
  try {
    const [header, payload, signature] = token.split(".");
    if (!header || !payload || !signature) return null;
    const expectedSig = await sha256(`${header}.${payload}${JWT_SECRET}`);
    if (signature !== expectedSig) return null;
    const { sub, exp } = JSON.parse(atob(payload));
    if (Date.now() > exp) return null;
    return { userId: sub, expiresAt: exp };
  } catch {
    return null;
  }
}

// ─── Storage helpers (swap these for fetch() calls in production) ────────────

function getUsers(): User[] {
  try {
    return JSON.parse(localStorage.getItem(DB_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveUsers(users: User[]): void {
  localStorage.setItem(DB_KEY, JSON.stringify(users));
}

function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

function toPublicUser(u: User): PublicUser {
  const { senhaHash, salt, ...rest } = u;
  return rest;
}

// ─── Validation ────────────────────────────────────────────────────────────────

export function validateEmail(email: string): string | null {
  if (!email.trim()) return "Email é obrigatório";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Email inválido";
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return "Senha é obrigatória";
  if (password.length < 6) return "Senha deve ter no mínimo 6 caracteres";
  return null;
}

export function validateNome(nome: string): string | null {
  if (!nome.trim()) return "Nome é obrigatório";
  if (nome.trim().length < 2) return "Nome deve ter pelo menos 2 caracteres";
  return null;
}

// ─── POST /register ────────────────────────────────────────────────────────────

export async function register(nome: string, email: string, password: string): Promise<AuthResult> {
  const emailErr = validateEmail(email);
  if (emailErr) return { success: false, error: emailErr };
  const nomeErr = validateNome(nome);
  if (nomeErr) return { success: false, error: nomeErr };
  const pwErr = validatePassword(password);
  if (pwErr) return { success: false, error: pwErr };

  const users = getUsers();
  const exists = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (exists) return { success: false, error: "Email já cadastrado. Faça login ou use outro email." };

  const salt = generateSalt();
  const senhaHash = await hashPassword(password, salt);

  const newUser: User = {
    id: generateId(),
    nome: nome.trim(),
    email: email.toLowerCase().trim(),
    senhaHash,
    salt,
    dataCriacao: new Date().toISOString(),
    plano: "free",
    analisesHoje: 0,
    ultimaAnalise: null,
  };

  saveUsers([...users, newUser]);

  const token = await createToken(newUser.id);
  saveSession({ token, userId: newUser.id, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });

  return { success: true, user: toPublicUser(newUser), token };
}

// ─── POST /login ──────────────────────────────────────────────────────────────

export async function login(email: string, password: string): Promise<AuthResult> {
  const emailErr = validateEmail(email);
  if (emailErr) return { success: false, error: emailErr };
  if (!password) return { success: false, error: "Senha é obrigatória" };

  const users = getUsers();
  const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return { success: false, error: "Email não encontrado. Verifique ou crie uma conta." };

  const hash = await hashPassword(password, user.salt);
  if (hash !== user.senhaHash) return { success: false, error: "Senha incorreta. Tente novamente." };

  const token = await createToken(user.id);
  saveSession({ token, userId: user.id, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });

  return { success: true, user: toPublicUser(user), token };
}

// ─── GET /me ──────────────────────────────────────────────────────────────────

export async function getMe(): Promise<PublicUser | null> {
  const session = getSession();
  if (!session) return null;

  const verified = await verifyToken(session.token);
  if (!verified) { clearSession(); return null; }

  const users = getUsers();
  const user = users.find((u) => u.id === verified.userId);
  if (!user) { clearSession(); return null; }

  return toPublicUser(user);
}

// ─── Logout ───────────────────────────────────────────────────────────────────

export function logout(): void {
  clearSession();
}

// ─── Get current token ────────────────────────────────────────────────────────

export function getToken(): string | null {
  return getSession()?.token ?? null;
}

// ─── Check if session is valid (sync, approximate) ────────────────────────────

export function hasValidSession(): boolean {
  const session = getSession();
  if (!session) return false;
  return session.expiresAt > Date.now();
}

// ─── Future: Check plan / rate limit ─────────────────────────────────────────

export function checkPlanLimit(user: PublicUser): { allowed: boolean; reason?: string } {
  if (["plus", "pro", "ultra", "premium"].includes(user.plano)) return { allowed: true };
  if (user.analisesHoje >= 10) {
    return { allowed: false, reason: "Limite de 10 análises/dia no plano Free. Faça upgrade para continuar." };
  }
  return { allowed: true };
}
