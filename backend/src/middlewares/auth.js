import admin from '../config/firebase.js';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';
import { sendError } from '../utils/response.js';
import { firebaseSessionIsCurrent } from '../utils/authSession.js';

const ANONYMOUS_USER = {
  uid: 'anonymous',
  email: null,
  name: 'Anonimo',
  isAnonymous: true
};

export function extractAuthToken(req) {
  const authHeader = req?.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split('Bearer ')[1]?.trim() || null;
  }

  // SECURITY: Token via query string removido intencionalmente.
  // Tokens em URL vazam em logs de proxy, referer headers e histórico do navegador.
  return null;
}

export function isAdminEmail(email) {
  const adminEmail = String(config.adminEmail || '').trim().toLowerCase();
  return Boolean(email && adminEmail && String(email).trim().toLowerCase() === adminEmail);
}

export function isAdminUser(user) {
  return isAdminEmail(user?.email);
}

function principal(user, provider, expiresAt) {
  return { userId: String(user._id), uid: user.uid || String(user._id), email: user.email,
    name: user.name || user.email, provider, expiresAt, isAdmin: isAdminEmail(user.email) };
}

export async function verifyAuthToken(rawToken, { allowFirebase = true } = {}) {
  if (typeof rawToken !== 'string' || rawToken.length < 10 || rawToken.length > 8192) return null;

  try {
    const decoded = jwt.verify(rawToken, config.jwtSecret, { algorithms: ['HS256'] });
    if (decoded.tokenUse && decoded.tokenUse !== 'access') return null;
    if (typeof decoded.userId === 'string' && Number.isFinite(decoded.exp)) {
      const { User } = await import('../models/User.js');
      // A subject must not fall back to a different account's email.
      const user = await User.findOne(/^[0-9a-fA-F]{24}$/.test(decoded.userId) ? { _id: decoded.userId } : { uid: decoded.userId });

      if (!user || user.isVerified === false) {
        logger.warn('[AUTH] Token identity not found.');
        return null;
      }
      if (decoded.email && String(decoded.email).trim().toLowerCase() !== String(user.email).trim().toLowerCase()) return null;

      // Valida tokenVersion para impedir tokens antigos de funcionar após logout ou reset de senha
      const expectedVersion = user.tokenVersion || 0;
      const decodedVersion = decoded.tokenVersion || 0;
      if (decodedVersion !== expectedVersion) {
        logger.warn('[AUTH] Revoked token version rejected.');
        return null;
      }

      return principal(user, 'internal_jwt', decoded.exp * 1000);
    }
    return null;
  } catch (error) {
    if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) throw error;
    // Not an internal token, try Firebase below.
  }

  const firebaseReady = allowFirebase && process.env.FIREBASE_SERVICE_ACCOUNT && admin.apps.length > 0;
  if (firebaseReady) {
    let decoded;
    try {
      decoded = await admin.auth().verifyIdToken(rawToken, true);
    } catch (error) {
      logger.warn('[AUTH] Firebase token verification rejected.');
      if (['auth/internal-error', 'app/invalid-credential', 'app/network-error'].includes(error.code)) {
        const unavailable = new Error('Servico de autenticacao temporariamente indisponivel.');
        unavailable.code = 'AUTH_PROVIDER_UNAVAILABLE';
        throw unavailable;
      }
      return null;
    }
    if (decoded.email_verified !== true || typeof decoded.uid !== 'string' || !decoded.uid || !Number.isFinite(decoded.exp)) return null;
    const { User } = await import('../models/User.js');
    const user = await User.findOne({ uid: decoded.uid });
    if (!user || user.isVerified === false || !decoded.email
      || String(decoded.email).trim().toLowerCase() !== String(user.email).trim().toLowerCase()) return null;
    if (!firebaseSessionIsCurrent(user, decoded)) return null;
    return principal(user, 'firebase', decoded.exp * 1000);
  }

  return null;
}

export async function authMiddleware(req, res, next) {
  try {
    const user = await verifyAuthToken(extractAuthToken(req));
    req.user = user || { ...ANONYMOUS_USER };
    return next();
  } catch (error) {
    logger.error('[AUTH] Optional authentication unavailable.');
    req.user = { ...ANONYMOUS_USER };
    return next();
  }
}

export async function requireAuth(req, res, next) {
  try {
    const user = await verifyAuthToken(extractAuthToken(req));
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'AUTH_REQUIRED',
        message: 'Login obrigatorio para acessar esta area.'
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return sendError(res, error, 503);
  }
}

export async function requireAdmin(req, res, next) {
  try {
    const user = req.user && !req.user.isAnonymous
      ? req.user
      : await verifyAuthToken(extractAuthToken(req));

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'AUTH_REQUIRED',
        message: 'Login obrigatorio para controlar o Nexus.'
      });
    }

    if (!isAdminUser(user)) {
      return res.status(403).json({
        success: false,
        error: 'ADMIN_REQUIRED',
        message: 'Apenas o administrador pode controlar o Nexus.'
      });
    }

    req.user = { ...user, isAdmin: true };
    return next();
  } catch (error) {
    return sendError(res, error, 503);
  }
}
