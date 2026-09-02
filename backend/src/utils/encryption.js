import CryptoJS from 'crypto-js';
import { config } from '../config/env.js';

const MASTER_KEY = config.jwtSecret || 'alpha-spark-fallback-key';

export function encrypt(text) {
  if (!text) return null;
  return CryptoJS.AES.encrypt(text, MASTER_KEY).toString();
}

export function decrypt(ciphertext) {
  if (!ciphertext) return null;
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, MASTER_KEY);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch (error) {
    return null;
  }
}
