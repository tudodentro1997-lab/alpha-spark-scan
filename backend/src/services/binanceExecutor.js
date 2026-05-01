import { exchange } from './exchange.js';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';

/**
 * ═══════════════════════════════════════════════════════
 *   BEBEL — BINANCE EXECUTION ENGINE (v2.2)
 *   Responsável por converter sinais em ordens REAIS.
 * ═══════════════════════════════════════════════════════
 */

class BinanceExecutor {
  constructor() {
    this.exchange = null;
    this.activeMonitors = new Map(); // Para monitoramento de software (fallback)
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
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
      // Usamos a instância centralizada já inicializada no ExchangeService
      // Isso economiza MUITA RAM pois não carregamos os mercados duas vezes.
      this.exchange = exchange.binanceFutures;

      const isTestMode = await this.getIsTestMode();
      logger.info(`[BEBEL] Conector unificado inicializado. Modo: ${isTestMode ? 'TESTE' : 'REAL'}`);
    } catch (error) {
      logger.error(`[BEBEL] Falha na unificação do conector: ${error.message}`);
    }
  }

  /**
   * Força a reinicialização das chaves API (chamado após salvar novas chaves)
   */
  async reinit() {
    logger.info('[BEBEL] Atualizando credenciais da exchange...');
    exchange.refreshClients(); // Garante que o serviço de exchange recarregue as chaves do process.env
    
    try {
      const { geminiService } = await import('./analysis/geminiService.js');
      geminiService.reinit();
    } catch (e) {
      logger.warn(`[BEBEL] Não foi possível reiniciar GeminiService: ${e.message}`);
    }

    await this.init();
  }

  /**
   * CÁLCULO DE LOTE POR RISCO REAL (FASE 3)
   */
  calculatePositionSize(usdtBalance, riskPercentage, entry, stop) {
    const riskUSD = usdtBalance * (riskPercentage / 100);
    const riskPerUnit = Math.abs(entry - stop);
    if (riskPerUnit === 0) return 0;
    return riskUSD / riskPerUnit;
  }

  /**
   * BLINDAGEM DE STOP LOSS (FASE 2)
   */
  async ensureStopLoss(symbol, side, stopPrice, amount) {
    let attempts = 0;
    const stopSide = side === 'buy' ? 'sell' : 'buy';
    const precisionStop = this.exchange.priceToPrecision(symbol, stopPrice);

    while (attempts < 5) {
      try {
        // Verificar se já existe ordem de stop
        const openOrders = await this.exchange.fetchOpenOrders(symbol);
        const hasStop = openOrders.some(o => o.type.includes('STOP') && o.side === stopSide);
        
        if (hasStop) {
          logger.info(`[BEBEL] ✅ Verificação: Stop Loss já posicionado para ${symbol}`);
          return true;
        }

        logger.warn(`[BEBEL] 🛡️ Blindagem: Criando Stop Loss para ${symbol} (Tentativa ${attempts + 1})`);
        await this.exchange.createOrder(symbol, 'STOP_MARKET', stopSide, null, null, {
          stopPrice: precisionStop,
          reduceOnly: true,
          closePosition: true,
          workingType: 'MARK_PRICE'
        });
        return true;
      } catch (e) {
        attempts++;
        logger.error(`[BEBEL] Erro na blindagem de SL (${symbol}): ${e.message}`);
        await this.sleep(2000);
      }
    }

    // Fallback Extremo: Fechar posição se não conseguir colocar Stop
    logger.error(`[BEBEL] 🚨 FALHA CRÍTICA: Não foi possível blindar o Stop Loss de ${symbol}. Executando FECHAMENTO DE EMERGÊNCIA.`);
    try {
      await this.exchange.createOrder(symbol, 'market', stopSide, amount, null, { reduceOnly: true });
    } catch (e) {
      logger.error(`[BEBEL] 💀 ERRO NO FECHAMENTO DE EMERGÊNCIA: ${e.message}`);
      logger.error(`[CRITICAL ALERT] 🚨 POSIÇÃO EM ${symbol} TOTALMENTE DESPROTEGIDA! INTERVENÇÃO MANUAL NECESSÁRIA IMEDIATAMENTE! 🚨`);
    }
    return false;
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
      // Normalização institucional do símbolo para Futuros
      const symbol = exchange.normalizeSymbol(signal.symbol, 'futures');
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
      const availableBalance = balance.free.USDT || 0;
      
      // 3. Cálculo de Tamanho (FASE 3: Lote por Risco Real)
      const ticker = await this.exchange.fetchTicker(symbol);
      const entryPrice = ticker.last;
      const stopPriceSignal = signal.tradeStrategy?.stopLoss || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02);
      
      const riskFromEnv = parseFloat(process.env.RISK_PER_TRADE || '2'); // 2% de risco
      const rawAmount = this.calculatePositionSize(usdtBalance, riskFromEnv, entryPrice, stopPriceSignal);
      const amount = this.exchange.amountToPrecision(symbol, rawAmount);

      // Verificação de Margem Disponível (Sanity Check)
      const estimatedCost = parseFloat(amount) * entryPrice;
      if (estimatedCost > availableBalance) {
        logger.warn(`[BEBEL] ⚠️ Saldo disponível insuficiente ($${availableBalance.toFixed(2)}) para abrir posição de $${estimatedCost.toFixed(2)}. Reduzindo lote...`);
        // Opcional: Poderíamos reduzir o lote aqui, mas por segurança vamos apenas avisar e tentar o que for possível se estiver acima do mínimo.
      }

      // Verificação Rigorosa de Spread (Anti-Slippage Institucional)
      const book = await this.exchange.fetchOrderBook(symbol, 5);
      const bestAsk = book.asks[0]?.[0];
      const bestBid = book.bids[0]?.[0];
      
      if (!bestAsk || !bestBid) {
        logger.warn(`[BEBEL] ⚠️ Livro de ofertas vazio para ${symbol}. Cancelando entrada para evitar slippage.`);
        return { success: false, error: 'EMPTY_ORDER_BOOK' };
      }
      
      const spread = ((bestAsk - bestBid) / bestBid) * 100;
      
      if (spread > 0.3) {
        logger.warn(`[BEBEL] ⚠️ Spread abusivo detectado no Order Book (${spread.toFixed(2)}%). Cancelando Market Order em ${symbol} para evitar slippage fatal.`);
        return { success: false, error: 'HIGH_SPREAD' };
      }

      if (parseFloat(amount) <= 0 || (parseFloat(amount) * entryPrice) < 10) {
        logger.warn(`[EXECUTOR] Lote calculado insuficiente ($${(parseFloat(amount) * entryPrice).toFixed(2)}) em ${symbol}. Saldo Wallet: $${usdtBalance.toFixed(2)}, Risco: ${riskFromEnv}%`);
        return { success: false, error: 'LOW_BALANCE' };
      }

      if (estimatedCost > availableBalance) {
        logger.error(`[EXECUTOR] Bloqueio de Margem: Custo estimado $${estimatedCost.toFixed(2)} excede saldo disponível $${availableBalance.toFixed(2)}.`);
        return { success: false, error: 'INSUFFICIENT_MARGIN' };
      }

      logger.info(`[EXECUTOR] 🚀 [PRO] Enviando ${side.toUpperCase()} ${symbol} | Qtd: ${amount} | Risco: ${riskFromEnv}% ($${(usdtBalance * riskFromEnv / 100).toFixed(2)})`);

      // 4. Ordem de Entrada
      const order = await this.exchange.createOrder(symbol, 'market', side, amount);
      logger.info(`[BEBEL] ✅ Posição aberta ID: ${order.id}`);

      // 5. Blindagem de Stop Loss (FASE 2)
      this.ensureStopLoss(symbol, side, stopPriceSignal, amount);

      // 6. Take Profit em Escada (FASE 3)
      if (signal.tradeStrategy?.takeProfit) {
        const tpSide = side === 'buy' ? 'sell' : 'buy';
        const tp1 = signal.tradeStrategy.takeProfit;
        const tp2 = signal.tradeStrategy.takeProfit2 || (side === 'buy' ? tp1 * 1.01 : tp1 * 0.99);
        const tp3 = signal.tradeStrategy.takeProfit3 || (side === 'buy' ? tp2 * 1.01 : tp2 * 0.99);

        const targets = [
          { price: tp1, pct: 0.50, label: 'TP1 (50%)' },
          { price: tp2, pct: 0.25, label: 'TP2 (25%)' },
          { price: tp3, pct: 0.25, label: 'TP3 (Runner)' }
        ];

        for (const target of targets) {
          try {
            const targetPrice = this.exchange.priceToPrecision(symbol, target.price);
            const targetAmount = this.exchange.amountToPrecision(symbol, parseFloat(amount) * target.pct);
            
            if (parseFloat(targetAmount) <= 0) continue;

            await this.exchange.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, targetAmount, null, {
              stopPrice: targetPrice,
              reduceOnly: true,
              workingType: 'MARK_PRICE'
            });
            logger.info(`[BEBEL] 🎯 Alvo ${target.label} posicionado em ${targetPrice}`);
          } catch (e) {
            logger.error(`[BEBEL] Erro ao colocar ${target.label}: ${e.message}`);
          }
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

        // 🤖 Registrar log oficial da Bebel (Filtro solicitado: Apenas Trades)
        try {
          const { BotLog } = await import('../models/BotLog.js');
          await BotLog.create({
            type: 'INFO',
            message: `🤖 Ordem executada em ${symbol} (${signalType}) - Sinal de Elite!`,
            timestamp: new Date()
          });
        } catch (logErr) {
          logger.error(`[EXECUTOR] Erro ao salvar log de trade: ${logErr.message}`);
        }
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
              // Lógica de Trailing Stop e Breakeven (FASE 3)
              const ticker = await this.exchange.fetchTicker(trade.symbol);
              const currentPrice = ticker.last;
              
              const risk = Math.abs(trade.entryPrice - trade.stopLoss);
              const move = trade.type === 'LONG' ? (currentPrice - trade.entryPrice) : (trade.entryPrice - currentPrice);

              // 1. Mover para Breakeven após 1.5R de lucro
              if (!trade.breakevenApplied && move > (risk * 1.5)) {
                logger.info(`[BEBEL] 🛡️ 1.5R atingido em ${trade.symbol}. Movendo para Breakeven.`);
                
                try {
                  const side = trade.side === 'buy' ? 'sell' : 'buy';
                  await this.exchange.cancelAllOrders(trade.symbol, { params: { stopPrice: trade.stopLoss } });
                  
                  const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0005 : trade.entryPrice * 0.9995;
                  const precisionPrice = this.exchange.priceToPrecision(trade.symbol, bePrice);
                  
                  await this.exchange.createOrder(trade.symbol, 'STOP_MARKET', side, null, null, {
                    stopPrice: precisionPrice,
                    reduceOnly: true,
                    closePosition: true,
                    workingType: 'MARK_PRICE'
                  });
                  
                  trade.breakevenApplied = true;
                  trade.stopLoss = bePrice;
                  await trade.save();
                } catch (beErr) {
                  logger.error(`[BEBEL] Falha ao mover para Breakeven: ${beErr.message}`);
                }
              }

              // 2. Trailing Stop após TP1 (Proteção de Lucro)
              if (trade.breakevenApplied && move > (risk * 2.5)) {
                 // Lógica simplificada de trail: manter 1R de distância do preço atual
                 const newStop = trade.type === 'LONG' ? currentPrice - risk : currentPrice + risk;
                 if ((trade.type === 'LONG' && newStop > trade.stopLoss) || (trade.type === 'SHORT' && newStop < trade.stopLoss)) {
                    logger.info(`[BEBEL] 👣 Trailing Stop em ${trade.symbol}: ${newStop.toFixed(4)}`);
                    try {
                      const side = trade.side === 'buy' ? 'sell' : 'buy';
                      await this.exchange.cancelAllOrders(trade.symbol, { params: { stopPrice: trade.stopLoss } });
                      const precisionPrice = this.exchange.priceToPrecision(trade.symbol, newStop);
                      await this.exchange.createOrder(trade.symbol, 'STOP_MARKET', side, null, null, { stopPrice: precisionPrice, reduceOnly: true, closePosition: true });
                      trade.stopLoss = newStop;
                      await trade.save();
                    } catch (e) {
                      logger.error(`[BEBEL] Erro no Trailing: ${e.message}`);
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
