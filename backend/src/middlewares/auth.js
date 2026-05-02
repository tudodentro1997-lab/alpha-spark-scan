import admin from '../config/firebase.js';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';

/**
 * Middleware de autenticação HÍBRIDO:
 * 1. Aceita JWT interno do próprio sistema (auth/verifyOTP)
 * 2. Aceita Firebase ID Token (login social)
 * 3. Bypass se Firebase não estiver configurado
 * 4. Fallback anônimo como último recurso
 */
export async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  // ── Sem header: usuário anônimo ────────────────────────────
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.warn('⚠️ [AUTH] Sem header Authorization, acesso como anônimo.');
    req.user = { uid: 'anonymous', email: null, name: 'Anônimo' };
    return next();
  }

  const rawToken = authHeader.split('Bearer ')[1]?.trim();

  // ── Token muito curto: anônimo ─────────────────────────────
  if (!rawToken || rawToken.length < 10) {
    req.user = { uid: 'anonymous', email: null, name: 'Anônimo' };
    return next();
  }

  // ── Tentativa 1: JWT Interno (sistema próprio) ─────────────
  try {
    const decoded = jwt.verify(rawToken, config.jwtSecret);
    if (decoded?.userId || decoded?.email) {
      req.user = {
        uid: decoded.userId || decoded.email,
        email: decoded.email,
        name: decoded.name || decoded.email,
      };
      logger.info(`✅ [AUTH] Autenticado via JWT interno: ${req.user.email}`);
      return next();
    }
  } catch (jwtErr) {
    // Não é um JWT interno — tenta Firebase a seguir
  }

  // ── Tentativa 2: Firebase Admin SDK ───────────────────────
  const firebaseReady = process.env.FIREBASE_SERVICE_ACCOUNT && admin.apps.length > 0;

  if (firebaseReady) {
    try {
      const decoded = await admin.auth().verifyIdToken(rawToken);
      req.user = {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
        picture: decoded.picture,
      };
      logger.info(`✅ [AUTH] Autenticado via Firebase: ${req.user.email}`);
      return next();
    } catch (fbErr) {
      logger.error(`❌ [AUTH] Firebase verificação falhou: ${fbErr.message}`);
      // Cai no fallback abaixo
    }
  } else {
    logger.warn('⚠️ [AUTH] Firebase Admin não inicializado — ignorando verificação Firebase.');
  }

  // ── Fallback: permite passar como usuário anônimo ──────────
  // Isso garante que a análise funcione mesmo sem auth configurada
  logger.warn('⚠️ [AUTH] Fallback anônimo ativado.');
  req.user = { uid: 'anonymous', email: null, name: 'Anônimo' };
  return next();
}
