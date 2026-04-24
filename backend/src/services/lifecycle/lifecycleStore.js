/**
 * Store de ciclo de vida das trades em memória
 */

/**
 * @typedef {import('./tradeLifecycle.js').TradeLifecycle} TradeLifecycle
 */

class LifecycleStore {
  constructor() {
    /** @type {Map<string, { trade: TradeLifecycle, timeoutId: NodeJS.Timeout | null }>} */
    this.store = new Map();
    this.CLEANUP_DELAY = 5 * 60 * 1000; // 5 minutos em ms
  }

  /**
   * Retorna um trade pelo ID
   * @param {string} id 
   * @returns {TradeLifecycle | undefined}
   */
  get(id) {
    const record = this.store.get(id);
    return record ? record.trade : undefined;
  }

  /**
   * Salva ou atualiza um trade.
   * Se o trade estiver CLOSED, gerencia a limpeza agendada.
   * @param {string} id 
   * @param {TradeLifecycle} trade 
   */
  set(id, trade) {
    const existingRecord = this.store.get(id);
    
    // Se havia um timeout rodando para esse trade, limpa
    if (existingRecord && existingRecord.timeoutId) {
      clearTimeout(existingRecord.timeoutId);
    }

    let timeoutId = null;

    if (trade.state === 'CLOSED') {
      timeoutId = setTimeout(() => {
        this.delete(id);
      }, this.CLEANUP_DELAY);
    }

    this.store.set(id, { trade, timeoutId });
  }

  /**
   * Remove um trade pelo ID
   * @param {string} id 
   */
  delete(id) {
    const existingRecord = this.store.get(id);
    if (existingRecord && existingRecord.timeoutId) {
      clearTimeout(existingRecord.timeoutId);
    }
    this.store.delete(id);
  }

  /**
   * Retorna todos os trades
   * @returns {TradeLifecycle[]}
   */
  getAll() {
    return Array.from(this.store.values()).map(r => r.trade);
  }
  
  /**
   * Esvazia o store inteiro (útil para testes)
   */
  clear() {
    for (const id of this.store.keys()) {
      this.delete(id);
    }
  }
}

// Exporta um singleton
export const lifecycleStore = new LifecycleStore();
