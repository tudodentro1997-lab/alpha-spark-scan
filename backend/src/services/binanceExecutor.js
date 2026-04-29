import ccxt from 'ccxt';
// As variáveis de ambiente são carregadas globalmente no server.js
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';

/**
 * ═══════════════════════════════════════════════════════
 *   BEBEL — BINANCE EXECUTION ENGINE (v2.1)
 *   Responsável por converter sinais em ordens REAIS.
 * ═══════════════════════════════════════════════════════
 */

class BinanceExecutor {
  constructor() {
    this.exchange = null;
  }

  // Getter dinâmico para garantir que o modo mude instantaneamente via App
  async getIsTestMode() {
    try {
      const { Settings } = await import('../models/Settings.js');
      const mode = await Settings.findOne({ key: 'trading_mode' });
      return (mode?.value || process.env.TRADING_MODE) !== 'REAL';
    } catch (e) {
      return process.env.TRADING_MODE !== 'REAL';
    }
  }

  async init() {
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

      // Carregar mercados é CRÍTICO para priceToPrecision funcionar
      await this.exchange.loadMarkets();

      const isTestMode = await this.getIsTestMode();
      logger.info(`[BEBEL] Conector inicializado. Modo: ${isTestMode ? 'TESTE' : 'REAL'}`);
    } catch (error) {
      logger.error(`[BEBEL] Falha crítica na inicialização: ${error.message}`);
    }
  }

  /**
   * Força a reinicialização das chaves API (chamado após salvar novas chaves)
   */
  async reinit() {
    logger.info('[BEBEL] Atualizando credenciais da exchange...');
    await this.init();
  }

  async executeTrade(signal) {
    if (!signal || signal.signal === 'NO_TRADE') return;

    logger.info(`[BEBEL] 🎯 Novo sinal recebido: ${signal.symbol} | ${signal.signal} | Score: ${signal.confidenceScore}`);

    const isTestMode = await this.getIsTestMode();
    // Se estiver em modo teste, apenas logamos a intenção
    if (isTestMode) {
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
          await this.exchange.createOrder(symbol, 'STOP_MARKET', stopSide, null, null, {
            stopPrice: stopPrice,
            reduceOnly: true,
            closePosition: true,
            workingType: 'MARK_PRICE'
          });
          logger.info(`[BEBEL] 🛑 Stop Loss posicionado em ${stopPrice}`);
        } catch (e) {
          logger.error(`[BEBEL] Erro crítico ao colocar Stop Loss: ${e.message}`);
          // Fallback: Tenta uma segunda vez com preço mais "limpo" (menos casas decimais)
          try {
             const fallbackStop = parseFloat(stopPrice).toFixed(4);
             await this.exchange.createOrder(symbol, 'STOP_MARKET', stopSide, null, null, { stopPrice: fallbackStop, reduceOnly: true, closePosition: true });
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
          await this.exchange.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, null, null, {
            stopPrice: tpPrice,
            reduceOnly: true,
            closePosition: true,
            workingType: 'MARK_PRICE'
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
          mode: isTestMode ? 'TEST' : 'REAL',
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
   * Sincroniza posições abertas no banco com a realidade da exchange
   */
  async syncPositions() {
    try {
      const openTrades = await Trade.find({ status: 'OPEN' });
      if (openTrades.length === 0) return;

      const isTestMode = await this.getIsTestMode();
      
      for (const trade of openTrades) {
        try {
          if (trade.mode === 'REAL' && this.exchange) {
            // Verificar posição real na Binance
            const symbol = trade.symbol;
            const positions = await this.exchange.fetchPositions([symbol]);
            const pos = positions.find(p => p.symbol === symbol || p.info.symbol === symbol.replace('/', ''));
            
            const contracts = parseFloat(pos?.contracts || pos?.size || 0);
            
            if (contracts === 0) {
              // Posição fechada na Binance!
              logger.info(`[BEBEL] Detectado fechamento de posição real: ${symbol}`);
              
              const trades = await this.exchange.fetchMyTrades(symbol, undefined, 5);
              const lastTrade = trades[trades.length - 1];
              
              trade.status = 'CLOSED';
              trade.pnl = lastTrade ? parseFloat(lastTrade.fee?.cost || 0) : 0;
              await trade.save();
            } else {
              // Lógica de Breakeven Automático (Proteção de Lucro)
              const ticker = await this.exchange.getClient('binance', 'futures').fetchTicker(trade.symbol);
              if (!trade.breakevenApplied && trade.takeProfit && trade.stopLoss) {
                const progress = trade.type === 'LONG' 
                  ? (ticker.last - trade.entryPrice) / (trade.takeProfit - trade.entryPrice)
                  : (trade.entryPrice - ticker.last) / (trade.entryPrice - trade.takeProfit);

                if (progress >= 0.5) { 
                  logger.info(`[BEBEL] 🛡️ 50% do alvo atingido em ${trade.symbol}. Movendo Stop para Breakeven.`);
                  
                  // No modo REAL, atualiza a ordem na Binance
                  try {
                    const side = trade.side === 'buy' ? 'sell' : 'buy';
                    // Cancelar stops anteriores
                    await this.exchange.getClient('binance', 'futures').cancelAllOrders(trade.symbol, { params: { stopPrice: trade.stopLoss } });
                    
                    // Novo Stop no preço de entrada (ajustado para taxas)
                    const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0005 : trade.entryPrice * 0.9995;
                    const precisionPrice = this.exchange.priceToPrecision(trade.symbol, bePrice);
                    
                    await this.exchange.getClient('binance', 'futures').createOrder(trade.symbol, 'STOP_MARKET', side, null, null, {
                      stopPrice: precisionPrice,
                      reduceOnly: true,
                      closePosition: true,
                      workingType: 'MARK_PRICE'
                    });
                    
                    trade.breakevenApplied = true;
                    trade.stopLoss = bePrice;
                    await trade.save();
                    logger.info(`[BEBEL] ✅ Stop movido para Breakeven em ${precisionPrice}`);
                  } catch (beErr) {
                    logger.error(`[BEBEL] Falha ao mover para Breakeven: ${beErr.message}`);
                  }
                }
              }
            }
          } else if (trade.mode === 'TEST') {
            // Simulação de fechamento por preço
            const ticker = await this.exchange?.fetchTicker(trade.symbol).catch(() => null);
            if (!ticker) continue;

            const currentPrice = ticker.last;
            let shouldClose = false;
            let pnl = 0;

            if (trade.type === 'LONG') {
              if (trade.takeProfit && currentPrice >= trade.takeProfit) {
                shouldClose = true;
                pnl = (trade.takeProfit - trade.entryPrice) * trade.amount;
              } else if (trade.stopLoss && currentPrice <= trade.stopLoss) {
                shouldClose = true;
                pnl = (trade.stopLoss - trade.entryPrice) * trade.amount;
              }
              
              // Breakeven Simulado
              if (!trade.breakevenApplied && trade.takeProfit && currentPrice >= (trade.entryPrice + (trade.takeProfit - trade.entryPrice) * 0.5)) {
                trade.stopLoss = trade.entryPrice;
                trade.breakevenApplied = true;
                await trade.save();
                logger.info(`[BEBEL] [SIM] 🛡️ Breakeven aplicado em ${trade.symbol}`);
              }
            } else {
              if (trade.takeProfit && currentPrice <= trade.takeProfit) {
                shouldClose = true;
                pnl = (trade.entryPrice - trade.takeProfit) * trade.amount;
              } else if (trade.stopLoss && currentPrice >= trade.stopLoss) {
                shouldClose = true;
                pnl = (trade.entryPrice - trade.stopLoss) * trade.amount;
              }

              // Breakeven Simulado
              if (!trade.breakevenApplied && trade.takeProfit && currentPrice <= (trade.entryPrice - (trade.entryPrice - trade.takeProfit) * 0.5)) {
                trade.stopLoss = trade.entryPrice;
                trade.breakevenApplied = true;
                await trade.save();
                logger.info(`[BEBEL] [SIM] 🛡️ Breakeven aplicado em ${trade.symbol}`);
              }
            }

            if (shouldClose) {
              trade.status = 'CLOSED';
              trade.pnl = pnl;
              await trade.save();
              logger.info(`[BEBEL] [SIM] Trade em ${trade.symbol} fechado @ ${currentPrice}. PnL: ${pnl.toFixed(2)}`);
            }
          }
        } catch (innerErr) {
          logger.error(`[SYNC] Erro ao sincronizar ${trade.symbol}: ${innerErr.message}`);
        }
      }
    } catch (err) {
      logger.error(`[SYNC] Erro fatal na sincronização: ${err.message}`);
    }
  }

  async getAccountInfo() {
    const isTestMode = await this.getIsTestMode();
    if (!this.exchange) {
      return { success: false, mode: 'simulation', reason: 'Exchange não inicializada' };
    }

    if (isTestMode) {
      return { success: false, mode: 'simulation', reason: 'Bot em modo TESTE' };
    }

    try {
      const balance = await this.exchange.fetchBalance({ type: 'future' });
      
      // No CCXT para Binance, balance.total.USDT é o saldo da carteira (Wallet Balance)
      // balance.free.USDT é o saldo disponível (Available Margin)
      const walletBalance = balance.total?.USDT || 0;
      const availableBalance = balance.free?.USDT || 0;
      
      // Se balance.total.USDT for 0, tentamos pegar do 'info' bruto que a Binance retorna
      let finalBalance = walletBalance;
      if (finalBalance === 0 && balance.info && balance.info.assets) {
        const usdtAsset = balance.info.assets.find(a => a.asset === 'USDT');
        if (usdtAsset) {
          finalBalance = parseFloat(usdtAsset.walletBalance || usdtAsset.marginBalance || 0);
        }
      }

      logger.info(`[BEBEL] Saldo real recuperado: Wallet=$${finalBalance.toFixed(2)} | Disponível=$${availableBalance.toFixed(2)}`);

      return {
        success: true,
        balance: finalBalance,
        available: availableBalance,
        mode: 'real',
        timestamp: Date.now()
      };
    } catch (error) {
      logger.error(`[EXECUTOR] Erro ao buscar info da conta: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

export const binanceExecutor = new BinanceExecutor();
