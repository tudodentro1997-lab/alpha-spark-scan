import fs from 'fs/promises';
import path from 'path';
import { encrypt, decrypt } from '../utils/encryption.js';

const DB_PATH = path.resolve('server/db/storage.json');

class DatabaseManager {
  constructor() {
    this.data = {
      exchanges: {}, // { exchangeId: { apiKey: '...', secret: '...', uid: '...', settings: {} } }
      config: {}
    };
    this.isLoaded = false;
  }

  async load() {
    try {
      const content = await fs.readFile(DB_PATH, 'utf-8');
      this.data = JSON.parse(content);
      this.isLoaded = true;
      console.log('✅ Base de dados carregada com sucesso.');
    } catch (error) {
      if (error.code === 'ENOENT') {
        console.log('ℹ️ Base de dados não encontrada. Criando nova...');
        await this.save();
        this.isLoaded = true;
      } else {
        console.error('❌ Erro ao carregar base de dados:', error.message);
      }
    }
  }

  async save() {
    try {
      await fs.writeFile(DB_PATH, JSON.stringify(this.data, null, 2));
    } catch (error) {
      console.error('❌ Erro ao salvar base de dados:', error.message);
    }
  }

  async setExchangeCredentials(exchangeId, credentials) {
    if (!this.isLoaded) await this.load();
    
    // Encrypt sensitive data before saving
    const encrypted = {
      ...credentials,
      apiKey: encrypt(credentials.apiKey),
      secret: encrypt(credentials.secret),
      password: credentials.password ? encrypt(credentials.password) : undefined
    };

    this.data.exchanges[exchangeId] = encrypted;
    await this.save();
  }

  async getExchangeCredentials(exchangeId) {
    if (!this.isLoaded) await this.load();
    const creds = this.data.exchanges[exchangeId];
    if (!creds) return null;

    // Decrypt before returning
    return {
      ...creds,
      apiKey: decrypt(creds.apiKey),
      secret: decrypt(creds.secret),
      password: creds.password ? decrypt(creds.password) : undefined
    };
  }

  async getAllExchanges() {
    if (!this.isLoaded) await this.load();
    return Object.keys(this.data.exchanges);
  }
}

export const db = new DatabaseManager();
