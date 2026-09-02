import rateLimit from 'express-rate-limit';
import { sendError } from '../utils/response.js';

// ╔══════════════════════════════════════════════════════════════════╗
// ║  RATE LIMITERS — Proteção por categoria de rota                  ║
// ║                                                                  ║
// ║  AVISO: Usa store in-memory (MemoryStore). Seguro para single-   ║
// ║  instance (Render free). Para múltiplas instâncias, migre para   ║
// ║  Redis (Upstash/Valkey) usando `rate-limit-redis`.               ║
// ╚══════════════════════════════════════════════════════════════════╝

/** Extrai chave composta IP+email para rate limiters de autenticação */
function authKeyGenerator(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const email = String(req.body?.email || '').toLowerCase().trim().slice(0, 320);
  return `${ip}:${email}`;
}

/** Extrai chave composta userId+IP para rate limiters de análise */
function userKeyGenerator(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const uid = req.user?.uid || req.user?.email || 'anon';
  return `${ip}:${uid}`;
}

const DEDICATED_ANALYSIS_ROUTES = new Set([
  '/api/market/analyze',
  '/api/market/chart-screenshot',
  '/api/market/scan',
  '/api/market/scan-icos',
  '/api/market/fundamental',
  '/api/market/fundamental-entry',
  '/api/market/fundamental-scan',
  '/api/market/auto-signals/unlock',
  '/api/market/opportunities/unlock',
  '/api/market/pattern-hunter/unlock',
]);

function normalizeRoutePath(value) {
  const path = String(value || '').split('?')[0].replace(/\/+$/, '');
  if (!path) return '';
  return path.startsWith('/') ? path : `/${path}`;
}

/**
 * These routes already use requireAuth, credits and analysisLimiter.
 * Skipping the IP-wide limiter prevents dashboard/tunnel polling from
 * consuming the manual analysis quota a second time.
 */
export function isDedicatedAnalysisRoute(req) {
  const candidates = [
    req?.originalUrl,
    `${req?.baseUrl || ''}${req?.path || ''}`,
    req?.path,
  ];

  return candidates.some((candidate) => {
    const normalized = normalizeRoutePath(candidate);
    if (!normalized) return false;
    const apiPath = normalized === '/api' || normalized.startsWith('/api/')
      ? normalized
      : `/api${normalized}`;
    return DEDICATED_ANALYSIS_ROUTES.has(apiPath);
  });
}

// ─── Global API Limiter ──────────────────────────────────────────
// Aplicado em todas as rotas /api/*. Limite moderado.
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 300,
  skip: isDedicatedAnalysisRoute,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Muitas requisições. Tente novamente mais tarde.', 429);
  }
});

// ─── Auth Limiter ────────────────────────────────────────────────
// Login, registro, reset de senha, verify OTP, send-code, Google login.
// Key: IP + email para dificultar brute force por conta sem afetar outros IPs.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 15,
  keyGenerator: authKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Bloqueio preventivo: excesso de tentativas. Aguarde 15 minutos.', 429);
  }
});

// ─── Analysis Limiter ────────────────────────────────────────────
// Rotas de análise paga: scan, analyze, chart-screenshot, fundamental.
// Key: userId + IP para limitar abuso por usuário sem bloquear toda a API.
export const analysisLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 30,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Limite de análises atingido. Aguarde alguns minutos.', 429);
  }
});

// ─── Admin Limiter ───────────────────────────────────────────────
// Rotas admin: bot, system, andros intelligent, archive.
// Limite generoso mas finito para proteção contra automação maliciosa.
export const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  // O painel administrativo consulta status, scheduler, risco e monitor em paralelo.
  // Limitar somente por IP fazia o polling do proprio admin consumir a cota inteira,
  // especialmente quando o acesso vinha de um tunel compartilhado.
  max: 180,
  keyGenerator: userKeyGenerator,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Limite administrativo excedido. Aguarde.', 429);
  }
});

// ─── Webhook Limiter ─────────────────────────────────────────────
// Stripe webhooks: proteção contra flood (mesmo que assinatura seja validada).
export const webhookLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minuto
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return res.status(429).json({ error: 'Too many webhook requests.' });
  }
});

// ─── Exchange Credential Limiter ─────────────────────────────────
// Configuração e teste de credenciais da exchange.
export const exchangeCredentialLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return sendError(res, 'Muitas tentativas de conexao com a exchange. Aguarde alguns minutos.', 429);
  }
});
