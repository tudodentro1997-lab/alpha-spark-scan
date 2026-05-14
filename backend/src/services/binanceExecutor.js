import { exchange } from './exchange.js';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';
import { riskGuard } from './riskGuard.js';
import { telegramService } from './telegramService.js';
import { sessionFilter } from './analysis/sessionFilter.js';
import { Settings } from '../models/Settings.js';
import { calculateATR } from './analysis/smartMoney.js';
import { recordTradeOutcome } from './signalJournal.js';

/**
 * ═══════════════════════════════════════════════════════
 *   BEBEL — BINANCE EXECUTION ENGINE (v2.3 - Patched)
 *   Responsável por converter sinais em ordens REAIS.
 * ═══════════════════════════════════════════════════════
 */

class BinanceExecutor {
  constructor() {
    // ✅ FIX: Não guardamos referência direta — usamos getter dinâmico
    this.activeMonitors = new Map();
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  // ✅ FIX: Getter dinâmico — sempre aponta para o cliente atual, mesmo após refreshClients()
  get client() {
    return exchange.binanceFutures;
  }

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
      if (!exchange.binanceFutures) {
        throw new Error('binanceFutures não inicializado no ExchangeService');
      }
      const isTestMode = await this.getIsTestMode();
      logger.info(`[BEBEL] Conector unificado inicializado. Modo: ${isTestMode ? 'TESTE' : 'REAL'}`);

      // Inicializar Risk Guard com dados do MongoDB (recovery após restart)
      await riskGuard.initFromDatabase();
    } catch (error) {
      logger.error(`[BEBEL] Falha na unificação do conector: ${error.message}`);
    }
  }

  async reinit() {
    logger.info('[BEBEL] Atualizando credenciais da exchange...');
    exchange.refreshClients();

    try {
      const { geminiService } = await import('./analysis/geminiService.js');
      geminiService.reinit();
    } catch (e) {
      logger.warn(`[BEBEL] Não foi possível reiniciar GeminiService: ${e.message}`);
    }

    await this.init();
  }

  /**
   * CÁLCULO DE LOTE POR RISCO REAL
   */
  calculatePositionSize(usdtBalance, riskPercentage, entry, stop) {
    const riskUSD = usdtBalance * (riskPercentage / 100);
    const riskPerUnit = Math.abs(entry - stop);
    if (riskPerUnit === 0) return 0;
    return riskUSD / riskPerUnit;
  }

  /**
   * ✅ FIX: BLINDAGEM DE STOP LOSS — cancelar APENAS a ordem de stop antiga, não os TPs
   */
  async ensureStopLoss(symbol, side, stopPrice, amount, oldStopPrice = null) {
    let attempts = 0;
    const stopSide = side === 'buy' ? 'sell' : 'buy';
    const precisionStop = this.client.priceToPrecision(symbol, stopPrice);
    const isStopOrder = (o) =>
      (o.type?.includes('STOP') || o.type === 'stop_market') &&
      o.side === stopSide &&
      !o.type?.includes('TAKE_PROFIT');

    while (attempts < 5) {
      try {
        const openOrders = await this.client.fetchOpenOrders(symbol);

        // ✅ FIX: Verifica existência de STOP específico (não TPs)
        const hasStop = openOrders.some(isStopOrder);

        if (hasStop && !oldStopPrice) {
          logger.info(`[BEBEL] ✅ Verificação: Stop Loss já posicionado para ${symbol}`);
          return true;
        }

        let stopAmount = Number(amount) > 0 ? Number(amount) : null;
        if (oldStopPrice && !stopAmount) {
          const positions = await this.client.fetchPositions([symbol]).catch(() => []);
          const pos = positions.find(p =>
            p.symbol === symbol ||
            p.info?.symbol === symbol.replace('/', '')
          );
          const contracts = Math.abs(parseFloat(pos?.contracts || pos?.size || pos?.info?.positionAmt || 0));
          if (Number.isFinite(contracts) && contracts > 0) stopAmount = contracts;
        }

        const useClosePosition = !oldStopPrice || !(Number(stopAmount) > 0);
        const orderAmount = useClosePosition ? null : this.client.amountToPrecision(symbol, stopAmount);
        const stopParams = {
          stopPrice: precisionStop,
          closePosition: useClosePosition,
          workingType: 'MARK_PRICE'
        };
        if (!useClosePosition) {
          stopParams.reduceOnly = true;
          stopParams.closePosition = false;
        }

        logger.warn(`[BEBEL] 🛡️ Blindagem: Criando/atualizando Stop Loss para ${symbol} (Tentativa ${attempts + 1})`);
        const newStopOrder = await this.client.createOrder(symbol, 'STOP_MARKET', stopSide, orderAmount, null, stopParams);

        if (oldStopPrice) {
          const updatedOpenOrders = await this.client.fetchOpenOrders(symbol).catch(() => openOrders);
          const oldStopOrder = updatedOpenOrders.find(o => {
            if (!isStopOrder(o)) return false;
            if (newStopOrder?.id && o.id === newStopOrder.id) return false;
            const orderStop = parseFloat(o.stopPrice || o.info?.stopPrice || 0);
            return orderStop > 0 && Math.abs(orderStop - oldStopPrice) / oldStopPrice < 0.001;
          });
          if (oldStopOrder) {
            await this.client.cancelOrder(oldStopOrder.id, symbol);
            logger.info(`[BEBEL] 🗑️ Stop Loss antigo cancelado somente apos novo SL confirmado (ID: ${oldStopOrder.id})`);
          }
        }
        return true;
      } catch (e) {
        attempts++;
        logger.error(`[BEBEL] Erro na blindagem de SL (${symbol}): ${e.message}`);
        await this.sleep(2000);
      }
    }

    if (oldStopPrice) {
      logger.error(`[BEBEL] 🚨 Falha ao mover Stop Loss de ${symbol}. Mantendo stop antigo ativo; sem fechamento emergencial para evitar cancelamento prematuro.`);
      return false;
    }

    logger.error(`[BEBEL] 🚨 FALHA CRÍTICA: Não foi possível blindar o Stop Loss de ${symbol}. Executando FECHAMENTO DE EMERGÊNCIA.`);
    try {
      if (Number(amount) > 0) {
        await this.client.createOrder(symbol, 'market', stopSide, amount, null, { reduceOnly: true });
      }
    } catch (e) {
      logger.error(`[BEBEL] 💀 ERRO NO FECHAMENTO DE EMERGÊNCIA: ${e.message}`);
      logger.error(`[CRITICAL ALERT] 🚨 POSIÇÃO EM ${symbol} TOTALMENTE DESPROTEGIDA! INTERVENÇÃO MANUAL NECESSÁRIA! 🚨`);
    }
    return false;
  }


  async executeTrade(signal) {
    if (!signal || signal.signal === 'NO_TRADE' || signal.rawSignal === 'NO_TRADE') return;

    const executionBlockers = signal.executionBlockers || [];
    const hasPureMathematicalTarget = signal.tradeStrategy?.tpSource === 'Mathematical RR 3:1'
      && signal.tradeStrategy?.hasStructuralTarget !== true;
    if (signal.isExecutable !== true || signal.signalStage !== 'EXECUTABLE' || hasPureMathematicalTarget || executionBlockers.length > 0) {
      const reason = executionBlockers[0] || (hasPureMathematicalTarget ? 'MATHEMATICAL_TP_NOT_EXECUTABLE' : 'SIGNAL_NOT_EXECUTABLE');
      logger.warn(`[BEBEL] Sinal bloqueado antes da execucao: ${reason}`);
      return { success: false, error: 'SIGNAL_NOT_EXECUTABLE', reason };
    }

    logger.info(`[BEBEL] 🎯 Novo sinal recebido: ${signal.symbol} | ${signal.signal} | Score: ${signal.confidenceScore}`);

    // ── RISK GUARD: verificar se pode operar ──────────────
    const riskCheck = riskGuard.canTrade();
    if (!riskCheck.allowed) {
      logger.warn(`[BEBEL] 🚫 Trade bloqueado pelo Risk Guard: ${riskCheck.reason}`);
      return { success: false, error: 'RISK_GUARD_BLOCKED', reason: riskCheck.reason };
    }

    // ── SESSION FILTER: verificar qualidade do horário ────
    const sessionCheck = sessionFilter.isGoodTradingTime({ strict: false });
    logger.info(`[BEBEL] ${sessionCheck.session.emoji} Sessão atual: ${sessionCheck.session.name} (qualidade: ${sessionCheck.session.quality})`);
    if (!sessionCheck.allowed) {
      logger.warn(`[BEBEL] ⏰ Horário desfavorável: ${sessionCheck.reason}`);
      return { success: false, error: 'BAD_SESSION', reason: sessionCheck.reason };
    }

    const isTestMode = await this.getIsTestMode();
    if (isTestMode) {
      logger.info(`[SIMULAÇÃO] Executaria ${signal.signal} em ${signal.symbol} @ ${signal.price}`);
      logger.info(`[SIMULAÇÃO] Stop Loss: ${signal.tradeStrategy?.stopLoss} | TP: ${signal.tradeStrategy?.takeProfit}`);
      return { success: true, mode: 'simulation' };
    }

    if (!this.client) {
      logger.error('[EXECUTOR] Exchange não inicializada. Verifique as chaves API.');
      return { success: false, error: 'API_MISSING' };
    }

    try {
      const symbol = exchange.normalizeSymbol(signal.symbol, 'futures');
      const signalType = signal.rawSignal || signal.signal;

      if (signalType !== 'LONG' && signalType !== 'SHORT') {
        logger.warn(`[EXECUTOR] Sinal inválido para execução real: ${signalType}. Cancelando.`);
        return { success: false, error: 'INVALID_SIGNAL_TYPE' };
      }

      const side = signalType === 'LONG' ? 'buy' : 'sell';

      const reentryBlock = await Trade.findOne({
        symbol,
        reentryBlockedUntil: { $gt: new Date() }
      }).sort({ reentryBlockedUntil: -1 });

      if (reentryBlock) {
        logger.warn(`[EXECUTOR] Reentrada bloqueada pelo TradeMonitorEngine em ${symbol} ate ${new Date(reentryBlock.reentryBlockedUntil).toLocaleTimeString('pt-BR')}.`);
        return { success: false, error: 'TRADE_MONITOR_REENTRY_BLOCKED', reason: 'Reentrada bloqueada apos reversao provavel.' };
      }

      // ── TRAVAS DE SEGURANÇA ─────────────────────────────────
      const positions = await this.client.fetchPositions([symbol]);
      const hasPosition = positions.some(p => parseFloat(p.contracts || p.size) !== 0);

      if (hasPosition) {
        logger.warn(`[EXECUTOR] Já existe uma posição aberta para ${symbol}. Ignorando novo sinal.`);
        return { success: false, error: 'ALREADY_OPEN' };
      }

      const allPositions = await this.client.fetchPositions();
      const activePositionsCount = allPositions.filter(p => parseFloat(p.contracts || p.size) !== 0).length;
      
      const riskConfig = await Settings.findOne({ key: 'risk_config' });
      const maxPositions = parseInt(riskConfig?.value?.maxConcurrentTrades || process.env.MAX_CONCURRENT_TRADES || '3');

      if (activePositionsCount >= maxPositions) {
        logger.warn(`[EXECUTOR] Limite de ${maxPositions} posições atingido. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'MAX_POSITIONS_REACHED' };
      }

      // ✅ FIX V3.0: Trava de Correlação Direcional (Usando o banco de dados para precisão do lado)
      const openDbTrades = await Trade.find({ status: 'OPEN', mode: isTestMode ? 'TEST' : 'REAL' });
      const sameDirectionCount = openDbTrades.filter(t => t.type === signalType).length;
      
      // Máximo de 2 posições na mesma direção
      if (sameDirectionCount >= 2) {
        logger.warn(`[EXECUTOR] 🛡️ Trava de Correlação: Já existem ${sameDirectionCount} posições abertas na direção ${signalType}. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'DIRECTIONAL_LIMIT_REACHED' };
      }

      // ✅ FIX V3.0: Tilt Guard (Pausa por Drawdown Direcional)
      // Checar os últimos 3 trades fechados
      const recentTrades = await Trade.find({ status: 'CLOSED', mode: isTestMode ? 'TEST' : 'REAL' }).sort({ closedAt: -1 }).limit(3);
      if (recentTrades.length >= 2) {
        // Quantos dos recentes foram LOSS na MESMA direção do sinal atual?
        const lastLossesSameDir = recentTrades.filter(t => t.type === signalType && t.pnl < 0);
        if (lastLossesSameDir.length >= 2) {
          const lastLossTime = lastLossesSameDir[0].closedAt;
          const hoursSinceLastLoss = (new Date() - new Date(lastLossTime)) / (1000 * 60 * 60);
          
          if (hoursSinceLastLoss < 4) {
            logger.warn(`[EXECUTOR] 🛑 Tilt Guard Ativado: ${lastLossesSameDir.length} stops recentes em ${signalType}. Pausando operações nessa direção por 4h.`);
            return { success: false, error: 'TILT_GUARD_ACTIVE' };
          }
        }
      }

      // Alavancagem configurável (prioridade para a UI)
      let leverage = parseInt(riskConfig?.value?.leverage || process.env.BINANCE_LEVERAGE || '3');
      if (!Number.isFinite(leverage) || leverage <= 0) leverage = 3;

      // ── TRAVAS DE SEGURANÇA ─────────────────────────────────
      const positions = await this.client.fetchPositions([symbol]);
      const hasPosition = positions.some(p => parseFloat(p.contracts || p.size) !== 0);

      if (hasPosition) {
        logger.warn(`[EXECUTOR] Já existe uma posição aberta para ${symbol}. Ignorando novo sinal.`);
        return { success: false, error: 'ALREADY_OPEN' };
      }

      const allPositions = await this.client.fetchPositions();
      const activePositionsCount = allPositions.filter(p => parseFloat(p.contracts || p.size) !== 0).length;
      
      const riskConfig = await Settings.findOne({ key: 'risk_config' });
      const maxPositions = parseInt(riskConfig?.value?.maxConcurrentTrades || process.env.MAX_CONCURRENT_TRADES || '3');

      if (activePositionsCount >= maxPositions) {
        logger.warn(`[EXECUTOR] Limite de ${maxPositions} posições atingido. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'MAX_POSITIONS_REACHED' };
      }

      // ✅ FIX V3.0: Trava de Correlação Direcional (Usando o banco de dados para precisão do lado)
      const openDbTrades = await Trade.find({ status: 'OPEN', mode: isTestMode ? 'TEST' : 'REAL' });
      const sameDirectionCount = openDbTrades.filter(t => t.type === signalType).length;
      
      // Máximo de 2 posições na mesma direção
      if (sameDirectionCount >= 2) {
        logger.warn(`[EXECUTOR] 🛡️ Trava de Correlação: Já existem ${sameDirectionCount} posições abertas na direção ${signalType}. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'DIRECTIONAL_LIMIT_REACHED' };
      }

      // ✅ FIX V3.0: Tilt Guard (Pausa por Drawdown Direcional)
      // Checar os últimos 3 trades fechados
      const recentTrades = await Trade.find({ status: 'CLOSED', mode: isTestMode ? 'TEST' : 'REAL' }).sort({ closedAt: -1 }).limit(3);
      if (recentTrades.length >= 2) {
        // Quantos dos recentes foram LOSS na MESMA direção do sinal atual?
        const lastLossesSameDir = recentTrades.filter(t => t.type === signalType && t.pnl < 0);
        if (lastLossesSameDir.length >= 2) {
          const lastLossTime = lastLossesSameDir[0].closedAt;
          const hoursSinceLastLoss = (new Date() - new Date(lastLossTime)) / (1000 * 60 * 60);
          
          if (hoursSinceLastLoss < 4) {
            logger.warn(`[EXECUTOR] 🛑 Tilt Guard Ativado: ${lastLossesSameDir.length} stops recentes em ${signalType}. Pausando operações nessa direção por 4h.`);
            return { success: false, error: 'TILT_GUARD_ACTIVE' };
          }
        }
      }

      // Alavancagem configurável (prioridade para a UI)
      let leverage = parseInt(riskConfig?.value?.leverage || process.env.BINANCE_LEVERAGE || '3');
      if (!Number.isFinite(leverage) || leverage <= 0) leverage = 3;

      try {
        await this.client.setLeverage(leverage, symbol);
        logger.info(`[BEBEL] Alavancagem ajustada para ${leverage}x em ${symbol}`);
      } catch (e) {
        logger.warn(`[EXECUTOR] Não foi possível ajustar alavancagem: ${e.message}`);
      }

      const balance = await this.client.fetchBalance({ type: 'future' });
      const usdtBalance = balance.total.USDT || 0;
      const availableBalance = balance.free.USDT || 0;

      // Atualizar saldo no Risk Guard
      riskGuard.updateAccountBalance(usdtBalance);

      const ticker = await this.client.fetchTicker(symbol);
      const entryPrice = ticker.last;
      
      // --- 🛡️ SLIPPAGE GUARD DINÂMICO POR SETOR/VOLATILIDADE (P0 UPGRADE) ---
      // Concede tolerância estendida para Meme coins e moedas de alta volatilidade intradiária
      const expectedEntry = Number(signal.entryPrice || signal.tradeStrategy?.entry || 0);
      if (Number.isFinite(expectedEntry) && expectedEntry > 0) {
         const delaySlippage = Math.abs(entryPrice - expectedEntry) / expectedEntry;
         
         // Identificação limpa de moedas ultra-voláteis
         const isMemeOrVolatile = /BONK|PEPE|WIF|FLOKI|SHIB|DOGE|BOME|PEOPLE|RENDER|FET|SOL|INJ/.test(symbol.toUpperCase());
         const allowedSlippage = isMemeOrVolatile ? 0.0085 : 0.0035; // 0.85% para Memes/Voláteis, 0.35% padrão
         
         if (delaySlippage > allowedSlippage) {
             logger.warn(`[BEBEL] 🛡️ Slippage Guard Ativado: O preço moveu ${(delaySlippage*100).toFixed(2)}% desde a varredura (Teto permitido: ${(allowedSlippage*100).toFixed(2)}%). Abortando entrada para evitar compra de topo intradiário.`);
             return { success: false, error: 'LATE_EXECUTION' };
         } else if (delaySlippage > 0.002) {
             logger.info(`[BEBEL] 🛡️ [SLIPPAGE DINÂMICO] Derrapagem de ${(delaySlippage*100).toFixed(2)}% aceita para a moeda volátil ${symbol} (Teto: ${(allowedSlippage*100).toFixed(2)}%).`);
         }
      }

      const stopPriceSignal = signal.tradeStrategy?.stopLoss || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02);

      // BUSCAR CONFIGURAÇÕES DINÂMICAS DO BANCO (UI)
      const riskSetting = await Settings.findOne({ key: 'risk_per_trade' });
      const userRisk = riskSetting?.value || parseFloat(process.env.RISK_PER_TRADE || '2');
      
      let rawAmount = this.calculatePositionSize(usdtBalance, userRisk, entryPrice, stopPriceSignal);

      // ── TRAVA DE SEGURANÇA: Limite de Margem por Trade ────
      const riskConfigs = riskGuard.getConfig();
      const maxMarginPct = riskConfigs.MAX_MARGIN_PCT_PER_TRADE || 10;
      const maxMarginUSD = usdtBalance * (maxMarginPct / 100);
      const maxNotional = maxMarginUSD * leverage;
      const maxAmountByRiskMargin = maxNotional / entryPrice;

      // Limite absoluto pelo saldo disponível para evitar bloqueio de margem na execução
      const safetyBuffer = 0.98;
      const maxAmountByAvailable = ((availableBalance * leverage) * safetyBuffer) / entryPrice;
      const maxAmountByMargin = Math.max(0, Math.min(maxAmountByRiskMargin, maxAmountByAvailable));

      if (rawAmount > maxAmountByMargin) {
        logger.info(`[BEBEL] 🛡️ Limitador de Margem: Reduzindo lote de ${rawAmount.toFixed(4)} para ${maxAmountByMargin.toFixed(4)} (Máximo ${maxMarginPct}% do saldo e ${Math.round((1 - safetyBuffer) * 100)}% de buffer).`);
        rawAmount = maxAmountByMargin;
      }

      // Verificação de Spread e OBI (Order Book Imbalance) - V5
      const book = await this.client.fetchOrderBook(symbol, 20);
      const bestAsk = book.asks[0]?.[0];
      const bestBid = book.bids[0]?.[0];

      if (!bestAsk || !bestBid) {
        logger.warn(`[BEBEL] ⚠️ Livro de ofertas vazio para ${symbol}. Cancelando entrada.`);
        return { success: false, error: 'EMPTY_ORDER_BOOK' };
      }

      const spread = ((bestAsk - bestBid) / bestBid) * 100;
      if (spread > 0.3) {
        logger.warn(`[BEBEL] ⚠️ Spread abusivo (${spread.toFixed(2)}%). Cancelando.`);
        return { success: false, error: 'HIGH_SPREAD' };
      }

      // --- V5 UPGRADE: OBI (Spoofing Guard) ---
      let bidVol = 0;
      let askVol = 0;
      book.bids.forEach(b => bidVol += b[1]);
      book.asks.forEach(a => askVol += a[1]);
      
      const totalVol = bidVol + askVol;
      if (totalVol > 0) {
        const bidPct = bidVol / totalVol;
        const askPct = askVol / totalVol;
        
        if (side === 'buy' && askPct > 0.75) {
          logger.warn(`[BEBEL] 🧱 [OBI GUARD] Parede Vendedora detectada: ${(askPct*100).toFixed(1)}% do book é ASK. Abortando LONG.`);
          return { success: false, error: 'OBI_TRAP' };
        }
        if (side === 'sell' && bidPct > 0.75) {
          logger.warn(`[BEBEL] 🧱 [OBI GUARD] Parede Compradora detectada: ${(bidPct*100).toFixed(1)}% do book é BID. Abortando SHORT.`);
          return { success: false, error: 'OBI_TRAP' };
        }
      }

      let amount = parseFloat(this.client.amountToPrecision(symbol, rawAmount));
      let estimatedCost = amount * entryPrice;
      let requiredMargin = estimatedCost / leverage;

      if (!Number.isFinite(amount) || amount <= 0 || estimatedCost < 5) {
        logger.warn(`[EXECUTOR] Lote calculado insuficiente ($${estimatedCost.toFixed(2)}) em ${symbol}.`);
        return { success: false, error: 'LOW_BALANCE' };
      }

      if (requiredMargin > availableBalance) {
        const safetyBuffer = 0.98;
        const affordableAmount = parseFloat(this.client.amountToPrecision(symbol, ((availableBalance * leverage) * safetyBuffer) / entryPrice));

        if (!Number.isFinite(affordableAmount) || affordableAmount <= 0) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }

        logger.warn(`[EXECUTOR] Ajuste dinâmico de margem: reduzindo lote de ${amount} para ${affordableAmount} em ${symbol}.`);
        amount = affordableAmount;
        estimatedCost = amount * entryPrice;
        requiredMargin = estimatedCost / leverage;

        if (requiredMargin > availableBalance || estimatedCost < 5) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }
      }

      logger.info(`[EXECUTOR] 🚀 Enviando ${side.toUpperCase()} ${symbol} | Qtd: ${amount} | Risco: ${userRisk}%`);

      // Ordem de Entrada
      const order = await this.client.createOrder(symbol, 'market', side, amount);
      logger.info(`[BEBEL] ✅ Posição aberta ID: ${order.id}`);

      // ✅ FIX: await obrigatório para garantir SL antes dos TPs
      const slOk = await this.ensureStopLoss(symbol, side, stopPriceSignal, amount);
      if (!slOk) {
        logger.error(`[BEBEL] 🚨 Stop Loss não foi posicionado para ${symbol}!`);
      }

      // Take Profit em Escada
      if (signal.tradeStrategy?.takeProfit) {
        const tpSide = side === 'buy' ? 'sell' : 'buy';
        const tp1 = signal.tradeStrategy.takeProfit;
        const tp2 = signal.tradeStrategy.takeProfit2 || (side === 'buy' ? tp1 * 1.01 : tp1 * 0.99);
        const tp3 = signal.tradeStrategy.takeProfit3 || (side === 'buy' ? tp2 * 1.01 : tp2 * 0.99);

        const mgt = signal.management || { partialWeight: 0.5, tp1_weight: 0.20, tp2_weight: 0.15, tp3_weight: 0.15 };
        const targets = [
          { price: tp1, pct: mgt.tp1_weight, label: `TP1 (${(mgt.tp1_weight * 100).toFixed(0)}%)` },
          { price: tp2, pct: mgt.tp2_weight, label: `TP2 (${(mgt.tp2_weight * 100).toFixed(0)}%)` },
          { price: tp3, pct: mgt.tp3_weight, label: `TP3 (${(mgt.tp3_weight * 100).toFixed(0)}%)` }
        ];

        for (const target of targets) {
          try {
            const targetPrice = this.client.priceToPrecision(symbol, target.price);
            const targetAmount = this.client.amountToPrecision(symbol, parseFloat(amount) * target.pct);

            if (parseFloat(targetAmount) <= 0) continue;

            await this.client.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, targetAmount, null, {
              stopPrice: targetPrice,
              reduceOnly: true,
              closePosition: false, // ✅ FIX: false para TPs parciais
              workingType: 'MARK_PRICE'
            });
            logger.info(`[BEBEL] 🎯 Alvo ${target.label} posicionado em ${targetPrice}`);
          } catch (e) {
            logger.error(`[BEBEL] Erro ao colocar ${target.label}: ${e.message}`);
          }
        }
      }

      // Salvar no Histórico
      try {
        const tradeRecord = new Trade({
          symbol,
          type: signalType,
          side,
          amount: parseFloat(amount),
          entryPrice: ticker.last,
          stopLoss: stopPriceSignal,
          takeProfit: signal.tradeStrategy?.takeProfit,
          takeProfit2: signal.tradeStrategy?.takeProfit2,
          takeProfit3: signal.tradeStrategy?.takeProfit3,
          score: signal.confidenceScore,
          reason: signal.reason || 'Sinal institucional SMC',
          riskLevel: signal.riskLevel,
          mode: isTestMode ? 'TEST' : 'REAL',
          orderId: order.id,
          status: 'OPEN'
        });
        await tradeRecord.save();
        logger.info(`[BEBEL] 📊 Trade registrado no histórico.`);

        // 📢 Notificar Telegram
        await telegramService.notifyTradeOpen({
          symbol,
          type: signalType,
          entry: ticker.last,
          stopLoss: stopPriceSignal,
          takeProfit: signal.tradeStrategy?.takeProfit,
          score: signal.confidenceScore,
          mode: isTestMode ? 'TEST' : 'REAL',
        });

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
      await telegramService.notifyError({ symbol: signal?.symbol, error: error.message });
      return { success: false, error: error.message };
    }
  }

  /**
   * ✅ FIX: Sincroniza posições com PnL real correto
   */
  async syncPositions() {
    try {
      const openTrades = await Trade.find({ status: 'OPEN' });
      if (openTrades.length === 0) return;

      for (const trade of openTrades) {
        try {
          if (trade.mode === 'REAL' && this.client) {
            const symbol = trade.symbol;
            const positions = await this.client.fetchPositions([symbol]);
            const pos = positions.find(p => p.symbol === symbol || p.info.symbol === symbol.replace('/', ''));

            const contracts = parseFloat(pos?.contracts || pos?.size || 0);

            if (contracts === 0) {
              logger.info(`[BEBEL] Detectado fechamento de posição real: ${symbol}`);

              // ✅ FIX: PnL real via unrealizedPnl ou via histórico de trades
              let realPnl = 0;
              try {
                // Primeiro tenta pegar via posição (unrealized antes de fechar)
                realPnl = parseFloat(pos?.info?.unRealizedProfit || pos?.unrealizedPnl || 0);

                // Se zero, tenta histórico de trades recentes
                if (realPnl === 0) {
                  const recentTrades = await this.client.fetchMyTrades(symbol, undefined, 10);
                  const closingTrades = recentTrades.filter(t =>
                    t.info?.reduceOnly === true || t.info?.reduce_only === true
                  );
                  if (closingTrades.length > 0) {
                    realPnl = closingTrades.reduce((sum, t) => sum + parseFloat(t.info?.realizedPnl || t.info?.realised_pnl || 0), 0);
                  }
                }
              } catch (pnlErr) {
                logger.warn(`[SYNC] Não foi possível calcular PnL real para ${symbol}: ${pnlErr.message}`);
              }

              trade.status = 'CLOSED';
              trade.pnl = realPnl;
              trade.closedAt = new Date();
              await trade.save();
              recordTradeOutcome({
                symbol,
                direction: trade.type,
                pnl: realPnl,
                outcome: realPnl >= 0 ? 'TP' : 'SL',
                mfe: trade.type === 'LONG'
                  ? ((trade.highestPrice || trade.entryPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.lowestPrice || trade.entryPrice)) * trade.amount,
                mae: trade.type === 'LONG'
                  ? ((trade.lowestPrice || trade.entryPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.highestPrice || trade.entryPrice)) * trade.amount,
                timeToTargetMs: new Date() - new Date(trade.timestamp || Date.now()),
              });
              logger.info(`[BEBEL] 📊 ${symbol} fechado. PnL Real: $${realPnl.toFixed(4)}`);

              // Reportar ao Risk Guard e notificar Telegram
              const isWin = realPnl >= 0;
              await riskGuard.reportTradeResult(realPnl, isWin);
              await telegramService.notifyTradeClose({
                symbol,
                type: trade.type,
                pnl: realPnl,
                entryPrice: trade.entryPrice,
                closePrice: trade.entryPrice + (trade.type === 'LONG' ? realPnl / trade.amount : -realPnl / trade.amount),
                mode: trade.mode,
              });
            } else {
              // Monitoramento de posição aberta (Trailing + Breakeven)
              const ticker = await this.client.fetchTicker(trade.symbol);
              const currentPrice = ticker.last;

              // 🚀 Atualizar os extremos (Highest/Lowest) para o Trailing Stop Dinâmico
              let highest = trade.highestPrice || trade.entryPrice;
              let lowest = trade.lowestPrice || trade.entryPrice;
              
              if (currentPrice > highest) {
                highest = currentPrice;
                trade.highestPrice = highest;
              }
              if (currentPrice < lowest) {
                lowest = currentPrice;
                trade.lowestPrice = lowest;
              }

              const risk = Math.abs(trade.entryPrice - trade.stopLoss);
              const move = trade.type === 'LONG'
                ? (currentPrice - trade.entryPrice)
                : (trade.entryPrice - currentPrice);

              // ✅ CALIBRAGEM v3.5: Parcial de 50% em 1.0R (Garante lucro da mão)
              if (!trade.partialApplied && move >= (risk * 1.0)) {
                logger.info(`[BEBEL] 💰 1.0R atingido em ${trade.symbol}. Executando SCALP PARCIAL de 50%.`);
                try {
                  const positions = await this.client.fetchPositions([trade.symbol]);
                  const pos = positions.find(p => p.symbol === trade.symbol && parseFloat(p.contracts || p.size) !== 0);
                  if (pos) {
                     const currentSize = Math.abs(parseFloat(pos.contracts || pos.size));
                     const initialSize = Math.abs(parseFloat(trade.amount || currentSize));
                     const partialAmount = Math.min(currentSize, initialSize * 0.5); // 50% do lote inicial, limitado ao saldo aberto
                     const partialSide = trade.type === 'LONG' ? 'sell' : 'buy';

                     if (!Number.isFinite(partialAmount) || partialAmount <= 0) {
                       logger.warn(`[BEBEL] Parcial ignorada em ${trade.symbol}: tamanho inválido (${partialAmount}).`);
                       continue;
                     }
                     
                     await this.client.createMarketOrder(trade.symbol, partialSide, partialAmount, { reduceOnly: true });
                     
                     trade.partialApplied = true;
                     trade.amount = currentSize - partialAmount; 
                     
                     // Move para Breakeven imediatamente após o parcial
                      const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;
                      const beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss);
                      if (beOk) {
                        trade.stopLoss = bePrice;
                        trade.breakevenApplied = true;
                      }

                     await trade.save();
                     
                     const capturedPnl = (move * partialAmount);
                     await telegramService.notifyPartial({ symbol: trade.symbol, amount: partialAmount, pnl: capturedPnl });
                     logger.info(`[BEBEL] 🛡️ Stop movido para Breakeven após Parcial em ${trade.symbol}`);
                  }
                } catch (err) {
                  logger.error(`[BEBEL] Falha ao executar Parcial v3.5: ${err.message}`);
                }
              }

              // ✅ CALIBRAGEM v3.5: Breakeven Antecipado em 0.7R (Proteção antes do TP1)
              if (!trade.breakevenApplied && move >= (risk * 0.7)) {
                logger.info(`[BEBEL] 🛡️ 0.7R atingido em ${trade.symbol}. Protegendo capital (Breakeven).`);
                try {
                  const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;
                  const beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss);
                  if (beOk) {
                    trade.breakevenApplied = true;
                    trade.stopLoss = bePrice;
                    await trade.save();
                    await telegramService.notifyBreakeven({ symbol: trade.symbol, newStop: bePrice });
                  }
                } catch (beErr) {
                  logger.error(`[BEBEL] Falha ao mover para Breakeven 0.7R: ${beErr.message}`);
                }
              }

              // ✅ OTIMIZAÇÃO: Chandelier Exit (ATR Trailing Stop) após 2.5R
              if (trade.breakevenApplied && move > (risk * 2.5)) {
                try {
                  // Buscamos as últimas 15 velas de 15m para calcular a volatilidade exata agora
                  const klines = await this.client.fetchOHLCV(trade.symbol, '15m', undefined, 20);
                  const atr = calculateATR(klines, 14);
                  
                  // Chandelier Exit: Protege o lucro descontando 2.5x a volatilidade atual do pico máximo
                  let newStop;
                  if (trade.type === 'LONG') {
                    newStop = highest - (atr * 2.5);
                  } else {
                    newStop = lowest + (atr * 2.5);
                  }

                  const shouldUpdate = (trade.type === 'LONG' && newStop > trade.stopLoss) ||
                                       (trade.type === 'SHORT' && newStop < trade.stopLoss);

                  if (shouldUpdate) {
                    logger.info(`[BEBEL] 👣 ATR Trailing Stop em ${trade.symbol}: ${newStop.toFixed(4)} (ATR: ${atr.toFixed(4)})`);
                    const trailOk = await this.ensureStopLoss(trade.symbol, trade.side, newStop, null, trade.stopLoss);
                    if (trailOk) {
                      trade.stopLoss = newStop;
                      await trade.save();
                    }
                  }
                } catch (e) {
                  logger.error(`[BEBEL] Erro no ATR Trailing Stop para ${trade.symbol}: ${e.message}`);
                }
              }
            }

          } else if (trade.mode === 'TEST') {
            // Simulação — usa cliente se disponível, senão pula
            if (!this.client) continue;

            const ticker = await this.client.fetchTicker(trade.symbol).catch(() => null);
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

              if (!trade.breakevenApplied && trade.takeProfit &&
                  currentPrice >= (trade.entryPrice + (trade.takeProfit - trade.entryPrice) * 0.5)) {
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

              if (!trade.breakevenApplied && trade.takeProfit &&
                  currentPrice <= (trade.entryPrice - (trade.entryPrice - trade.takeProfit) * 0.5)) {
                trade.stopLoss = trade.entryPrice;
                trade.breakevenApplied = true;
                await trade.save();
                logger.info(`[BEBEL] [SIM] 🛡️ Breakeven aplicado em ${trade.symbol}`);
              }
            }

            if (shouldClose) {
              trade.status = 'CLOSED';
              trade.pnl = pnl;
              trade.closedAt = new Date();
              await trade.save();
              recordTradeOutcome({
                symbol: trade.symbol,
                direction: trade.type,
                pnl,
                outcome: pnl >= 0 ? 'TP' : 'SL',
                mfe: trade.type === 'LONG'
                  ? ((trade.highestPrice || currentPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.lowestPrice || currentPrice)) * trade.amount,
                mae: trade.type === 'LONG'
                  ? ((trade.lowestPrice || currentPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.highestPrice || currentPrice)) * trade.amount,
                timeToTargetMs: new Date() - new Date(trade.timestamp || Date.now()),
              });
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
    if (!this.client) {
      return { success: false, mode: 'simulation', reason: 'Exchange não inicializada' };
    }

    if (isTestMode) {
      return { success: false, mode: 'simulation', reason: 'Bot em modo TESTE' };
    }

    try {
      const balance = await this.client.fetchBalance({ type: 'future' });

      const walletBalance = balance.total?.USDT || 0;
      const availableBalance = balance.free?.USDT || 0;

      let finalBalance = walletBalance;
      if (finalBalance === 0 && balance.info && balance.info.assets) {
        const usdtAsset = balance.info.assets.find(a => a.asset === 'USDT');
        if (usdtAsset) {
          finalBalance = parseFloat(usdtAsset.walletBalance || usdtAsset.marginBalance || 0);
        }
      }

      logger.info(`[BEBEL] Saldo real: Wallet=$${finalBalance.toFixed(2)} | Disponível=$${availableBalance.toFixed(2)}`);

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
