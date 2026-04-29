import ccxt from 'ccxt';
import dotenv from 'dotenv';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';

dotenv.config();

/**
 * ═══════════════════════════════════════════════════════
 *   BEBEL — BINANCE EXECUTION ENGINE (v2.1)
 *   Responsável por converter sinais em ordens REAIS.
 * ═══════════════════════════════════════════════════════
 */

class BinanceExecutor {
  constructor() {
    this.exchange = null;
    this.init();
  }

  // Getter dinâmico para garantir que o modo mude instantaneamente via App
  get isTestMode() {
    return process.env.TRADING_MODE !== 'REAL';
  }

  init() {
    try {
      const apiKey = process.env.BINANCE_API_KEY;
      const secret = process.env.BINANCE_API_SECRET;

      if (!apiKey || !secret) {
        logger.warn('[BEBEL] API Keys ausentes ou incompletas. Operando em modo SIMULAÇÃO.');
        this.exchange = null;
        return;
      }

      this.exchange = new ccxt.binance({
        apiKey: apiKey,
        secret: secret,
        enableRateLimit: true,
        options: {
          defaultType: 'future'
        }
      });

      logger.info(`[BEBEL] Conector inicializado. Modo: ${this.isTestMode ? 'TESTE' : 'REAL'}`);
    } catch (error) {
      logger.error(`[BEBEL] Falha crítica na inicialização: ${error.message}`);
    }
  }

  /**
   * Força a reinicialização das chaves API (chamado após salvar novas chaves)
   */
  async reinit() {
    logger.info('[BEBEL] Atualizando credenciais da exchange...');
    this.init();
  }

  async executeTrade(signal) {
    if (!signal || signal.signal === 'NO_TRADE') return;

    logger.info(`[BEBEL] 🎯 Novo sinal recebido: ${signal.symbol} | ${signal.signal} | Score: ${signal.confidenceScore}`);

    // Se estiver em modo teste, apenas logamos a intenção
    if (this.isTestMode) {
      logger.info(`[SIMULAÇÃO] Executaria ${signal.signal} em ${signal.symbol} @ ${signal.price}`);
      logger.info(`[SIMULAÇÃO] Stop Loss: ${signal.tradeStrategy?.stopLoss} | TP: ${signal.tradeStrategy?.takeProfit}`);
      return { success: true, mode: 'simulation' };
    }

    if (!this.exchange) {
      logger.error('[EXECUTOR] Exchange não inicializada. Verifique as chaves API.');
      return { success: false, error: 'API_MISSING' };
    }

    try {
      // CCXT espera o formato base/quote, ex: BTC/USDT.
      const symbol = signal.symbol.includes('/') ? signal.symbol : `${signal.symbol}/USDT`;
      const signalType = signal.rawSignal || signal.signal; // Fallback para retrocompatibilidade
      
      if (signalType !== 'LONG' && signalType !== 'SHORT') {
        logger.warn(`[EXECUTOR] Sinal inválido para execução real: ${signalType}. Cancelando.`);
        return { success: false, error: 'INVALID_SIGNAL_TYPE' };
      }

      const side = signalType === 'LONG' ? 'buy' : 'sell';

      // ── TRAVAS DE SEGURANÇA (RISK MANAGEMENT) ──────────────
      
      // 1. Verificar se já existe posição aberta neste símbolo
      const positions = await this.exchange.fetchPositions([symbol]);
      const hasPosition = positions.some(p => parseFloat(p.contracts || p.size) !== 0);
      
      if (hasPosition) {
        logger.warn(`[EXECUTOR] Já existe uma posição aberta para ${symbol}. Ignorando novo sinal.`);
        return { success: false, error: 'ALREADY_OPEN' };
      }

      // 2. Limite de Posições Simultâneas (Evitar que o bot compre "tudo")
      const allPositions = await this.exchange.fetchPositions();
      const activePositionsCount = allPositions.filter(p => parseFloat(p.contracts || p.size) !== 0).length;
      const maxPositions = parseInt(process.env.MAX_CONCURRENT_TRADES || '3');

      if (activePositionsCount >= maxPositions) {
        logger.warn(`[EXECUTOR] Limite de ${maxPositions} posições atingido. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'MAX_POSITIONS_REACHED' };
      }

      
      // 1. Configurar Alavancagem (Trava de Segurança 3x)
      try {
        await this.exchange.setLeverage(3, symbol);
        logger.info(`[BEBEL] Alavancagem ajustada para 3x em ${symbol}`);
      } catch (e) {
        logger.warn(`[EXECUTOR] Não foi possível ajustar alavancagem: ${e.message}`);
      }

      // 2. Obter saldo Futuros
      const balance = await this.exchange.fetchBalance({ type: 'future' });
      const usdtBalance = balance.total.USDT || 0;
      
      // 3. Cálculo de Tamanho (Risco parametrizado pelo usuário)
      const riskFromEnv = parseFloat(process.env.RISK_PER_TRADE || '2');
      const riskPct = riskFromEnv / 100; 
      const leverage = 3;
      const amountInUsdt = usdtBalance * riskPct * leverage;
      
      if (amountInUsdt < 11) {
        logger.warn(`[EXECUTOR] Saldo insuficiente para trade mínimo em Futuros (USDT: ${amountInUsdt.toFixed(2)})`);
        return { success: false, error: 'LOW_BALANCE' };
      }

      const ticker = await this.exchange.fetchTicker(symbol);
      const rawAmount = amountInUsdt / ticker.last;
      const amount = this.exchange.amountToPrecision(symbol, rawAmount);

      logger.info(`[EXECUTOR] 🚀 [FUTUROS] Enviando ${side.toUpperCase()} ${symbol} | Qtd: ${amount}`);

      // 4. Ordem de Entrada (Market para garantir execução no sinal)
      const order = await this.exchange.createOrder(symbol, 'market', side, amount);
      
      logger.info(`[BEBEL] ✅ Ordem de FUTUROS executada ID: ${order.id}`);

      // 5. Ordem de Stop Loss (Essencial em Futuros)
      if (signal.tradeStrategy?.stopLoss) {
        const stopSide = side === 'buy' ? 'sell' : 'buy';
        let rawStopPrice = signal.tradeStrategy.stopLoss;

        // Proteção extra: Garantir que o SL não esteja colado no preço de entrada (mínimo 0.3% de distância)
        const entryPrice = ticker.last;
        const dist = Math.abs(entryPrice - rawStopPrice) / entryPrice;
        if (dist < 0.003) {
          rawStopPrice = side === 'buy' ? entryPrice * 0.995 : entryPrice * 1.005;
          logger.warn(`[BEBEL] SL muito próximo da entrada. Ajustando para margem de segurança de 0.5% em ${symbol}`);
        }

        const stopPrice = this.exchange.priceToPrecision(symbol, rawStopPrice);

        try {
          await this.exchange.createOrder(symbol, 'STOP_MARKET', stopSide, amount, null, {
            stopPrice: stopPrice,
            reduceOnly: true
          });
          logger.info(`[BEBEL] 🛑 Stop Loss posicionado em ${stopPrice}`);
        } catch (e) {
          logger.error(`[BEBEL] Erro crítico ao colocar Stop Loss: ${e.message}`);
          // Fallback: Tenta uma segunda vez com preço mais "limpo" (menos casas decimais)
          try {
             const fallbackStop = parseFloat(stopPrice).toFixed(4);
             await this.exchange.createOrder(symbol, 'STOP_MARKET', stopSide, amount, null, { stopPrice: fallbackStop, reduceOnly: true });
             logger.info(`[BEBEL] 🛑 Stop Loss posicionado via Fallback em ${fallbackStop}`);
          } catch (e2) {
             logger.error(`[BEBEL] Falha total no Stop Loss para ${symbol}. Acompanhe manualmente.`);
          }
        }
      }

      // 6. Ordem de Take Profit
      if (signal.tradeStrategy?.takeProfit) {
        const tpSide = side === 'buy' ? 'sell' : 'buy';
        const tpPrice = this.exchange.priceToPrecision(symbol, signal.tradeStrategy.takeProfit);
        try {
          await this.exchange.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, amount, null, {
            stopPrice: tpPrice,
            reduceOnly: true
          });
          logger.info(`[BEBEL] 🎯 Take Profit posicionado em ${tpPrice}`);
        } catch (e) {
          logger.error(`[BEBEL] Erro ao colocar Take Profit: ${e.message}`);
        }
      }
      
      // 7. Salvar no Histórico (MongoDB) para visualização no App
      try {
        const tradeRecord = new Trade({
          symbol: symbol,
          type: signalType,
          side: side,
          amount: parseFloat(amount),
          entryPrice: ticker.last,
          stopLoss: signal.tradeStrategy?.stopLoss,
          takeProfit: signal.tradeStrategy?.takeProfit,
          score: signal.confidenceScore,
          reason: signal.reason || 'Sinal institucional SMC',
          riskLevel: signal.riskLevel,
          mode: this.isTestMode ? 'TEST' : 'REAL',
          orderId: order.id,
          status: 'OPEN'
        });
        await tradeRecord.save();
        logger.info(`[BEBEL] 📊 Trade registrado no histórico do banco de dados.`);
      } catch (dbErr) {
        logger.error(`[EXECUTOR] Erro ao salvar histórico: ${dbErr.message}`);
      }

      return { success: true, orderId: order.id };
    } catch (error) {
      logger.error(`[EXECUTOR] ERRO NA EXECUÇÃO: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Obtém informações reais da conta (Saldo Futuros)
   */
  async getAccountInfo() {
    if (!this.exchange || this.isTestMode) {
      return { success: false, mode: 'simulation' };
    }

    try {
      const balance = await this.exchange.fetchBalance({ type: 'future' });
      const usdtBalance = balance.total.USDT || 0;
      
      // Também podemos buscar posições abertas para mostrar no painel futuramente
      const positions = await this.exchange.fetchPositions();
      const activePositions = positions.filter(p => parseFloat(p.contracts || p.size) !== 0);

      return {
        success: true,
        balance: usdtBalance,
        activePositionsCount: activePositions.length,
        mode: 'real'
      };
    } catch (error) {
      logger.error(`[EXECUTOR] Erro ao buscar info da conta: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

export const binanceExecutor = new BinanceExecutor();
