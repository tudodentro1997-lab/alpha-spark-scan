import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../../utils/logger.js';
import { Settings } from '../../models/Settings.js';
import { Trade } from '../../models/Trade.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../../data');
const JOURNAL_PATH = path.join(DATA_DIR, 'signal_journal.json');
const DAY_MS = 24 * 60 * 60 * 1000;
const AUTO_LEARNER_POLICY_VERSION = 'chronological-holdout-v1';
const TRAINING_DAYS = 30;
const VALIDATION_DAYS = 15;
const MIN_SANDBOX_OUTCOMES = 10;

export function isAutoLearnerOperationallyAllowed(env = process.env) {
  return env?.DECISION_AUTO_LEARNER_ENABLED === 'true';
}

const FACTORY_WEIGHTS = {
  enabled: false,
  familyMultipliers: {
    structure: 1.0,
    location: 1.0,
    flow: 1.0,
    momentum: 1.0,
    htf: 1.0
  },
  familyCaps: {
    structure: 30,
    location: 16,
    flow: 14,
    momentum: 18,
    htf: 18
  },
  metrics: {
    lastOptimizationAt: null,
    sandboxWinRate: 0,
    sandboxProfitFactor: 0,
    sandboxTotalTrades: 0,
    validationPolicyVersion: null,
    trainingWindow: null,
    validationWindow: null
  }
};

const ABSOLUTE_LIMITS = {
  multipliers: { min: 0.7, max: 1.3 },
  caps: {
    structure: { min: 20, max: 40, default: 30 },
    location: { min: 10, max: 24, default: 16 },
    flow: { min: 8, max: 20, default: 14 },
    momentum: { min: 12, max: 26, default: 18 },
    htf: { min: 12, max: 26, default: 18 }
  }
};
const MIN_ADAPTIVE_OUTCOMES = 30;

const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

export function buildOptimizationWindows(now = Date.now(), {
  trainingDays = TRAINING_DAYS,
  validationDays = VALIDATION_DAYS
} = {}) {
  const validationEnd = Number(now);
  const validationStart = validationEnd - (validationDays * DAY_MS);
  const trainingEnd = validationStart;
  const trainingStart = trainingEnd - (trainingDays * DAY_MS);
  return {
    training: { start: trainingStart, end: trainingEnd },
    validation: { start: validationStart, end: validationEnd },
    overlapMs: Math.max(0, Math.min(trainingEnd, validationEnd) - Math.max(trainingStart, validationStart))
  };
}

function timestampInWindow(timestamp, window) {
  const value = Number(timestamp instanceof Date ? timestamp.getTime() : timestamp);
  return Number.isFinite(value) && value >= window.start && value < window.end;
}

export class DecisionAutoLearnerService {
  constructor() {
    this.activeWeights = JSON.parse(JSON.stringify(FACTORY_WEIGHTS));
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    try {
      const doc = await Settings.findOne({ key: 'adaptive_weights' });
      if (doc && doc.value) {
        this.activeWeights = this.sanitizeWeights(doc.value);
        logger.info('[AUTO LEARNER] Pesos adaptativos carregados do MongoDB com sucesso.');
      } else {
        this.activeWeights = JSON.parse(JSON.stringify(FACTORY_WEIGHTS));
        logger.info('[AUTO LEARNER] Nenhuma calibragem salva encontrada. Usando padrão de fábrica.');
      }
    } catch (err) {
      logger.error(`[AUTO LEARNER] Erro na inicialização: ${err.message}. Usando fallback de fábrica.`);
      this.activeWeights = JSON.parse(JSON.stringify(FACTORY_WEIGHTS));
    }
    this.initialized = true;
  }

  sanitizeWeights(weights, {
    operationallyAllowed = isAutoLearnerOperationallyAllowed()
  } = {}) {
    const sanitized = JSON.parse(JSON.stringify(FACTORY_WEIGHTS));
    if (!weights || typeof weights !== 'object') return sanitized;

    const requestedEnabled = weights.enabled === true;
    
    if (weights.familyMultipliers && typeof weights.familyMultipliers === 'object') {
      for (const key of Object.keys(sanitized.familyMultipliers)) {
        if (typeof weights.familyMultipliers[key] === 'number') {
          sanitized.familyMultipliers[key] = clamp(
            weights.familyMultipliers[key], 
            ABSOLUTE_LIMITS.multipliers.min, 
            ABSOLUTE_LIMITS.multipliers.max
          );
        }
      }
    }

    if (weights.familyCaps && typeof weights.familyCaps === 'object') {
      for (const key of Object.keys(sanitized.familyCaps)) {
        if (typeof weights.familyCaps[key] === 'number') {
          const lim = ABSOLUTE_LIMITS.caps[key];
          sanitized.familyCaps[key] = Math.round(clamp(weights.familyCaps[key], lim.min, lim.max));
        }
      }
    }

    if (weights.metrics && typeof weights.metrics === 'object') {
      sanitized.metrics = {
        lastOptimizationAt: weights.metrics.lastOptimizationAt || null,
        sandboxWinRate: typeof weights.metrics.sandboxWinRate === 'number' ? weights.metrics.sandboxWinRate : 0,
        sandboxProfitFactor: typeof weights.metrics.sandboxProfitFactor === 'number' ? weights.metrics.sandboxProfitFactor : 0,
        sandboxTotalTrades: typeof weights.metrics.sandboxTotalTrades === 'number' ? weights.metrics.sandboxTotalTrades : 0,
        validationPolicyVersion: weights.metrics.validationPolicyVersion || null,
        trainingWindow: weights.metrics.trainingWindow || null,
        validationWindow: weights.metrics.validationWindow || null
      };
    }

    sanitized.enabled = operationallyAllowed &&
      requestedEnabled &&
      sanitized.metrics.validationPolicyVersion === AUTO_LEARNER_POLICY_VERSION;
    return sanitized;
  }

  getAdaptiveWeights() {
    if (!this.initialized) {
      // Fallback síncrono ultra-rápido se chamado antes do init
      return {
        enabled: this.activeWeights.enabled,
        familyCaps: this.activeWeights.familyCaps,
        familyMultipliers: this.activeWeights.familyMultipliers
      };
    }

    if (!this.activeWeights.enabled) {
      return {
        enabled: false,
        familyCaps: FACTORY_WEIGHTS.familyCaps,
        familyMultipliers: FACTORY_WEIGHTS.familyMultipliers
      };
    }

    return {
      enabled: true,
      familyCaps: this.activeWeights.familyCaps,
      familyMultipliers: this.activeWeights.familyMultipliers
    };
  }

  async setEnabled(enabled) {
    await this.init();
    const operationallyAllowed = isAutoLearnerOperationallyAllowed();
    const canEnable = operationallyAllowed &&
      this.activeWeights.metrics?.validationPolicyVersion === AUTO_LEARNER_POLICY_VERSION;
    this.activeWeights.enabled = !!enabled && canEnable;
    await Settings.updateOne(
      { key: 'adaptive_weights' },
      { $set: { 'value.enabled': this.activeWeights.enabled, updatedAt: new Date() } },
      { upsert: true }
    );
    if (enabled && !operationallyAllowed) {
      logger.warn('[AUTO LEARNER] Ativacao rejeitada: DECISION_AUTO_LEARNER_ENABLED nao esta explicitamente habilitado.');
    } else if (enabled && !canEnable) {
      logger.warn('[AUTO LEARNER] Ativacao rejeitada: pesos ainda nao possuem validacao cronologica atual.');
    } else {
      logger.info(`[AUTO LEARNER] Modo autoaprendizado ${this.activeWeights.enabled ? 'HABILITADO' : 'DESABILITADO'}.`);
    }
    return this.activeWeights;
  }

  async resetToFactory() {
    await Settings.deleteOne({ key: 'adaptive_weights' });
    this.activeWeights = JSON.parse(JSON.stringify(FACTORY_WEIGHTS));
    logger.info('[AUTO LEARNER] Calibragem de fábrica restaurada (Botão de Emergência manual).');
    return this.activeWeights;
  }

  readJournalRecords() {
    try {
      if (!fs.existsSync(JOURNAL_PATH)) return [];
      const raw = fs.readFileSync(JOURNAL_PATH, 'utf8');
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      logger.error(`[AUTO LEARNER] Erro ao ler signal_journal.json: ${err.message}`);
      return [];
    }
  }

  async runDailyOptimization() {
    await this.init();
    logger.info('[AUTO LEARNER] Iniciando ciclo diário de sintonização adaptativa...');

    const now = Date.now();
    const windows = buildOptimizationWindows(now);
    if (windows.overlapMs !== 0) {
      throw new Error('Janelas de treino e validacao do Auto Learner estao sobrepostas.');
    }
    
    // Carregar treino e holdout, mantendo as janelas cronologicamente isoladas.
    const journalRecords = this.readJournalRecords().filter(r =>
      timestampInWindow(r.timestamp, {
        start: windows.training.start,
        end: windows.validation.end
      })
    );
    const trainingJournalRecords = journalRecords.filter(r =>
      timestampInWindow(r.timestamp, windows.training)
    );
    let closedTrades = [];
    try {
      closedTrades = await Trade.find({
        status: 'CLOSED',
        timestamp: {
          $gte: new Date(windows.training.start),
          $lt: new Date(windows.training.end)
        },
        isManual: { $ne: true },
        orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' }
      }).lean();
    } catch (dbErr) {
      logger.warn(`[AUTO LEARNER] Falha ao ler Trades do banco: ${dbErr.message}. Usando apenas Signal Journal.`);
    }

    // Unificar sinais com desfechos válidos (onde temos PNL e outcome conhecido)
    const validOutcomes = [];
    
    // 1. Processar registros do Journal
    for (const record of trainingJournalRecords) {
      const outcome = String(record.outcome || '').toUpperCase();
      const isTerminal = ['WIN', 'TP', 'LOSS', 'SL', 'PROFIT'].includes(outcome);
      const hasPnl = typeof record.pnl === 'number' && Number.isFinite(record.pnl);
      if ((isTerminal || hasPnl) && record.features && record.features.scoreFamilies) {
        validOutcomes.push({
          symbol: record.symbol,
          direction: record.direction,
          timestamp: Number(record.timestamp),
          pnl: hasPnl ? record.pnl : (['WIN', 'TP', 'PROFIT'].includes(outcome) ? 1.0 : -1.0),
          scoreFamilies: record.features.scoreFamilies,
          scoreComponents: record.features.scoreComponents || {},
          technicalConfluence: record.score || 0,
          directionalScores: record.features.decision || {}
        });
      }
    }

    // 2. Mesclar com Trades do MongoDB se não estiverem duplicados
    for (const trade of closedTrades) {
      const tradeTimestamp = trade.timestamp instanceof Date ? trade.timestamp.getTime() : Number(trade.timestamp);
      const alreadyHas = validOutcomes.some(o =>
        o.symbol === trade.symbol &&
        Number.isFinite(tradeTimestamp) &&
        Math.abs(Number(o.timestamp) - tradeTimestamp) < 5 * 60 * 1000
      );
      if (!alreadyHas && trade.score && trade.tradeContext) {
        // Tenta achar um registro correspondente no journal para pegar a assinatura de famílias
        const matchingJournal = trainingJournalRecords.find(jr =>
          jr.symbol === trade.symbol &&
          Number.isFinite(tradeTimestamp) &&
          Math.abs(jr.timestamp - tradeTimestamp) < 5 * 60 * 1000
        );

        if (matchingJournal && matchingJournal.features && matchingJournal.features.scoreFamilies) {
          validOutcomes.push({
            symbol: trade.symbol,
            direction: trade.type,
            timestamp: tradeTimestamp,
            pnl: trade.pnl,
            scoreFamilies: matchingJournal.features.scoreFamilies,
            scoreComponents: matchingJournal.features.scoreComponents || {},
            technicalConfluence: trade.score,
            directionalScores: matchingJournal.features.decision || {}
          });
        }
      }
    }

    if (validOutcomes.length < MIN_ADAPTIVE_OUTCOMES) {
      logger.info(`[AUTO LEARNER] Amostra insuficiente na janela de treino (${validOutcomes.length}/${MIN_ADAPTIVE_OUTCOMES}). Calibragem mantida segura.`);
      return {
        success: false,
        reason: `Amostra insuficiente na janela de treino (${validOutcomes.length}/${MIN_ADAPTIVE_OUTCOMES}).`,
        activeWeights: this.activeWeights
      };
    }

    logger.info(`[AUTO LEARNER] Analisando base consolidada com ${validOutcomes.length} desfechos para otimização por reforço.`);

    // Algoritmo de Reforço Estocástico
    const currentMults = { ...this.activeWeights.familyMultipliers };
    const proposedMults = { ...currentMults };

    for (const key of Object.keys(proposedMults)) {
      let adjustment = 0;
      for (const outcome of validOutcomes) {
        const familyScore = Number(outcome.scoreFamilies[key] || 0);
        // Só aplicamos reforço se a família contribuiu ativamente para a tomada de decisão (confluência técnica positiva)
        if (familyScore > 0) {
          const pnlWeight = Math.max(1, Math.log1p(Math.abs(outcome.pnl || 0))); // Reforço ponderado pela magnitude
          if (outcome.pnl > 0) {
            adjustment += 0.01 * pnlWeight; // Reforço positivo
          } else if (outcome.pnl < 0) {
            adjustment -= 0.015 * pnlWeight; // Ajuste corretivo por perda
          }
        }
      }
      
      // Aplicar o ajuste calculado
      proposedMults[key] = currentMults[key] + adjustment;

      // ── Camada de Blindagem 3: Filtro de Variação Gradual (Outlier Guard) ──
      // Máximo de 5% de variação diária em relação ao multiplicador anterior ativo
      const maxAllowedChange = currentMults[key] * 0.05;
      const minMult = currentMults[key] - maxAllowedChange;
      const maxMult = currentMults[key] + maxAllowedChange;
      proposedMults[key] = clamp(proposedMults[key], minMult, maxMult);

      // ── Camada de Blindagem 2: Clamping absoluto [0.7, 1.3] ──
      proposedMults[key] = clamp(proposedMults[key], ABSOLUTE_LIMITS.multipliers.min, ABSOLUTE_LIMITS.multipliers.max);
      proposedMults[key] = Number(proposedMults[key].toFixed(4));
    }

    // Sintonizar os caps baseado nos multiplicadores propostos de forma proporcional e clamping rígido
    const proposedCaps = {};
    for (const key of Object.keys(proposedMults)) {
      const defaultCap = ABSOLUTE_LIMITS.caps[key].default;
      const limits = ABSOLUTE_LIMITS.caps[key];
      proposedCaps[key] = Math.round(clamp(defaultCap * proposedMults[key], limits.min, limits.max));
    }

    // Rodar Sandbox de Replay de 15 dias para verificar a sanidade
    const proposedWeights = {
      familyMultipliers: proposedMults,
      familyCaps: proposedCaps
    };

    const sandboxResult = this.runSandboxBacktest(proposedWeights, journalRecords, windows.validation);

    // ── Camada de Blindagem 4: Sandbox de Sanidade Silenciosa ──
    const activeSandbox = this.runSandboxBacktest({
      familyMultipliers: currentMults,
      familyCaps: this.activeWeights.familyCaps
    }, journalRecords, windows.validation);

    const activePF = activeSandbox.profitFactor || 1.0;
    const proposedPF = sandboxResult.profitFactor || 0.0;

    logger.info(`[AUTO LEARNER] Sandbox Replay finalizado. PF Atual: ${activePF.toFixed(2)} | PF Proposto: ${proposedPF.toFixed(2)}.`);

    if (sandboxResult.totalTrades < MIN_SANDBOX_OUTCOMES) {
      logger.warn(`[AUTO LEARNER] Otimizacao rejeitada: holdout com apenas ${sandboxResult.totalTrades}/${MIN_SANDBOX_OUTCOMES} resultados.`);
      return {
        success: false,
        reason: `Holdout cronologico insuficiente (${sandboxResult.totalTrades}/${MIN_SANDBOX_OUTCOMES}).`,
        activeWeights: this.activeWeights
      };
    }

    if (proposedPF < 1.2 || proposedPF < activePF) {
      logger.warn(`[AUTO LEARNER] Otimização Proposta rejeitada na Sandbox. PF Proposto (${proposedPF.toFixed(2)}) abaixo do limiar (1.2) ou menor que o Atual (${activePF.toFixed(2)}).`);
      return {
        success: false,
        reason: `Rejeitado na Sandbox: PF Proposto (${proposedPF.toFixed(2)}) abaixo de 1.2 ou menor que o atual (${activePF.toFixed(2)}).`,
        activeWeights: this.activeWeights
      };
    }

    // Se passou na Sandbox, salvar os pesos
    this.activeWeights.familyMultipliers = proposedMults;
    this.activeWeights.familyCaps = proposedCaps;
    this.activeWeights.metrics = {
      lastOptimizationAt: new Date(),
      sandboxWinRate: Number(sandboxResult.winRate.toFixed(1)),
      sandboxProfitFactor: Number(proposedPF.toFixed(2)),
      sandboxTotalTrades: sandboxResult.totalTrades,
      validationPolicyVersion: AUTO_LEARNER_POLICY_VERSION,
      trainingWindow: {
        start: new Date(windows.training.start),
        end: new Date(windows.training.end)
      },
      validationWindow: {
        start: new Date(windows.validation.start),
        end: new Date(windows.validation.end)
      }
    };

    await Settings.updateOne(
      { key: 'adaptive_weights' },
      { $set: { value: this.activeWeights, updatedAt: new Date() } },
      { upsert: true }
    );

    logger.info('[AUTO LEARNER] Sintonização dinâmica aprovada e salva no banco de dados com sucesso!');
    return {
      success: true,
      activeWeights: this.activeWeights
    };
  }

  runSandboxBacktest(proposedWeights, journalRecords = null, validationWindow = null) {
    const records = journalRecords || this.readJournalRecords();
    const window = validationWindow || buildOptimizationWindows(Date.now()).validation;
    
    // Filtrar sinais operados de fato nos últimos 15 dias que possuem desfecho
    const testSample = records.filter(r => 
      timestampInWindow(r.timestamp, window) &&
      ['WIN', 'TP', 'LOSS', 'SL', 'PROFIT'].includes(String(r.outcome || '').toUpperCase()) &&
      typeof r.pnl === 'number' &&
      r.features && 
      r.features.scoreFamilies &&
      r.features.decision
    );

    let wins = 0;
    let losses = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let simulatedTrades = 0;

    for (const record of testSample) {
      const activeMults = this.activeWeights.familyMultipliers;
      const proposedMults = proposedWeights.familyMultipliers;

      // Calcular o score técnico recalculado baseado na assinatura das famílias
      const activeTechnicalScore = record.score || 8.0;
      let scoreShift = 0;

      for (const key of Object.keys(proposedMults)) {
        const familyScore = Number(record.features.scoreFamilies[key] || 0);
        if (familyScore > 0) {
          const originalContribution = familyScore / (activeMults[key] || 1.0);
          const proposedContribution = originalContribution * proposedMults[key];
          scoreShift += (proposedContribution - familyScore);
        }
      }

      const proposedTechnicalScore = clamp(activeTechnicalScore + scoreShift * 10, 0, 100);

      // Decisão simulada: o trade seria aberto sob a nova calibragem?
      // Usamos as mesmas regras de proteção do bot (nota >= 65 para scout, >= 85 para alpha)
      const executionMode = record.executionMode || 'FULL';
      const recordedScoutMin = Number(
        record.executionPlan?.scout?.minScore ??
        record.features?.decision?.executionPlan?.scout?.minScore ??
        record.features?.executionPlan?.scout?.minScore
      );
      const requiredScore = executionMode === 'SCOUT'
        ? (Number.isFinite(recordedScoutMin) && recordedScoutMin > 0 ? recordedScoutMin : 62)
        : 85;

      if (proposedTechnicalScore >= requiredScore) {
        simulatedTrades++;
        const pnl = record.pnl;
        if (pnl > 0) {
          wins++;
          grossProfit += pnl;
        } else if (pnl < 0) {
          losses++;
          grossLoss += Math.abs(pnl);
        }
      }
    }

    const totalTrades = wins + losses;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 1.0);

    return {
      winRate,
      profitFactor: profitFactor === Infinity ? 5.0 : profitFactor,
      totalTrades
    };
  }
}

export const decisionAutoLearner = new DecisionAutoLearnerService();
