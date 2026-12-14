import CryptoJS from 'crypto-js';
import dotenv from 'dotenv';

dotenv.config();

const MASTER_KEY = process.env.MASTER_KEY;

function requireMasterKey() {
  if (!MASTER_KEY || MASTER_KEY.length < 32) {
    throw new Error('MASTER_KEY must be configured with at least 32 characters.');
  }
  return MASTER_KEY;
}

/**
 * Encrypts a string using AES-256
 * @param {string} text 
 * @returns {string}
 */
export function encrypt(text) {
  if (!text) return null;
  return CryptoJS.AES.encrypt(text, requireMasterKey()).toString();
}

/**
 * Decrypts a string using AES-256
 * @param {string} ciphertext 
 * @returns {string}
 */
export function decrypt(ciphertext) {
  if (!ciphertext) return null;
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, requireMasterKey());
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch (error) {
    console.error('Decryption failed:', error.message);
    return null;
  }
}
