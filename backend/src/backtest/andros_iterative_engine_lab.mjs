import fs from 'fs';
import path from 'path';
import { runLiveReplayBinance30d } from './liveReplayEngine.js';

const phase = String(process.argv[2] || 'baseline').trim().toLowerCase();
const symbol = String(process.env.LAB_SYMBOL || 'BTCUSDT').trim().toUpperCase();
const display = String(process.env.LAB_DISPLAY || 'BTC/USDT').trim();
const split = String(process.env.LAB_SPLIT || 'calibration').trim().toLowerCase();
const endTime = Date.parse(process.env.LAB_END_TIME || '2025-07-01T00:00:00.000Z');
const days = Math.max(30, Number(process.env.LAB_DAYS || 90));
const warmupDays = Math.max(90, Number(process.env.LAB_WARMUP_DAYS || 245));
const baseOutput = path.resolve(process.env.LAB_OUTPUT_DIR || 'audit_results/andros_iterative_engine_lab');
const outputDir = path.join(baseOutput, phase);

if (!Number.isFinite(endTime)) {
  throw new Error(`LAB_END_TIME invalido: ${process.env.LAB_END_TIME}`);
}

fs.mkdirSync(outputDir, { recursive: true });

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeSide(trade = {}) {
  const raw = String(trade.side || trade.signal || trade.direction || '').toUpperCase();
  if (raw.includes('LONG') || raw === 'BUY') return 'LONG';
  if (raw.includes('SHORT') || raw === 'SELL') return 'SHORT';
  return 'UNKNOWN';
}

function summarizeBySide(trades = []) {
  const groups = new Map();
  for (const trade of trades) {
    const side = normalizeSide(trade);
    if (!groups.has(side)) groups.set(side, []);
    groups.get(side).push(trade);
  }

  return [...groups.entries()].map(([side, rows]) => {
    const wins = rows.filter(row => finite(row.netPnl) > 0);
    const losses = rows.filter(row => finite(row.netPnl) < 0);
    const grossProfit = wins.reduce((sum, row) => sum + finite(row.netPnl), 0);
    const grossLoss = Math.abs(losses.reduce((sum, row) => sum + finite(row.netPnl), 0));
    const netPnl = rows.reduce((sum, row) => sum + finite(row.netPnl), 0);
    return {
      side,
      trades: rows.length,
      wins: wins.length,
      losses: losses.length,
      winRate: rows.length ? (wins.length / rows.length) * 100 : 0,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0,
      netPnl,
      expectancy: rows.length ? netPnl / rows.length : 0,
    };
  });
}

function compactMode(mode = {}) {
  const summary = mode.summary || {};
  return {
    key: mode.key,
    label: mode.label,
    observation: mode.observation,
    summary: {
      initialCapital: finite(summary.initialCapital, 100),
      finalCapital: finite(summary.finalCapital, 100),
      netPnl: finite(summary.netPnl),
      returnPct: finite(summary.returnPct),
      trades: finite(summary.trades),
      wins: finite(summary.wins),
      losses: finite(summary.losses),
      breakEven: finite(summary.breakEven),
      winRate: finite(summary.winRate),
      profitFactor: Number.isFinite(Number(summary.profitFactor)) ? Number(summary.profitFactor) : null,
      expectancy: finite(summary.expectancy),
      maxDrawdownPct: finite(summary.maxDrawdownPct),
      avgWin: finite(summary.avgWin),
      avgLoss: finite(summary.avgLoss),
      avgR: finite(summary.avgR),
      bestStreak: finite(summary.bestStreak),
      worstStreak: finite(summary.worstStreak),
    },
    costs: mode.costs || {},
    bySetup: mode.bySetup || [],
    bySymbol: mode.bySymbol || [],
    bySide: summarizeBySide(mode.trades || []),
    rejectedSummary: mode.rejectedSummary || null,
    movementCapture: mode.movementCapture?.summary || null,
    auditTrailSummary: mode.auditTrailSummary || null,
    opportunityAuditSummary: mode.opportunityAuditSummary || null,
    decisionsCount: finite(mode.decisionsCount),
    sampleTrades: (mode.trades || []).slice(0, 20).map(trade => ({
      symbol: trade.symbol,
      side: normalizeSide(trade),
      setup: trade.setup || 'UNKNOWN',
      entryTime: trade.entryTime || trade.openedAt || trade.timestamp || null,
      exitTime: trade.exitTime || trade.closedAt || null,
      netPnl: finite(trade.netPnl),
      resultR: finite(trade.resultR),
      closeReason: trade.closeReason || trade.exitReason || null,
      executionMode: trade.executionMode || null,
    })),
  };
}

const candidatePhase = phase === 'candidate';
const response = await runLiveReplayBinance30d({
  root: process.cwd(),
  outputDir,
  endTime,
  days,
  warmupDays,
  symbols: [{ display, alternatives: [symbol] }],
  marketType: 'futures',
  decisionTimeframe: '1h',
  decisionSampleStep: 1,
  modes: candidatePhase ? ['conservative', 'hunter'] : phase === 'fixed_shadow_on' ? ['conservative'] : ['conservative', 'hunter'],
  lifecycleCompare: candidatePhase,
  timingReentryCompare: candidatePhase,
  opportunityAudit: false,
  auditCompare: false,
  compactOutput: true,
  captureHorizonCandles: 288,
  captureMinMovePct: 0.8,
  riskPct: 0.01,
  maxSimultaneous: 2,
  maxTradesPerDay: 5,
  feeRate: 0.0005,
  defaultSlippage: 0.0003,
  highSlippageMin: 0.001,
  highSlippageMax: 0.0025,
  partialModel: 'principal',
  progress: true,
  refresh: false,
});

const result = response.result || {};
const compact = {
  schemaVersion: 'andros-iterative-engine-lab-v1',
  generatedAt: new Date().toISOString(),
  sourceCommit: process.env.GITHUB_SHA || null,
  phase,
  split,
  symbol,
  display,
  window: result.window || null,
  marketType: result.marketType || 'futures',
  decisionTimeframe: result.decisionTimeframe || '1h',
  decisionSampleStep: result.decisionSampleStep || 1,
  lookaheadFailures: finite(result.lookaheadFailures),
  analysisHistoryPolicy: result.analysisHistoryPolicy || null,
  riskConfig: result.riskConfig || null,
  verdict: result.verdict || null,
  productionComparison: result.productionComparison || null,
  movementCaptureComparison: result.movementCaptureComparison || null,
  modes: (result.modes || []).map(compactMode),
};

const jsonPath = path.join(outputDir, `lab_summary_${phase}.json`);
fs.writeFileSync(jsonPath, JSON.stringify(compact, null, 2));

const lines = [];
lines.push(`# Andros Iterative Engine Lab — ${display} — ${split} — ${phase}`);
lines.push('');
lines.push(`Janela: ${compact.window?.startIso || '-'} ate ${compact.window?.endIso || '-'}`);
lines.push(`Falhas anti-lookahead: ${compact.lookaheadFailures}`);
lines.push(`Nexus Agents Shadow desativados: ${String(process.env.NEXUS_AGENTS_SHADOW_DISABLED || '').toLowerCase() === 'true' ? 'SIM' : 'NAO'}`);
lines.push('');
lines.push('| Modo | Trades | Win rate | PF | Retorno | Expectativa | DD maximo |');
lines.push('|---|---:|---:|---:|---:|---:|---:|');
for (const mode of compact.modes) {
  const s = mode.summary;
  const pf = s.profitFactor == null ? 'INF/ND' : s.profitFactor.toFixed(2);
  lines.push(`| ${mode.label} | ${s.trades} | ${s.winRate.toFixed(2)}% | ${pf} | ${s.returnPct.toFixed(2)}% | ${s.expectancy.toFixed(4)} | ${s.maxDrawdownPct.toFixed(2)}% |`);
}
lines.push('');
lines.push('## Principais rejeicoes');
lines.push('');
for (const mode of compact.modes) {
  const reasons = (mode.rejectedSummary?.topReasons || []).slice(0, 8).map(item => `${item.reason} (${item.count})`).join('; ');
  lines.push(`- **${mode.label}:** ${reasons || 'sem dados'}`);
}
lines.push('');
lines.push('## Resultado por setup');
lines.push('');
for (const mode of compact.modes) {
  lines.push(`### ${mode.label}`);
  for (const row of mode.bySetup || []) {
    const pf = Number.isFinite(Number(row.profitFactor)) ? Number(row.profitFactor).toFixed(2) : 'INF/ND';
    lines.push(`- ${row.key}: trades=${row.trades}, winRate=${finite(row.winRate).toFixed(2)}%, PF=${pf}, PnL=${finite(row.pnl).toFixed(4)}`);
  }
  if (!(mode.bySetup || []).length) lines.push('- Nenhum trade fechado.');
}

const mdPath = path.join(outputDir, `lab_summary_${phase}.md`);
fs.writeFileSync(mdPath, `${lines.join('\n')}\n`, 'utf8');

console.log(JSON.stringify({ jsonPath, mdPath, lookaheadFailures: compact.lookaheadFailures, modes: compact.modes.map(mode => ({ key: mode.key, summary: mode.summary })) }, null, 2));

if (compact.lookaheadFailures > 0) process.exitCode = 2;
