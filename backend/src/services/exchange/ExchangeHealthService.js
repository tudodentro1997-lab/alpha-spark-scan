import { exchangeRegistry } from './ExchangeRegistry.js';
import { telegramService } from '../telegramService.js';
import logger from '../../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 *   EXCHANGE HEALTH SERVICE — Alpha Spark NEXUS
 *   Monitor de latência, Circuit Breaker & Rate Limiting
 * ═══════════════════════════════════════════════════════
 */
class ExchangeHealthService {
  constructor() {
    this.statusMap = {};
    this.pingInterval = null;
    this.failureCounters = {};
    this.circuitTripped = {};
    this.failureThreshold = 4; // 4 falhas consecutivas desarmam o circuito local
    this.coolDownPeriod = 30000; // 30s de cooldown após desarme
    this.lastTripTime = {};
  }

  /**
   * Inicializa o monitoramento de latência e saúde
   */
  startMonitoring(intervalMs = 60000) {
    if (this.pingInterval) clearInterval(this.pingInterval);
    
    logger.info(`🔌 [HEALTH-SERVICE] Monitor de batimento multiexchange ativado (Ciclo: ${intervalMs / 1000}s).`);
    
    // Executar ciclo imediato
    this.checkAllExchangesHealth();

    this.pingInterval = setInterval(() => {
      this.checkAllExchangesHealth();
    }, intervalMs);
  }

  stopMonitoring() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /**
   * Varredura unificada e periódica de latência e rede
   */
  async checkAllExchangesHealth() {
    const activeExchanges = ['binance', 'bybit', 'okx'];

    for (const exId of activeExchanges) {
      try {
        // Verificar se o circuito está aberto (tripped) e tentar cooldown
        if (this.circuitTripped[exId]) {
          const timeSinceTrip = Date.now() - (this.lastTripTime[exId] || 0);
          if (timeSinceTrip > this.coolDownPeriod) {
            logger.warn(`🔌 [HEALTH-SERVICE] Circuito de ${exId.toUpperCase()} entrou em teste de reabertura (HALF-OPEN)...`);
            this.circuitTripped[exId] = false;
          } else {
            // Mantém circuito aberto, pula monitoramento real
            this.statusMap[exId] = { status: 'DISCONNECTED_CIRCUIT_BREAKER', latencyMs: -1, lastCheck: Date.now() };
            continue;
          }
        }

        const adapter = exchangeRegistry.getAdapter(exId);
        if (!adapter || !adapter.apiKey) {
          this.statusMap[exId] = { status: 'PUBLIC_MODE', latencyMs: 0, lastCheck: Date.now() };
          continue;
        }

        const start = Date.now();
        // Ping de baixo custo (fetchTicker de um par de alta liquidez)
        await adapter.ccxt.fetchTicker('BTC/USDT:USDT');
        const latency = Date.now() - start;

        // Sucesso: Reset de falhas
        this.failureCounters[exId] = 0;
        this.statusMap[exId] = { status: 'HEALTHY', latencyMs: latency, lastCheck: Date.now() };
      } catch (err) {
        this.handleFailure(exId, err);
      }
    }
  }

  /**
   * Tratamento isolado de falhas de conexão
   */
  async handleFailure(exId, error) {
    this.failureCounters[exId] = (this.failureCounters[exId] || 0) + 1;
    const isRateLimit = error.message?.includes('429') || error.message?.toLowerCase().includes('too many requests');
    
    const count = this.failureCounters[exId];
    logger.warn(`⚠️ [HEALTH-SERVICE] Instabilidade em ${exId.toUpperCase()} (Falha ${count}/${this.failureThreshold}): ${error.message}`);

    this.statusMap[exId] = {
      status: 'DEGRADED',
      latencyMs: -1,
      lastCheck: Date.now(),
      error: error.message
    };

    if (count >= this.failureThreshold || isRateLimit) {
      this.circuitTripped[exId] = true;
      this.lastTripTime[exId] = Date.now();
      logger.error(`🚨 [HEALTH-SERVICE] CIRCUIT BREAKER DISPARADO PARA ${exId.toUpperCase()}! Operações reais suspensas preventivamente.`);
      
      this.statusMap[exId].status = 'DISCONNECTED_CIRCUIT_BREAKER';

      // Notificar Telegram
      await telegramService.sendMessage(
        `🚨 <b>CIRCUIT BREAKER MULTIEXCHANGE</b>\n\n` +
        `O conector físico com <b>${exId.toUpperCase()}</b> foi suspenso preventivamente.\n` +
        `❌ Motivo: <code>${error.message.substring(0, 100)}</code>\n` +
        `⏳ Cooldown: O bot tentará se reconectar em ${this.coolDownPeriod / 1000} segundos.\n` +
        `⚠️ Sinais de trading para esta corretora serão bloqueados até a reabertura do circuito.`
      ).catch(() => {});
    }
  }

  isExchangeHealthy(exId) {
    const status = this.statusMap[exId.toLowerCase()];
    if (!status) return true;
    return status.status === 'HEALTHY' || status.status === 'PUBLIC_MODE';
  }

  getHealthStatus() {
    return this.statusMap;
  }
}

export const exchangeHealthService = new ExchangeHealthService();
export default exchangeHealthService;
