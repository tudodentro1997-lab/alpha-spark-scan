import { BinanceAdapter } from './BinanceAdapter.js';
import { BybitAdapter } from './BybitAdapter.js';
import { OkxAdapter } from './OkxAdapter.js';
import { PaperExchangeAdapter } from './PaperExchangeAdapter.js';
import { Exchange } from '../../models/Exchange.js';
import { Settings } from '../../models/Settings.js';
import { decrypt } from '../../utils/encryption.js';
import logger from '../../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 *   EXCHANGE REGISTRY — NEXUS
 *   Factory & Registry centralizado de adaptadores
 * ═══════════════════════════════════════════════════════
 */
class ExchangeRegistry {
  constructor() {
    this.adapters = {};
    this.paperAdapters = new WeakMap();
    this.paperMode = false; // Estado global simulado
  }

  /**
   * Inicialização e carregamento de credenciais do MongoDB / Env
   */
  async initialize() {
    logger.info('🔌 [EXCHANGE-REGISTRY] Inicializando adaptadores multiexchange...');
    
    // Determinar modo global do bot (TEST vs REAL)
    try {
      const modeSetting = await Settings.findOne({ key: 'trading_mode' });
      this.paperMode = (modeSetting?.value || process.env.TRADING_MODE) !== 'REAL';
    } catch (e) {
      this.paperMode = process.env.TRADING_MODE !== 'REAL';
    }

    const exchangesToLoad = ['binance', 'bybit', 'okx'];

    for (const exId of exchangesToLoad) {
      try {
        let apiKey = null;
        let secret = null;
        let password = null;

        // 1. Tentar carregar do MongoDB
        try {
          const stored = await Exchange.findOne({ exchangeId: exId });
          if (stored && stored.isActive !== false) {
            apiKey = stored.apiKey ? decrypt(stored.apiKey) : null;
            secret = stored.secret ? decrypt(stored.secret) : null;
            password = stored.password ? decrypt(stored.password) : null;
          }
        } catch (dbErr) {
          logger.warn(`⚠️ [EXCHANGE-REGISTRY] Falha ao carregar credenciais do MongoDB para ${exId}: ${dbErr.message}`);
        }

        // 2. Fallback para variáveis de ambiente (.env) se chaves do banco falharem
        if (!apiKey) {
          const prefix = exId.toUpperCase();
          apiKey = process.env[`${prefix}_API_KEY`] || null;
          secret = process.env[`${prefix}_API_SECRET`] || null;
          password = process.env[`${prefix}_API_PASSWORD`] || null;
        }

        // Instanciação concreta
        let adapter;
        if (exId === 'binance') {
          adapter = new BinanceAdapter(apiKey, secret);
        } else if (exId === 'bybit') {
          adapter = new BybitAdapter(apiKey, secret);
        } else if (exId === 'okx') {
          adapter = new OkxAdapter(apiKey, secret, password);
        }

        // Se chaves ausentes, o robô operará exclusivamente em modo simulado público
        if (!apiKey) {
          logger.warn(`ℹ️ [EXCHANGE-REGISTRY] [${exId.toUpperCase()}] Chaves de API ausentes ou inválidas. Carregando em modo PÚBLICO (Apenas Market Data, sem execuções reais).`);
        }

        await adapter.initialize();
        this.adapters[exId] = adapter;
      } catch (err) {
        logger.error(`❌ [EXCHANGE-REGISTRY] Falha ao carregar adaptador de ${exId}: ${err.message}`);
      }
    }

    logger.info(`🔌 [EXCHANGE-REGISTRY] Sincronização concluída. Modo Paper Global: ${this.paperMode ? 'ATIVADO' : 'DESATIVADO (CONTA REAL)'}`);
  }

  /**
   * Retorna o adaptador unificado correspondente de forma reativa e tolerante
   * Se for modo Paper ou chaves vazias, decora o adaptador com PaperExchangeAdapter
   */
  getAdapter(exchangeName, executionMode = 'FULL') {
    const name = String(exchangeName || 'binance').toLowerCase().trim();
    const adapter = this.adapters[name];

    if (!adapter) {
      throw new Error(`Adaptador multiexchange não cadastrado ou com falha de carregamento: ${name}`);
    }

    const mode = String(executionMode || 'FULL').toUpperCase();
    const isPaperExecution = this.paperMode || mode === 'PAPER' || mode === 'SIMULATION' || !adapter.apiKey;
    
    if (isPaperExecution) {
      let paper = this.paperAdapters.get(adapter);
      if (!paper) {
        paper = new PaperExchangeAdapter(adapter);
        this.paperAdapters.set(adapter, paper);
      }
      return paper;
    }

    return adapter;
  }

  /**
   * Reinicializa todos os adaptadores em tempo de execução sem derrubar o robô
   */
  async reloadAllAdapters() {
    logger.info('🔄 [EXCHANGE-REGISTRY] Recarregando credenciais operacionais...');
    await this.initialize();
  }

  isPaperModeActive() {
    return this.paperMode;
  }
}

export const exchangeRegistry = new ExchangeRegistry();
export default exchangeRegistry;
