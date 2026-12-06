import admin from 'firebase-admin';
import './env.js';
import logger from '../utils/logger.js';
import { initializeFirebaseVerification } from './firebaseInitialization.js';

initializeFirebaseVerification(admin, process.env, logger);

export default admin;
