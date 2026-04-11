import CryptoJS from 'crypto-js';
import dotenv from 'dotenv';

dotenv.config();

const MASTER_KEY = process.env.MASTER_KEY || 'alpha-spark-secret-key-default-32-chars!!';

/**
 * Encrypts a string using AES-256
 * @param {string} text 
 * @returns {string}
 */
export function encrypt(text) {
  if (!text) return null;
  return CryptoJS.AES.encrypt(text, MASTER_KEY).toString();
}

/**
 * Decrypts a string using AES-256
 * @param {string} ciphertext 
 * @returns {string}
 */
export function decrypt(ciphertext) {
  if (!ciphertext) return null;
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, MASTER_KEY);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch (error) {
    console.error('Decryption failed:', error.message);
    return null;
  }
}
