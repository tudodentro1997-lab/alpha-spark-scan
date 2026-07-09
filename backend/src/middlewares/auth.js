import admin from '../config/firebase.js';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';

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

export async function verifyAuthToken(rawToken) {
  if (!rawToken || rawToken.length < 10) return null;

  try {
    const decoded = jwt.verify(rawToken, config.jwtSecret);
    if (decoded?.userId || decoded?.email) {
      return {
        uid: decoded.userId || decoded.email,
        email: decoded.email,
        name: decoded.name || decoded.email,
        provider: 'internal_jwt',
        isAdmin: isAdminEmail(decoded.email)
      };
    }
  } catch {
    // Not an internal token, try Firebase below.
  }

  const firebaseReady = process.env.FIREBASE_SERVICE_ACCOUNT && admin.apps.length > 0;
  if (firebaseReady) {
    try {
      const decoded = await admin.auth().verifyIdToken(rawToken);
      return {
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name,
        picture: decoded.picture,
        provider: 'firebase',
        isAdmin: isAdminEmail(decoded.email)
      };
    } catch (error) {
      logger.error(`[AUTH] Firebase token verification failed: ${error.message}`);
    }
  }

  return null;
}

export async function authMiddleware(req, res, next) {
  try {
    const user = await verifyAuthToken(extractAuthToken(req));
    req.user = user || { ...ANONYMOUS_USER };
    return next();
  } catch (error) {
    logger.error(`[AUTH] Optional auth failed: ${error.message}`);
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
    logger.error(`[AUTH] Strict auth failed: ${error.message}`);
    return res.status(401).json({ success: false, error: 'AUTH_INVALID' });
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
    logger.error(`[AUTH] Admin auth failed: ${error.message}`);
    return res.status(403).json({ success: false, error: 'ADMIN_REQUIRED' });
  }
}
