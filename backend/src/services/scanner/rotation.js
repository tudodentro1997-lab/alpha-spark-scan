import logger from '../../utils/logger.js';

/**
 * RotationEngine: Gerencia a fila de varredura institucional.
 * Divide a lista total em sub-grupos (rotas) para manter o scan < 90s.
 */
export class RotationEngine {
  constructor(masterList, options = {}) {
    this.masterList = masterList || [];
    this.currentIndex = 0;
    this.batchSize = options.batchSize || 40; // Analisa 40 moedas por ciclo rotativo
    this.totalScanned = 0;
  }

  /**
   * Retorna o próximo lote de moedas para varredura.
   */
  getNextRotation() {
    if (this.masterList.length === 0) return [];

    const start = this.currentIndex;
    const end = (start + this.batchSize) % this.masterList.length;

    let rotation = [];
    if (start < end) {
      rotation = this.masterList.slice(start, end);
      this.currentIndex = end;
    } else {
      // Wrap around
      rotation = [...this.masterList.slice(start), ...this.masterList.slice(0, end)];
      this.currentIndex = end;
    }

    this.totalScanned += rotation.length;
    logger.info(`🔄 [ROTATION] Lote selecionado: ${rotation.length} moedas. Posição: ${this.currentIndex}/${this.masterList.length}`);
    
    return rotation;
  }

  reset() {
    this.currentIndex = 0;
    this.totalScanned = 0;
  }

  getStats() {
    return {
      total: this.masterList.length,
      currentPos: this.currentIndex,
      totalProcessed: this.totalScanned
    };
  }
}
