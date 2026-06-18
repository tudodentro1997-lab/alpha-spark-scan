import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const symbols = [
  { display: 'BTC/USDT', alternatives: ['BTCUSDT'] },
  { display: 'ETH/USDT', alternatives: ['ETHUSDT'] },
  { display: 'SOL/USDT', alternatives: ['SOLUSDT'] },
  { display: 'PEPE/USDT', alternatives: ['1000PEPEUSDT', 'PEPEUSDT'] },
  { display: 'AVAX/USDT', alternatives: ['AVAXUSDT'] },
  { display: 'SHIB/USDT', alternatives: ['1000SHIBUSDT', 'SHIBUSDT'] },
  { display: 'BNB/USDT', alternatives: ['BNBUSDT'] },
  { display: 'XRP/USDT', alternatives: ['XRPUSDT'] },
  { display: 'LINK/USDT', alternatives: ['LINKUSDT'] },
  { display: 'DOGE/USDT', alternatives: ['DOGEUSDT'] }
];

function parseArgs(argv) {
  const args = {
    days: 90,
    warmupDays: 30,
    decisionTimeframe: '5m',
    decisionSampleStep: 1,
    refresh: false,
    auditCompare: false,
    auditSampleInterval: 24,
    lifecycleCompare: false,
    timingReentryCompare: false,
    captureHorizonCandles: 288,
    captureMinMovePct: 0.8,
    modes: null,
    endTime: null,
    productionJournalPath: null,
    productionToleranceMs: 10 * 60 * 1000,
    opportunityAudit: false,
    targetAuditHorizonCandles: 288,
    marketType: 'spot',
    riskPct: 0.01,
    maxSimultaneous: 3,
    maxTradesPerDay: 5,
    partialModel: 'principal'
  };

  for (const arg of argv) {
    if (arg === '--refresh') args.refresh = true;
    else if (arg === '--audit-compare') args.auditCompare = true;
    else if (arg === '--lifecycle-compare') args.lifecycleCompare = true;
    else if (arg === '--timing-reentry-compare') args.timingReentryCompare = true;
    else if (arg.startsWith('--audit-sample=')) args.auditSampleInterval = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-horizon-candles=')) args.captureHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-min-move-pct=')) args.captureMinMovePct = Number(arg.split('=')[1]);
    else if (arg.startsWith('--days=')) args.days = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--decision-timeframe=')) args.decisionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--decision-sample-step=')) args.decisionSampleStep = Number(arg.split('=')[1]);
    else if (arg.startsWith('--modes=')) args.modes = arg.split('=')[1].split(',').map(item => item.trim()).filter(Boolean);
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--production-journal=')) args.productionJournalPath = arg.slice('--production-journal='.length);
    else if (arg.startsWith('--production-tolerance-min=')) args.productionToleranceMs = Number(arg.split('=')[1]) * 60 * 1000;
    else if (arg === '--opportunity-audit') args.opportunityAudit = true;
    else if (arg.startsWith('--target-audit-horizon-candles=')) args.targetAuditHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--market=')) args.marketType = arg.split('=')[1];
    else if (arg.startsWith('--risk-pct=')) args.riskPct = Number(arg.split('=')[1]);
    else if (arg.startsWith('--max-simultaneous=')) args.maxSimultaneous = Number(arg.split('=')[1]);
    else if (arg.startsWith('--max-trades-per-day=')) args.maxTradesPerDay = Number(arg.split('=')[1]);
    else if (arg.startsWith('--partial-model=')) args.partialModel = arg.split('=')[1];
  }

  return args;
}

const args = parseArgs(process.argv.slice(2));

console.log('[LIVE REPLAY 90D] Iniciando validacao 90 dias / 10 moedas.');
console.log(`[LIVE REPLAY 90D] Dias=${args.days}, warmup=${args.warmupDays}, mercado=${args.marketType}, risco=${args.riskPct}, parciais=${args.partialModel}, decisao=${args.decisionTimeframe}, sampleStep=${args.decisionSampleStep}, modos=${args.modes?.join(',') || 'todos'}, auditoria=${args.auditCompare ? 'sim' : 'nao'}, lifecycle=${args.lifecycleCompare ? 'sim' : 'nao'}`);

try {
  const { result, jsonPath, mdPath, auditMdPath } = await runLiveReplayBinance30d({
    root: ROOT,
    days: args.days,
    warmupDays: args.warmupDays,
    decisionTimeframe: args.decisionTimeframe,
    decisionSampleStep: args.decisionSampleStep,
    symbols,
    refresh: args.refresh,
    modes: args.modes,
    lifecycleCompare: args.lifecycleCompare,
    timingReentryCompare: args.timingReentryCompare,
    captureHorizonCandles: args.captureHorizonCandles,
    captureMinMovePct: args.captureMinMovePct,
    auditCompare: args.auditCompare,
    auditSampleInterval: args.auditSampleInterval,
    endTime: args.endTime,
    productionJournalPath: args.productionJournalPath,
    productionToleranceMs: args.productionToleranceMs,
    opportunityAudit: args.opportunityAudit,
    targetAuditHorizonCandles: args.targetAuditHorizonCandles,
    marketType: args.marketType,
    riskPct: args.riskPct,
    maxSimultaneous: args.maxSimultaneous,
    maxTradesPerDay: args.maxTradesPerDay,
    partialModel: args.partialModel,
    progress: true,
    compactOutput: true
  });

  console.log('[LIVE REPLAY 90D] Concluido.');
  console.log(`JSON=${jsonPath}`);
  console.log(`MD=${mdPath}`);
  if (auditMdPath) console.log(`AUDIT=${auditMdPath}`);
  if (result.opportunityAuditFiles?.length) {
    for (const file of result.opportunityAuditFiles) console.log(`OPPORTUNITY_AUDIT=${file}`);
  }
  if (result.manualAuditCsvPath) console.log(`MANUAL_AUDIT_CSV=${result.manualAuditCsvPath}`);
  console.log(`LOOKAHEAD=${result.lookaheadFailures}`);
  for (const mode of result.modes) {
    const s = mode.summary;
    const pf = Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : 'INF';
    console.log(`${mode.label}: trades=${s.trades} win=${s.winRate.toFixed(2)} PF=${pf} final=${s.finalCapital.toFixed(2)} dd=${s.maxDrawdownPct.toFixed(2)}`);
    if (mode.movementCapture?.summary) {
      const c = mode.movementCapture.summary;
      console.log(`CAPTURE ${mode.label}: opp=${c.opportunities} exec=${c.executed} missed=${c.missed} largeMissed=${c.largeMissed} captured=${c.avgCapturedMovePct.toFixed(1)} late=${c.avgMoveLostBeforeEntryPct.toFixed(1)}`);
    }
  }
  if (result.auditData?.aggregate) {
    const a = result.auditData.aggregate;
    console.log(`AUDIT total=${a.total} agreement=${a.agreementPct} nexus=${a.nexusAccuracy} manual=${a.manualAccuracy} winner=${a.winner}`);
  }
  process.exit(0);
} catch (error) {
  console.error(`[LIVE REPLAY 90D] Falhou: ${error.stack || error.message}`);
  process.exit(1);
}
