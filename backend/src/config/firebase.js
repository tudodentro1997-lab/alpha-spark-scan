import admin from 'firebase-admin';
import logger from '../utils/logger.js';

if (!admin.apps.length) {
  try {
    const serviceAccountVar = process.env.FIREBASE_SERVICE_ACCOUNT;
    
    if (!serviceAccountVar) {
      logger.warn('⚠️ FIREBASE_SERVICE_ACCOUNT não definida. Autenticação Firebase pode falhar.');
    } else {
      const serviceAccount = JSON.parse(serviceAccountVar);
      
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      
      logger.info('✅ Firebase Admin inicializado com sucesso.');
    }
  } catch (error) {
    logger.error('❌ Falha ao inicializar Firebase Admin:', error.message);
  }
}

export default admin;
