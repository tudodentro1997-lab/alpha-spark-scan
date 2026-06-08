import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { exchange } from './exchange.js';
import { getJournalRecords, saveJournalRecords } from './signalJournal.js';
import { classifyFrozenPlanResult, classifyTradeType, evaluateFrozenPlan, mapRouteToGroup, num } from './sharedEvaluator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const REPORTS_DIR = path.join(DATA_DIR, 'reports');
const TRADE_TYPE_LABELS = {
  pullback: 'Pullback',
  continuation: 'Continuacao de tendencia',
  reversal: 'Reversao',
  breakout: 'Rompimento',
  squeeze: 'Compressao',
  range: 'Lateralizacao',
  unclassified: 'Sem classificacao'
};
const ROUTE_LABELS = {
  trend: 'Continuacao de tendencia',
  breakout: 'Rompimento',
  reversal: 'Reversao',
  squeeze: 'Compressao',
  others: 'Sem classificacao'
};
const STAGE_LABELS = {
  WATCHING: 'Em observacao',
  SETUP: 'Tese formada',
  ENTRY: 'Ponto de entrada',
  EXECUTABLE: 'Pronto para entrada',
  BLOCKED: 'Bloqueado',
  NEUTRAL: 'Sem direcao',
  others: 'Sem etapa definida'
};
const SCORE_LABELS = {
  '0-65': 'Score ate 65',
  '65-75': 'Score 65 a 75',
  '75-85': 'Score 75 a 85',
  '85-95': 'Score 85 a 95',
  '95+': 'Score acima de 95',
  others: 'Sem faixa definida'
};

function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

/**
 * Helper to classify score into bucket
 */
function getScoreBucket(score = 0) {
  const s = Number(score) || 0;
  if (s >= 95) return '95+';
  if (s >= 85) return '85-95';
  if (s >= 75) return '75-85';
  if (s >= 65) return '65-75';
  return '0-65';
}

/**
 * Process a single pending signal and update its evaluation windows and outcome
 */
async function evaluateSignal(signal) {
  const symbol = signal.symbol;
  const marketType = signal.marketType || 'futures';
  const exchangeName = signal.exchangeSource || 'binance';
  const T = Number(signal.timestamp);

  const normalizedSymbol = exchange.normalizeSymbol(symbol, marketType);

  // Fetch 15m candles starting from the signal's timestamp
  // We request up to 350 candles to cover 72 hours (72 * 4 = 288 candles) plus some buffer
  const limit = 350;
  const candles = await exchange.fetchOHLCV(normalizedSymbol, '15m', limit, exchangeName, marketType, T);

  if (!Array.isArray(candles) || candles.length === 0) {
    logger.warn(`[PERIODIC EVALUATOR] Nao foi possivel buscar candles para ${symbol} (${marketType}) de T=${new Date(T).toISOString()}`);
    return signal;
  }

  // Filter out the trigger candle (avoid lookahead bias by looking strictly after T)
  const futureCandles = candles.filter(c => c.openTime > T);

  if (futureCandles.length === 0) {
    return signal; // No new candles yet
  }

  const direction = signal.direction;
  const entry = Number(signal.entry || 0);
  const stopLoss = Number(signal.stopLoss || 0);
  const takeProfits = [signal.takeProfit1, signal.takeProfit2, signal.takeProfit3].filter(Boolean);

  // Measure windows: 1h, 4h, 24h, 72h
  const windows = [1, 4, 24, 72];
  const windowEvaluations = {};

  for (const H of windows) {
    const windowMs = H * 60 * 60 * 1000;
    const windowCandles = futureCandles.filter(c => c.openTime <= T + windowMs);

    const outcome = evaluateFrozenPlan({
      side: direction,
      entry,
      stopLoss,
      takeProfits,
      futureCandles: windowCandles,
      maxCandles: windowCandles.length
    });
    const outcomeClass = classifyFrozenPlanResult(outcome.result);

    windowEvaluations[`${H}h`] = {
      result: outcome.result,
      resultClass: outcomeClass.result,
      isWin: outcomeClass.isWin,
      isLoss: outcomeClass.isLoss,
      partialWin: outcomeClass.partialWin,
      tp1ThenSl: outcomeClass.tp1ThenSl,
      hasTp1: outcomeClass.hasTp1,
      sameCandleLoss: outcomeClass.sameCandleLoss,
      targetHit: outcome.targetHit,
      targetLevel: outcome.targetLevel,
      stopHit: outcome.stopHit,
      candlesToResult: outcome.candlesToResult,
      pnlR: Number(num(outcome.pnlR).toFixed(4)),
      maxFavorableR: Number(num(outcome.maxFavorableR).toFixed(4)),
      maxAdverseR: Number(num(outcome.maxAdverseR).toFixed(4)),
      invalidReason: outcome.invalidReason
    };
  }

  const eval72h = windowEvaluations['72h'];
  const eval72hClass = classifyFrozenPlanResult(eval72h.result);
  const updatedAudit = { ...(signal.opportunityAudit || {}) };
  updatedAudit.mfeR = eval72h.maxFavorableR;
  updatedAudit.maeR = -Math.abs(eval72h.maxAdverseR); // Keep negative as convention
  updatedAudit.lastAuditAt = Date.now();
  updatedAudit.lastAuditPrice = futureCandles[futureCandles.length - 1].close;
  updatedAudit.tp1Hit = eval72hClass.hasTp1;
  updatedAudit.tp1ThenSl = eval72hClass.tp1ThenSl;
  updatedAudit.partialWin = eval72hClass.partialWin;
  updatedAudit.finalOutcome = eval72h.result;

  // Opportunity checks
  const isWatchingOrBlocked = ['WATCHING', 'GUARD_BLOCKED', 'BLOCKED'].includes(signal.stage || signal.signalStage) ||
    ['REJECTED', 'EXECUTION_BLOCKED'].includes(signal.decisionStatus);

  if (isWatchingOrBlocked) {
    if (eval72h.maxFavorableR >= 1.0) {
      updatedAudit.missedOpportunity = true;
      signal.missedOpportunity = true;
    }
    if (eval72h.maxAdverseR >= 1.0) {
      updatedAudit.correctlyAvoided = true;
    }
  }

  const isTerminal = eval72h.stopHit || 
    (eval72h.targetHit && eval72h.targetLevel === 'TP3') ||
    (Date.now() - T >= 72 * 60 * 60 * 1000);

  const updatedSignal = {
    ...signal,
    windowEvaluations,
    opportunityAudit: updatedAudit,
    mfe: eval72h.maxFavorableR,
    mae: eval72h.maxAdverseR
  };

  if (isTerminal) {
    updatedSignal.outcome = eval72h.result;
    updatedSignal.pnl = eval72h.pnlR;
    updatedSignal.resolvedAt = Date.now();
    logger.info(`[PERIODIC EVALUATOR] Sinal fechado para ${symbol}: ${eval72h.result} (PnL: ${eval72h.pnlR}R)`);
  }

  return updatedSignal;
}

/**
 * Group and calculate stats for a list of signals
 */
export function analyzeGroups(signals) {
  const statsTemplate = () => ({
    total: 0,
    pending: 0,
    resolved: 0,
    wins: 0,
    losses: 0,
    partialWins: 0,
    tp1ThenSl: 0,
    tp1Hits: 0,
    winRate: 0,
    totalPnLR: 0,
    avgMfeR: 0,
    avgMaeR: 0,
    missedOpportunities: 0,
    correctlyAvoided: 0,
    sumMfe: 0,
    sumMae: 0
  });

  const compileStats = (list) => {
    const s = statsTemplate();
    s.total = list.length;
    for (const item of list) {
      const isPending = item.outcome === 'PENDING' || !item.outcome;
      if (isPending) {
        s.pending++;
      } else {
        s.resolved++;
        s.totalPnLR += Number(item.pnl || 0);
        const outcomeMeta = classifyFrozenPlanResult(item.outcome);
        if (outcomeMeta.isWin) {
          s.wins++;
        } else if (outcomeMeta.isLoss) {
          s.losses++;
        }
        if (outcomeMeta.partialWin) {
          s.partialWins++;
        }
        if (outcomeMeta.tp1ThenSl) {
          s.tp1ThenSl++;
        }
        if (outcomeMeta.hasTp1) {
          s.tp1Hits++;
        }
      }
      
      const mfe = Number(item.mfe ?? item.opportunityAudit?.mfeR ?? 0);
      const mae = Number(item.mae ?? item.opportunityAudit?.maeR ?? 0);
      s.sumMfe += mfe;
      s.sumMae += mae;

      if (item.missedOpportunity === true || item.opportunityAudit?.missedOpportunity === true) {
        s.missedOpportunities++;
      }
      if (item.opportunityAudit?.correctlyAvoided === true) {
        s.correctlyAvoided++;
      }
    }

    if (s.resolved > 0) {
      s.winRate = Number(((s.wins / s.resolved) * 100).toFixed(2));
      s.totalPnLR = Number(s.totalPnLR.toFixed(4));
    }
    if (s.total > 0) {
      s.avgMfeR = Number((s.sumMfe / s.total).toFixed(4));
      s.avgMaeR = Number((s.sumMae / s.total).toFixed(4));
    }

    delete s.sumMfe;
    delete s.sumMae;
    return s;
  };

  // Group by Score
  const byScore = {
    '65-75': [],
    '75-85': [],
    '85-95': [],
    '95+': [],
    'others': []
  };

  // Group by Stage
  const byStage = {
    'WATCHING': [],
    'SETUP': [],
    'ENTRY': [],
    'EXECUTABLE': [],
    'BLOCKED': [],
    'others': []
  };

  // Group by Route
  const byRoute = {
    'trend': [],
    'breakout': [],
    'reversal': [],
    'squeeze': [],
    'others': []
  };

  // Group by user-facing trade type
  const byTradeType = {
    pullback: [],
    continuation: [],
    reversal: [],
    breakout: [],
    squeeze: [],
    range: [],
    unclassified: []
  };

  // Group by Blocker
  const byBlocker = {};

  // Group by Asset
  const byAsset = {};

  // Group by Timeframe
  const byTimeframe = {};

  for (const signal of signals) {
    // Score
    const scoreBucket = getScoreBucket(signal.score);
    if (byScore[scoreBucket]) byScore[scoreBucket].push(signal);
    else byScore['others'].push(signal);

    // Stage
    const stage = String(signal.stage || signal.signalStage || 'WATCHING').toUpperCase();
    let stageKey = 'others';
    if (['WATCHING', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(stage)) {
      stageKey = stage;
    } else if (stage.includes('BLOCK') || signal.decisionStatus === 'REJECTED') {
      stageKey = 'BLOCKED';
    }
    byStage[stageKey].push(signal);

    // Route
    const routeGroup = mapRouteToGroup(signal.routeKey || signal.route, signal.setupQuality || signal.features?.decision?.setupType);
    if (byRoute[routeGroup]) byRoute[routeGroup].push(signal);
    else byRoute['others'].push(signal);

    // Trade type
    const tradeType = classifyTradeType(signal);
    if (byTradeType[tradeType]) byTradeType[tradeType].push(signal);
    else byTradeType.unclassified.push(signal);

    // Blockers
    const blockers = signal.blockers || signal.executionBlockers || [];
    for (const blocker of blockers) {
      if (!byBlocker[blocker]) byBlocker[blocker] = [];
      byBlocker[blocker].push(signal);
    }

    // Asset
    const asset = signal.symbol;
    if (!byAsset[asset]) byAsset[asset] = [];
    byAsset[asset].push(signal);

    // Timeframe
    const tf = signal.executionTF || '15m';
    if (!byTimeframe[tf]) byTimeframe[tf] = [];
    byTimeframe[tf].push(signal);
  }

  const result = {
    overall: compileStats(signals),
    byScore: {},
    byStage: {},
    byRoute: {},
    byTradeType: {},
    byBlocker: {},
    byAsset: {},
    byTimeframe: {}
  };

  for (const [k, v] of Object.entries(byScore)) {
    if (v.length > 0) result.byScore[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byStage)) {
    if (v.length > 0) result.byStage[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byRoute)) {
    if (v.length > 0) result.byRoute[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byTradeType)) {
    if (v.length > 0) result.byTradeType[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byBlocker)) {
    result.byBlocker[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byAsset)) {
    result.byAsset[k] = compileStats(v);
  }
  for (const [k, v] of Object.entries(byTimeframe)) {
    result.byTimeframe[k] = compileStats(v);
  }

  return result;
}

/**
 * Generate a Markdown representation of the reports
 */
export function buildMarkdownReportText(dateStr, data) {
  let md = `# Relatório de Desempenho do Radar — ${dateStr}\n\n`;
  md += `*Gerado em: ${new Date().toLocaleString()}*\n\n`;
  md += `*Win Rate considera TP1 + SL como acerto parcial.*\n\n`;

  // Overall Summary
  md += `## Resumo Geral\n\n`;
  md += `| Métrica | Valor |\n`;
  md += `| --- | --- |\n`;
  md += `| **Total de Sinais** | ${data.overall.total} |\n`;
  md += `| **Sinais Pendentes** | ${data.overall.pending} |\n`;
  md += `| **Sinais Fechados** | ${data.overall.resolved} |\n`;
  md += `| **Vitórias (Wins)** | ${data.overall.wins} |\n`;
  md += `| **Derrotas (Losses)** | ${data.overall.losses} |\n`;
  md += `| **Vitórias Parciais (TPx + SL)** | ${data.overall.partialWins} |\n`;
  md += `| **TP1 + SL** | ${data.overall.tp1ThenSl} |\n`;
  md += `| **Acertos com TP1** | ${data.overall.tp1Hits} |\n`;
  md += `| **Win Rate** | ${data.overall.winRate}% |\n`;
  md += `| **Total PnL (R)** | ${data.overall.totalPnLR}R |\n`;
  md += `| **Média MFE (R)** | ${data.overall.avgMfeR}R |\n`;
  md += `| **Média MAE (R)** | ${data.overall.avgMaeR}R |\n`;
  md += `| **Oportunidades Perdidas (+1R)** | ${data.overall.missedOpportunities} |\n`;
  md += `| **Bloqueios Corretos (-1R)** | ${data.overall.correctlyAvoided} |\n\n`;

  // By Score
  md += `## Por Score\n\n`;
  md += `| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [bucket, stats] of Object.entries(data.byScore)) {
    md += `| **${SCORE_LABELS[bucket] || bucket}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Trade Type
  md += `## Por Tipo de Trade\n\n`;
  md += `| Tipo | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [tradeType, stats] of Object.entries(data.byTradeType || {})) {
    md += `| **${TRADE_TYPE_LABELS[tradeType] || tradeType}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Stage
  md += `## Por Estágio\n\n`;
  md += `| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [stage, stats] of Object.entries(data.byStage)) {
    md += `| **${STAGE_LABELS[stage] || stage}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Route
  md += `## Por Rota\n\n`;
  md += `| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [route, stats] of Object.entries(data.byRoute)) {
    md += `| **${ROUTE_LABELS[route] || route}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R | ${stats.missedOpportunities} | ${stats.correctlyAvoided} |\n`;
  }
  md += `\n`;

  // By Blocker Analysis
  md += `## Análise de Bloqueios (Blockers)\n\n`;
  md += `*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*\n\n`;
  md += `| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |\n`;
  md += `| --- | --- | --- | --- | --- |\n`;
  for (const [blocker, stats] of Object.entries(data.byBlocker)) {
    const blockerAccuracy = stats.total > 0
      ? ((stats.correctlyAvoided / (stats.correctlyAvoided + stats.missedOpportunities || 1)) * 100).toFixed(1) + '%'
      : 'N/A';
    md += `| \`${blocker}\` | ${stats.total} | ${stats.correctlyAvoided} | ${stats.missedOpportunities} | ${blockerAccuracy} |\n`;
  }
  md += `\n`;

  // By Asset (Top 15)
  md += `## Por Ativo (Top 15 por Volume de Sinais)\n\n`;
  md += `| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |\n`;
  md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
  const sortedAssets = Object.entries(data.byAsset)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 15);
  for (const [asset, stats] of sortedAssets) {
    md += `| **${asset}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R | ${stats.avgMfeR}R | ${stats.avgMaeR}R |\n`;
  }
  md += `\n`;

  // By Timeframe
  md += `## Por Timeframe\n\n`;
  md += `| Timeframe | Total | Fechados | Win Rate | PnL (R) |\n`;
  md += `| --- | --- | --- | --- | --- |\n`;
  for (const [tf, stats] of Object.entries(data.byTimeframe)) {
    md += `| **${tf}** | ${stats.total} | ${stats.resolved} | ${stats.winRate}% | ${stats.totalPnLR}R |\n`;
  }
  md += `\n`;

  return md;
}

/**
 * Main function to run periodic evaluation
 */
export async function runPeriodicEvaluation() {
  logger.info('[PERIODIC EVALUATOR] Iniciando avaliacao periodica de sinais...');

  try {
    const records = getJournalRecords();
    const pending = records.filter(r => {
      const isPending = r.outcome === 'PENDING' || !r.outcome;
      if (!isPending) return false;
      const isRejected = r.decisionStatus === 'REJECTED' || (r.source && String(r.source).endsWith('_rejected'));
      const isCooldown = r.source && String(r.source).endsWith('_cooldown');
      return !isRejected && !isCooldown;
    });

    if (pending.length === 0) {
      logger.info('[PERIODIC EVALUATOR] Nenhum sinal pendente para avaliar.');
    } else {
      const batchLimit = 100;
      const batch = pending.slice(0, batchLimit);
      logger.info(`[PERIODIC EVALUATOR] Encontrados ${pending.length} sinais pendentes. Processando lote de ${batch.length} sinais...`);

      // Evaluate pending signals sequentially to respect rate limits
      let count = 0;
      for (const signal of batch) {
        try {
          const updated = await evaluateSignal(signal);
          const index = records.findIndex(r => r.id === signal.id);
          if (index !== -1) {
            records[index] = updated;
          }
        } catch (err) {
          logger.error(`[PERIODIC EVALUATOR] Erro ao avaliar sinal ${signal.id} (${signal.symbol}): ${err.message}`);
        }

        count++;
        if (count % 50 === 0) {
          saveJournalRecords(records);
          logger.info(`[PERIODIC EVALUATOR] Salvo progresso intermediario: ${count}/${batch.length} sinais avaliados.`);
        }

        // Small delay to avoid hammering the API
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      saveJournalRecords(records);
      logger.info('[PERIODIC EVALUATOR] Journal de sinais atualizado e gravado.');
    }

    // Generate daily report (for today)
    const todayStr = new Date().toISOString().split('T')[0];
    ensureReportsDir();

    // Filter records to analyze only signals that actually entered the Radar/Nexus
    const radarRecords = records.filter(r => {
      const isRejected = r.decisionStatus === 'REJECTED' || (r.source && String(r.source).endsWith('_rejected'));
      const isCooldown = r.source && String(r.source).endsWith('_cooldown');
      return !isRejected && !isCooldown;
    });

    // Group signals that belong to today (by date detected)
    const todaySignals = radarRecords.filter(r => {
      const recordDate = new Date(r.timestamp).toISOString().split('T')[0];
      return recordDate === todayStr;
    });

    if (radarRecords.length > 0) {
      // Generate daily report based on today's signals
      // Fallback: If no signals occurred today, generate based on all records to keep it informative
      const signalsToReport = todaySignals.length > 0 ? todaySignals : radarRecords;
      const dateLabel = todaySignals.length > 0 ? todayStr : 'Historico Geral';

      logger.info(`[PERIODIC EVALUATOR] Gerando relatorio para: ${dateLabel} (${signalsToReport.length} sinais)`);
      const groupedData = analyzeGroups(signalsToReport);
      
      const jsonPath = path.join(REPORTS_DIR, `radar_report_${todayStr}.json`);
      fs.writeFileSync(jsonPath, JSON.stringify(groupedData, null, 2), 'utf8');

      const mdText = buildMarkdownReportText(dateLabel, groupedData);
      const mdPath = path.join(REPORTS_DIR, `radar_report_${todayStr}.md`);
      fs.writeFileSync(mdPath, mdText, 'utf8');

      logger.info(`[PERIODIC EVALUATOR] Relatorios salvos com sucesso: \n - JSON: ${jsonPath} \n - MD: ${mdPath}`);
    }

  } catch (error) {
    logger.error(`[PERIODIC EVALUATOR] Falha critica na avaliacao periodica: ${error.message}`);
  }
}
