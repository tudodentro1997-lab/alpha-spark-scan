export function initializeFirebaseVerification(admin, env, logger) {
  if (admin.apps.length) return true;
  try {
    if (env.FIREBASE_SERVICE_ACCOUNT) {
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)) });
    } else if (env.FIREBASE_PROJECT_ID) {
      // ID-token verification uses public signing keys, not privileged Admin APIs.
      admin.initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
    } else {
      logger.warn('[AUTH] Firebase verification not configured; Google login disabled.');
      return false;
    }
    logger.info('[AUTH] Firebase token verification initialized.');
    return true;
  } catch {
    logger.error('[AUTH] Invalid Firebase configuration; Google login disabled.');
    return false;
  }
}
