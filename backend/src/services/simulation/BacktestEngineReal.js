
import { backtestDataService } from './backtestDataService.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';
import fs from 'fs';

export class BacktestEngineReal {
  constructor(options = {}) {
    this.initialBalance = options.initialBalance || 200;
    this.balance = this.initialBalance;
    this.riskPerTrade = 0.01; // RIGOROSO: 1% fixo
    this.maxConcurrentTrades = 3; // RIGOROSO: Max 3 simultâneos
    this.feeRate = 0.0004; // Taker fee Binance Futures
    this.slippage = 0.0005; // 0.05% slippage
    this.entryScoreThreshold = options.entryScoreThreshold ?? 85;
    this.progressLogPath = options.progressLogPath || null;
    
    this.positions = [];
    this.history = [];
    this.auditLogs = [];
    this.equityCurve = [];
    this.metrics = {
        maxDrawdown: 0,
        winRate: 0,
        profitFactor: 0,
        totalTrades: 0,
        maxConsecutiveLosses: 0,
        currentConsecutiveLosses: 0,
        sharpeRatio: 0,
        expectancy: 0,
        avgRR: 0,
        counts: {
            win: 0,
            loss: 0,
            breakeven: 0,
            expired: 0
        }
    };
  }

  async run(symbol, startStr, endStr) {
    const startTime = new Date(startStr).getTime();
    const endTime = new Date(endStr).getTime();

    logger.info(`🔥 [AUDIT-NEXUS] Iniciando auditoria real para ${symbol}`);
    this.writeProgress(`[${new Date().toISOString()}] START ${symbol} ${startStr} -> ${endStr}`);
    await backtestDataService.init();
    
    // 1m removido do carregamento inicial em massa para evitar OutOfMemoryError. Carregado sob demanda em chunks.
    const timeframes = ['5m', '15m', '1h', '4h'];
    const data = {};
    
    for (const tf of timeframes) {
        const offset = this.getOffsetMs(tf, 250);
        data[`klines${tf}`] = await backtestDataService.fetchFullHistory(symbol, tf, startTime - offset, endTime);
    }
    data.klines1d = this.buildDailyFromIntraday(data.klines1h);
    this.writeProgress(`[${new Date().toISOString()}] DATA ${symbol} 5m=${data.klines5m.length} 15m=${data.klines15m.length} 1h=${data.klines1h.length} 4h=${data.klines4h.length} 1d=${data.klines1d.length} (1m fatiado)`);

    let btcData = null;
    if (!symbol.startsWith('BTC')) {
        btcData = {
            klines1h: await backtestDataService.fetchFullHistory('BTC/USDT', '1h', startTime - (250 * 3600000), endTime),
            klines4h: await backtestDataService.fetchFullHistory('BTC/USDT', '4h', startTime - (250 * 4 * 3600000), endTime)
        };
    }

    const funding = await backtestDataService.fetchFundingHistory(symbol, startTime, endTime);
    const oiHistory = await backtestDataService
      .fetchOpenInterestHistory(symbol, '1h', startTime - (250 * 3600000), endTime)
      .catch(() => []);

    const h1 = data.klines1h;
    
    // Controle do fatiamento intradiário por chunks de 1m
    let m1Chunk = [];
    let m1ChunkStart = 0;
    let m1ChunkEnd = 0;
    const CHUNK_MS = 7 * 24 * 3600 * 1000; // 7 dias
    let ptr1m = 0;
    
    let startIndex = h1.findIndex(k => k.time >= startTime);
    if (startIndex === -1) startIndex = 100;

    for (let i = startIndex; i < h1.length; i++) {
      const currentH1 = h1[i];
      const currentTime = currentH1.time;
      if (currentTime > endTime) break;

      const oiWindow = this.sliceData(oiHistory, currentTime).slice(-20);
      const oiValues = oiWindow
        .map(point => Number(point.openInterestUsd || point.openInterest || 0))
        .filter(value => Number.isFinite(value) && value > 0);
      const latestOI = oiValues[oiValues.length - 1] || 0;

      // 1. Preparar Janela Deslizante (Sliding Window)
      const simulationData = {
          ticker: { lastPrice: currentH1.close, priceChangePercent: 0, quoteVolume: currentH1.volume },
          klines1h: h1.slice(0, i + 1),
          klines4h: this.sliceData(data.klines4h, currentTime),
          klines1d: this.sliceData(data.klines1d, currentTime),
          klines15m: this.sliceData(data.klines15m, currentTime),
          klines5m: this.sliceData(data.klines5m, currentTime),
          derivatives: {
              fundingRate: this.getLatestFunding(funding, currentTime),
              openInterest: latestOI,
              openInterestUsd: latestOI,
              oiHistory: oiValues,
              oiChangePct: this.calculateOiChangePct(oiValues)
          }
      };

      // 2. BTC Bias Realista
      let btcBias = null;
      if (btcData) {
          const h1Btc = this.sliceData(btcData.klines1h, currentTime);
          const h4Btc = this.sliceData(btcData.klines4h, currentTime);
          btcBias = this.calculateRealBtcBias(h1Btc, h4Btc);
      }

      // 3. Chamar Motor REAL da Nexus
      const analysis = await analyzeAsset(symbol, simulationData, 'binance', 'futures', 'multi', { 
          skipAI: true,
          btcBias: btcBias,
          backtestMode: true
      });
      analysis.symbol = symbol;
      const signal = analysis.rawSignal === 'LONG' || analysis.rawSignal === 'SHORT'
        ? analysis.rawSignal
        : 'NO_TRADE';
      const executionGate = this.getExecutionGate(analysis, signal);

      // 4. Auditoria de Sinais
      if (analysis.confidenceScore > 50) {
          this.auditLogs.push({
              time: currentTime,
              price: currentH1.close,
              score: analysis.confidenceScore,
              signal: signal,
              stage: analysis.signalStage,
              setupType: analysis.setupType || null,
              directionalScores: analysis.directionalScores || null,
              regime: analysis.marketRegime?.dominantRegime || null,
              regimeAction: analysis.marketRegime?.action || null,
              regimeScore: analysis.marketRegime?.regimeScore ?? null,
              regimeExecutionScore: analysis.marketRegime?.executionScore ?? null,
              regimeScores: analysis.marketRegime?.scoreVector || null,
              regimeConflicts: (analysis.marketRegime?.conflicts || []).map(conflict => conflict.type || conflict),
              accepted: executionGate.allowed,
              rejectReason: executionGate.reason,
              blockers: analysis.executionBlockers || []
          });
      }

      // 5. Simulação granular (1-minute) e primeiro preço executável pós-análise
      const nextH1Time = (h1[i+1]?.time) || (currentTime + 3600000);
      
      // Carregar chunk de 1m sob demanda para evitar OutOfMemory
      if (currentTime >= m1ChunkEnd || m1Chunk.length === 0) {
        m1Chunk = []; // Liberar referência do chunk anterior para Garbage Collection
        if (global.gc) {
          try { global.gc(); } catch (e) {}
        }
        
        m1ChunkStart = currentTime;
        m1ChunkEnd = currentTime + CHUNK_MS;
        
        // Adiciona 2 horas de buffer para garantir que velas no final do chunk estejam disponíveis
        const chunkFetchEnd = Math.min(m1ChunkEnd + 2 * 3600000, endTime);
        logger.info(`💾 [MEMORY-OPTIMIZATION] Carregando chunk de 1m para ${symbol}: ${new Date(m1ChunkStart).toISOString()} até ${new Date(chunkFetchEnd).toISOString()}`);
        
        m1Chunk = await backtestDataService.fetchFullHistory(symbol, '1m', m1ChunkStart, chunkFetchEnd);
        ptr1m = 0;
      }

      const m1Slice = [];
      while (ptr1m < m1Chunk.length && m1Chunk[ptr1m].time < nextH1Time) {
        if (m1Chunk[ptr1m].time >= currentTime) {
          m1Slice.push(m1Chunk[ptr1m]);
        }
        ptr1m++;
      }

      // 6. Execução Trade-by-Trade: espelha o gate real da Nexus
      const isAlpha = executionGate.allowed;

      if (isAlpha && this.positions.length < this.maxConcurrentTrades && m1Slice.length > 0) {
        const alreadyIn = this.positions.some(p => p.symbol === symbol);
        if (!alreadyIn) {
            const entryCandle = m1Slice[0];
            const executionPrice = entryCandle.open ?? entryCandle.close;
            logger.info(`🚀 [AUDIT] Opening ${signal} at ${executionPrice} | Score: ${analysis.confidenceScore}`);
            this.openTrade(analysis, currentH1, signal, { price: executionPrice, time: entryCandle.time });
        }
      }

      if (this.positions.length > 0 && m1Slice.length > 0) {
        this.updatePositions(m1Slice);
      }

      // Track Equity
      const unrealized = this.positions.reduce((sum, p) => sum + this.getUnrealizedPnl(p, currentH1.close), 0);
      this.equityCurve.push({ time: currentTime, equity: this.balance + unrealized });

      if (i % 1000 === 0) {
        const progressLine = `[AUDIT] ${symbol} | Progresso: ${((i/h1.length)*100).toFixed(1)}% | Saldo: $${this.balance.toFixed(2)} | Trades: ${this.history.length}`;
        logger.info(progressLine);
        this.writeProgress(`[${new Date().toISOString()}] ${progressLine}`);
      }
    }

    this.writeProgress(`[${new Date().toISOString()}] DONE ${symbol} trades=${this.history.length} balance=${this.balance.toFixed(2)}`);
    return this.generateReport(symbol);
  }

  writeProgress(message) {
      if (!this.progressLogPath) return;
      try {
          fs.appendFileSync(this.progressLogPath, `${message}\n`, 'utf8');
      } catch {
          // Progress logging must never break a backtest run.
      }
  }

  calculateRealBtcBias(h1, h4) {
      const getTrend = (klines) => {
          if (klines.length < 20) return 'neutral';
          const last = klines[klines.length - 1].close;
          const ema = klines.slice(-20).reduce((s, k) => s + k.close, 0) / 20;
          return last > ema ? 'bullish' : 'bearish';
      };
      return { trend1h: getTrend(h1), trend4h: getTrend(h4) };
  }

  buildDailyFromIntraday(klines = []) {
      if (!Array.isArray(klines) || klines.length === 0) return [];
      const byDay = new Map();
      for (const candle of klines) {
          const day = new Date(candle.time).toISOString().slice(0, 10);
          const existing = byDay.get(day);
          if (!existing) {
              byDay.set(day, {
                  time: Date.parse(`${day}T00:00:00Z`),
                  openTime: Date.parse(`${day}T00:00:00Z`),
                  open: candle.open,
                  high: candle.high,
                  low: candle.low,
                  close: candle.close,
                  volume: candle.volume || 0
              });
          } else {
              existing.high = Math.max(existing.high, candle.high);
              existing.low = Math.min(existing.low, candle.low);
              existing.close = candle.close;
              existing.volume += candle.volume || 0;
          }
      }
      return [...byDay.values()].sort((a, b) => a.time - b.time);
  }

  getOffsetMs(tf, count) {
      const map = { '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
      return (map[tf] || 3600000) * count;
  }

  sliceData(arr, time) {
      const idx = arr.findIndex(k => k.time > time);
      return idx === -1 ? arr : arr.slice(0, idx);
  }

  getLatestFunding(funding, time) {
      const entry = funding.filter(f => f.time <= time).pop();
      return entry ? entry.rate : 0;
  }

  calculateOiChangePct(values) {
      if (!Array.isArray(values) || values.length < 2) return 0;
      const current = values[values.length - 1];
      const previous = values.length >= 5 ? values[values.length - 5] : values[0];
      return previous > 0 ? ((current - previous) / previous) * 100 : 0;
  }

  getExecutionGate(analysis, signal) {
      const executionBlockers = analysis?.executionBlockers || [];
      const hasOperationalTarget = analysis?.tradeStrategy?.hasOperationalTarget === true ||
        analysis?.hasOperationalTarget === true ||
        analysis?.tradeStrategy?.hasStructuralTarget === true ||
        analysis?.tradeStrategy?.hasStructuralTP1 === true ||
        analysis?.tradeStrategy?.qualifiedSetupAwareTP === true ||
        analysis?.tradeStrategy?.qualifiedMathematicalTP === true;
      const hasPureMathematicalTarget = analysis?.tradeStrategy?.tpSource === 'Mathematical RR 3:1'
        && hasOperationalTarget !== true;
      const directional = signal === 'LONG' || signal === 'SHORT';
      const allowed = directional
        && analysis?.confidenceScore >= this.entryScoreThreshold
        && analysis?.isExecutable === true
        && analysis?.signalStage === 'EXECUTABLE'
        && executionBlockers.length === 0
        && !hasPureMathematicalTarget;

      let reason = 'OK';
      if (!directional) reason = signal === 'NO_TRADE' ? 'NO_TRADE' : 'NO_DIRECTION';
      else if (analysis?.confidenceScore < this.entryScoreThreshold) reason = 'SCORE_BELOW_THRESHOLD';
      else if (executionBlockers.length > 0) reason = executionBlockers[0];
      else if (hasPureMathematicalTarget) reason = 'MATHEMATICAL_TP_NOT_EXECUTABLE';
      else if (analysis?.isExecutable !== true || analysis?.signalStage !== 'EXECUTABLE') reason = 'NOT_EXECUTABLE_STAGE';

      return { allowed, reason };
  }

  getScoreBucket(score = 0) {
      const s = Number(score) || 0;
      if (s >= 95) return '95-100';
      if (s >= 85) return '85-95';
      if (s >= 75) return '75-85';
      if (s >= 65) return '65-75';
      if (s >= 50) return '50-65';
      return '0-50';
  }

  buildScoreBuckets() {
      return this.history.reduce((acc, trade) => {
          const bucket = this.getScoreBucket(trade.score);
          if (!acc[bucket]) {
              acc[bucket] = { trades: 0, wins: 0, losses: 0, grossProfit: 0, grossLoss: 0, expectancy: 0, profitFactor: null };
          }
          const pnl = Number(trade.netPnl || 0);
          acc[bucket].trades++;
          if (pnl > 0) {
              acc[bucket].wins++;
              acc[bucket].grossProfit += pnl;
          } else {
              acc[bucket].losses++;
              acc[bucket].grossLoss += Math.abs(pnl);
          }
          return acc;
      }, {});
  }

  finalizeScoreBuckets(buckets) {
      for (const bucket of Object.values(buckets)) {
          const net = bucket.grossProfit - bucket.grossLoss;
          bucket.winRate = bucket.trades ? (bucket.wins / bucket.trades) * 100 : null;
          bucket.expectancy = bucket.trades ? net / bucket.trades : null;
          bucket.profitFactor = bucket.grossLoss > 0 ? bucket.grossProfit / bucket.grossLoss : (bucket.grossProfit > 0 ? Infinity : null);
      }
      return buckets;
  }

  calculateMaxDrawdown() {
      if (!this.equityCurve.length) return 0;
      let peak = this.initialBalance;
      let maxDrawdown = 0;
      for (const point of this.equityCurve) {
          const equity = Number(point.equity || 0);
          if (equity > peak) peak = equity;
          if (peak > 0) {
              const drawdown = ((peak - equity) / peak) * 100;
              maxDrawdown = Math.max(maxDrawdown, drawdown);
          }
      }
      return maxDrawdown;
  }

  getUnrealizedPnl(pos, price) {
      return pos.direction === 'LONG' ? (price - pos.entryPrice) * pos.quantity : (pos.entryPrice - price) * pos.quantity;
  }

  openTrade(analysis, candle, signal, execution = {}) {
    const { tradeStrategy } = analysis;
    const direction = signal;
    const price = Number(execution.price ?? analysis.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const stopLoss = tradeStrategy.stopLoss;
    const tp1 = tradeStrategy.takeProfit;
    const tp2 = tradeStrategy.takeProfit2;
    const tp3 = tradeStrategy.takeProfit3;
    
    const entryPrice = direction === 'LONG' ? price * (1 + this.slippage) : price * (1 - this.slippage);
    const riskAmount = Math.abs(entryPrice - stopLoss);
    if (riskAmount === 0) return;
    if (direction === 'LONG' && stopLoss >= entryPrice) return;
    if (direction === 'SHORT' && stopLoss <= entryPrice) return;

    // Risco 1% Compounding
    const dollarRisk = this.balance * this.riskPerTrade;
    const quantity = dollarRisk / riskAmount;
    const managementInput = analysis.management || tradeStrategy.management || {};
    const toPositiveNumber = (value, fallback) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    };
    const management = {
      partialAtR: toPositiveNumber(managementInput.partialAtR, 1.0),
      partialWeight: Math.min(toPositiveNumber(managementInput.partialWeight, 0.5), 1),
      breakevenAtR: toPositiveNumber(managementInput.breakevenAtR, 0.7),
      tp1Weight: Math.min(toPositiveNumber(managementInput.tp1_weight, 0.20), 1),
      tp2Weight: Math.min(toPositiveNumber(managementInput.tp2_weight, 0.15), 1),
      tp3Weight: Math.min(toPositiveNumber(managementInput.tp3_weight, 0.15), 1)
    };

    this.positions.push({
      symbol: analysis.symbol,
      direction,
      entryPrice,
      quantity,
      initialQuantity: quantity,
      stopLoss,
      takeProfit1: tp1,
      takeProfit2: tp2,
      takeProfit3: tp3,
      initialStop: stopLoss,
      entryTime: execution.time ?? candle.time,
      score: analysis.confidenceScore,
      setupType: analysis.setupType || null,
      directionalScores: analysis.directionalScores || null,
      marketRegime: analysis.marketRegime ? {
        dominantRegime: analysis.marketRegime.dominantRegime,
        action: analysis.marketRegime.action,
        confidence: analysis.marketRegime.confidence,
        regimeScore: analysis.marketRegime.regimeScore,
        executionScore: analysis.marketRegime.executionScore,
        scoreVector: analysis.marketRegime.scoreVector || {},
        conflicts: (analysis.marketRegime.conflicts || []).map(conflict => conflict.type || conflict),
        policy: analysis.marketRegime.executionPolicy ? {
          suggestedRouter: analysis.marketRegime.executionPolicy.suggestedRouter,
          regimeAllowsExecution: analysis.marketRegime.executionPolicy.regimeAllowsExecution,
          blockers: analysis.marketRegime.executionPolicy.blockers || [],
          hardBlockers: analysis.marketRegime.executionPolicy.hardBlockers || [],
          softBlockers: analysis.marketRegime.executionPolicy.softBlockers || [],
          scoreCaps: analysis.marketRegime.executionPolicy.scoreCaps || []
        } : null
      } : null,
      management,
      tp1Hit: false,
      tp2Hit: false,
      tp3Hit: false,
      partialApplied: false,
      breakevenApplied: false,
      realizedPnl: 0
    });
  }

  updatePositions(m1Slice) {
    for (const m1 of m1Slice) {
      for (let i = this.positions.length - 1; i >= 0; i--) {
        const p = this.positions[i];
        
        const hitSL = p.direction === 'LONG' ? m1.low <= p.stopLoss : m1.high >= p.stopLoss;

        // Conservador: se SL e alvo aparecem no mesmo candle de 1m, prioriza o risco.
        if (hitSL) {
            this.closePosition(i, p.stopLoss, m1.time, 'SL');
            continue;
        }

        const riskDist = Math.abs(p.entryPrice - p.initialStop);
        if (!Number.isFinite(riskDist) || riskDist <= 0) continue;

        const management = p.management || {};
        const partialAtR = Number(management.partialAtR ?? 1.0);
        const partialWeight = Number(management.partialWeight ?? 0.5);
        const breakevenAtR = Number(management.breakevenAtR ?? 0.7);
        const partialPrice = p.direction === 'LONG'
          ? p.entryPrice + (riskDist * partialAtR)
          : p.entryPrice - (riskDist * partialAtR);
        const beTrigger = p.direction === 'LONG'
          ? p.entryPrice + (riskDist * breakevenAtR)
          : p.entryPrice - (riskDist * breakevenAtR);

        if (!p.breakevenApplied) {
            const hitBE = p.direction === 'LONG' ? m1.high >= beTrigger : m1.low <= beTrigger;
            if (hitBE) {
                p.stopLoss = p.entryPrice;
                p.breakevenApplied = true;
                logger.info(`[BE] Stop movido para entrada (${breakevenAtR}:1R atingido)`);
            }
        }

        if (!p.partialApplied) {
            const hitScalp = p.direction === 'LONG' ? m1.high >= partialPrice : m1.low <= partialPrice;
            if (hitScalp) {
                const closedQty = p.initialQuantity * partialWeight;
                const netPartial = this.closePartial(p, closedQty, partialPrice);
                p.partialApplied = true;
                p.stopLoss = p.entryPrice;
                p.breakevenApplied = true;
                logger.info(`[SCALP] ${(partialWeight * 100).toFixed(0)}% fechado em ${partialAtR}:1R | PnL: ${netPartial.toFixed(4)} | Stop: BE`);

                if (p.quantity <= 0) {
                  this.recordClosedPosition(i, partialPrice, m1.time, 'PARTIAL_FULL', netPartial);
                  continue;
                }
            }
        }

        const targets = [
          { key: 'tp1Hit', price: p.takeProfit1, weight: Number(management.tp1Weight ?? 0.20), label: 'TP1' },
          { key: 'tp2Hit', price: p.takeProfit2, weight: Number(management.tp2Weight ?? 0.15), label: 'TP2' },
          { key: 'tp3Hit', price: p.takeProfit3, weight: Number(management.tp3Weight ?? 0.15), label: 'TP3' }
        ];

        let closed = false;
        for (const target of targets) {
          const targetPrice = Number(target.price);
          if (p[target.key] || !Number.isFinite(targetPrice) || targetPrice <= 0) continue;

          const hitTarget = p.direction === 'LONG' ? m1.high >= targetPrice : m1.low <= targetPrice;
          if (!hitTarget) continue;

          p[target.key] = true;
          const targetQty = target.label === 'TP3'
            ? p.quantity
            : p.initialQuantity * Math.max(0, target.weight);
          const netTarget = this.closePartial(p, targetQty, targetPrice);
          logger.info(`[${target.label}] Parcial simulada em ${targetPrice} | PnL: ${netTarget.toFixed(4)}`);

          if (target.label === 'TP3' || p.quantity <= 0) {
            if (p.quantity > 0) this.closePartial(p, p.quantity, targetPrice);
            this.recordClosedPosition(i, targetPrice, m1.time, target.label, netTarget);
            closed = true;
            break;
          }
        }

        if (closed) {
          continue;
        }
      }
    }
  }

  closePartial(position, quantity, price) {
    const closeQty = Math.min(Number(quantity) || 0, Number(position.quantity) || 0);
    if (closeQty <= 0) return 0;

    const exitPrice = position.direction === 'LONG'
      ? price * (1 - this.slippage)
      : price * (1 + this.slippage);
    const pnl = position.direction === 'LONG'
      ? (exitPrice - position.entryPrice) * closeQty
      : (position.entryPrice - exitPrice) * closeQty;
    const fees = (position.entryPrice * closeQty * this.feeRate) + (exitPrice * closeQty * this.feeRate);
    const netPartial = pnl - fees;

    position.quantity -= closeQty;
    if (position.quantity <= position.initialQuantity * 0.000001) {
      position.quantity = 0;
    }
    position.realizedPnl = (position.realizedPnl || 0) + netPartial;
    this.balance += netPartial;
    return netPartial;
  }

  recordClosedPosition(index, price, time, reason, closeNetPnl = 0) {
    const p = this.positions[index];
    if (!p) return;
    const netPnl = p.realizedPnl || 0;

    const duration = (time - p.entryTime) / 3600000;
    this.history.push({
        ...p,
        exitPrice: price,
        exitTime: time,
        reason,
        closeNetPnl,
        netPnl,
        balanceAfter: this.balance,
        duration: duration
    });

    logger.info(`✅ [AUDIT] Closed ${p.direction} ${p.symbol} at ${price} | Reason: ${reason} | PnL: ${netPnl.toFixed(2)} | Duration: ${duration.toFixed(1)}h`);

    if (netPnl < 0) {
        this.metrics.currentConsecutiveLosses++;
        this.metrics.maxConsecutiveLosses = Math.max(this.metrics.maxConsecutiveLosses, this.metrics.currentConsecutiveLosses);
    } else {
        this.metrics.currentConsecutiveLosses = 0;
    }

    this.positions.splice(index, 1);
  }

  closePosition(index, price, time, reason) {
    const p = this.positions[index];
    const exitPrice = p.direction === 'LONG' ? price * (1 - this.slippage) : price * (1 + this.slippage);
    const pnl = p.direction === 'LONG' ? (exitPrice - p.entryPrice) * p.quantity : (p.entryPrice - exitPrice) * p.quantity;
    const fees = (p.entryPrice * p.quantity * this.feeRate) + (exitPrice * p.quantity * this.feeRate);
    
    const closeNetPnl = pnl - fees;
    const netPnl = (p.realizedPnl || 0) + closeNetPnl;
    this.balance += closeNetPnl;

    const duration = (time - p.entryTime) / 3600000;
    this.history.push({
        ...p,
        exitPrice,
        exitTime: time,
        reason,
        closeNetPnl,
        netPnl,
        balanceAfter: this.balance,
        duration: duration
    });

    logger.info(`✅ [AUDIT] Closed ${p.direction} ${p.symbol} at ${exitPrice} | Reason: ${reason} | PnL: ${netPnl.toFixed(2)} | Duration: ${duration.toFixed(1)}h`);

    if (netPnl < 0) {
        this.metrics.currentConsecutiveLosses++;
        this.metrics.maxConsecutiveLosses = Math.max(this.metrics.maxConsecutiveLosses, this.metrics.currentConsecutiveLosses);
    } else {
        this.metrics.currentConsecutiveLosses = 0;
    }

    this.positions.splice(index, 1);
  }

  calculateSharpeRatio() {
    if (this.equityCurve.length < 2) return 0;
    const returns = [];
    for (let i = 1; i < this.equityCurve.length; i++) {
        const prev = this.equityCurve[i-1].equity;
        const curr = this.equityCurve[i].equity;
        if (prev > 0) returns.push((curr - prev) / prev);
    }
    if (returns.length === 0) return 0;
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const stdDev = Math.sqrt(returns.reduce((a, b) => a + Math.pow(b - avgReturn, 2), 0) / returns.length);
    return stdDev === 0 ? 0 : (avgReturn / stdDev) * Math.sqrt(252 * 24); // Anualizado para crypto 24/7
  }

  generateReport(symbol) {
    const wins = this.history.filter(t => t.netPnl > 0);
    const losses = this.history.filter(t => t.netPnl < 0);
    const breakevens = this.history.filter(t => t.netPnl === 0);
    
    const grossProfit = wins.reduce((s, t) => s + t.netPnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
    const netProfit = this.balance - this.initialBalance;

    const acceptedSignals = this.auditLogs.filter(log => log.accepted);
    const rejectedSignals = this.auditLogs.filter(log => !log.accepted);
    const scoreBuckets = this.finalizeScoreBuckets(this.buildScoreBuckets());
    
    const rejectedByReason = rejectedSignals.reduce((acc, log) => {
        const key = log.rejectReason || 'UNKNOWN';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});

    const totalTrades = this.history.length || 1;
    const avgRR = wins.length > 0 ? (grossProfit / wins.length) / (grossLoss / (losses.length || 1)) : 0;
    const regimeBuckets = this.history.reduce((acc, trade) => {
        const key = trade.marketRegime?.dominantRegime || 'UNKNOWN';
        if (!acc[key]) {
            acc[key] = { trades: 0, wins: 0, losses: 0, grossProfit: 0, grossLoss: 0, expectancy: 0, profitFactor: null };
        }
        const pnl = Number(trade.netPnl || 0);
        acc[key].trades++;
        if (pnl > 0) {
            acc[key].wins++;
            acc[key].grossProfit += pnl;
        } else if (pnl < 0) {
            acc[key].losses++;
            acc[key].grossLoss += Math.abs(pnl);
        }
        return acc;
    }, {});
    for (const bucket of Object.values(regimeBuckets)) {
        const net = bucket.grossProfit - bucket.grossLoss;
        bucket.winRate = bucket.trades ? (bucket.wins / bucket.trades) * 100 : null;
        bucket.expectancy = bucket.trades ? net / bucket.trades : null;
        bucket.profitFactor = bucket.grossLoss > 0 ? bucket.grossProfit / bucket.grossLoss : (bucket.grossProfit > 0 ? Infinity : null);
    }
    const rejectedByRegime = rejectedSignals.reduce((acc, log) => {
        const key = log.regime || 'UNKNOWN';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});
    
    return {
        symbol,
        summary: {
            initialBalance: this.initialBalance,
            finalBalance: this.balance,
            netProfit: netProfit,
            netProfitPct: (netProfit / this.initialBalance) * 100,
            winRate: (wins.length / totalTrades) * 100,
            profitFactor: grossLoss === 0 ? grossProfit : grossProfit / grossLoss,
            expectancy: netProfit / totalTrades,
            sharpeRatio: this.calculateSharpeRatio(),
            avgRR: avgRR,
            totalTrades: this.history.length,
            counts: {
                win: wins.length,
                loss: losses.length,
                breakeven: breakevens.length,
                expired: 0 // No robô original o vencimento não é comum no backtest 1m
            },
            maxDrawdown: this.calculateMaxDrawdown(),
            auditedSignals: this.auditLogs.length,
            acceptedSignals: acceptedSignals.length,
            rejectedSignals: rejectedSignals.length,
            rejectedByReason,
            rejectedByRegime,
            scoreBuckets,
            regimeBuckets,
            maxConsecutiveLosses: this.metrics.maxConsecutiveLosses,
            avgDuration: this.history.reduce((s, t) => s + t.duration, 0) / totalTrades
        },
        trades: this.history,
        auditLogs: this.auditLogs,
        equityCurve: this.equityCurve
    };
  }
}
