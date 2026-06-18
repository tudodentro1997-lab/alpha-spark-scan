import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    days: 30,
    warmupDays: 30,
    decisionTimeframe: '5m',
    decisionSampleStep: 1,
    endTime: null,
    refresh: false,
    modes: null,
    auditCompare: false,
    auditSampleInterval: 12,
    lifecycleCompare: false,
    timingReentryCompare: false,
    compactOutput: false,
    captureHorizonCandles: 288,
    captureMinMovePct: 0.8,
    productionJournalPath: null,
    productionToleranceMs: 10 * 60 * 1000
  };
  for (const arg of argv) {
    if (arg === '--refresh') args.refresh = true;
    else if (arg === '--audit-compare') args.auditCompare = true;
    else if (arg === '--lifecycle-compare') args.lifecycleCompare = true;
    else if (arg === '--timing-reentry-compare') args.timingReentryCompare = true;
    else if (arg === '--compact-output') args.compactOutput = true;
    else if (arg.startsWith('--days=')) args.days = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--decision-timeframe=')) args.decisionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--decision-sample-step=')) args.decisionSampleStep = Number(arg.split('=')[1]);
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--modes=')) args.modes = arg.split('=')[1].split(',').map(item => item.trim()).filter(Boolean);
    else if (arg.startsWith('--audit-sample=')) args.auditSampleInterval = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-horizon-candles=')) args.captureHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-min-move-pct=')) args.captureMinMovePct = Number(arg.split('=')[1]);
    else if (arg.startsWith('--production-journal=')) args.productionJournalPath = arg.slice('--production-journal='.length);
    else if (arg.startsWith('--production-tolerance-min=')) args.productionToleranceMs = Number(arg.split('=')[1]) * 60 * 1000;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));

console.log('[LIVE REPLAY] Iniciando teste Binance Futures 30d.');
console.log(`[LIVE REPLAY] Dias=${args.days}, warmup=${args.warmupDays}, decisao=${args.decisionTimeframe}, sampleStep=${args.decisionSampleStep}, modos=${args.modes?.join(',') || 'todos'}, fim=${args.endTime || 'agora'}, compact=${args.compactOutput}`);
if (args.lifecycleCompare) {
  console.log(`[LIVE REPLAY] COMPARACAO MOVEMENT LIFECYCLE: legacy sem ciclo vs atual com ciclo. Horizonte=${args.captureHorizonCandles} candles 5m, movimento minimo=${args.captureMinMovePct}%.`);
}
if (args.auditCompare) {
  console.log(`[LIVE REPLAY] MODO AUDITORIA ATIVO: Comparação Nexus vs Manual a cada ${args.auditSampleInterval} candles de decisão.`);
}

try {
  const { result, jsonPath, mdPath, auditMdPath } = await runLiveReplayBinance30d({
    root: ROOT,
    days: args.days,
    warmupDays: args.warmupDays,
    decisionTimeframe: args.decisionTimeframe,
    decisionSampleStep: args.decisionSampleStep,
    endTime: args.endTime,
    refresh: args.refresh,
    modes: args.modes,
    lifecycleCompare: args.lifecycleCompare,
    timingReentryCompare: args.timingReentryCompare,
    compactOutput: args.compactOutput,
    captureHorizonCandles: args.captureHorizonCandles,
    captureMinMovePct: args.captureMinMovePct,
    auditCompare: args.auditCompare,
    auditSampleInterval: args.auditSampleInterval,
    productionJournalPath: args.productionJournalPath,
    productionToleranceMs: args.productionToleranceMs
  });

  console.log('[LIVE REPLAY] Concluido.');
  console.log(`[LIVE REPLAY] JSON: ${jsonPath}`);
  console.log(`[LIVE REPLAY] Relatorio: ${mdPath}`);
  if (auditMdPath) {
    console.log(`[LIVE REPLAY] Auditoria Nexus vs Manual: ${auditMdPath}`);
  }
  console.log(`[LIVE REPLAY] Lookahead: ${result.lookaheadFailures === 0 ? 'PASS' : 'FAIL'} (${result.lookaheadFailures})`);
  for (const mode of result.modes) {
    const summary = mode.summary;
    const pf = Number.isFinite(summary.profitFactor) ? summary.profitFactor.toFixed(2) : 'INF';
    console.log(`[LIVE REPLAY] ${mode.label}: trades=${summary.trades} win=${summary.winRate.toFixed(2)}% PF=${pf} capital=${summary.finalCapital.toFixed(2)} DD=${summary.maxDrawdownPct.toFixed(2)}%`);
    if (mode.movementCapture?.summary) {
      const cap = mode.movementCapture.summary;
      console.log(`[CAPTURE] ${mode.label}: oportunidades=${cap.opportunities}, executadas=${cap.executed}, perdidas=${cap.missed}, grandes perdidas=${cap.largeMissed}, captura media=${cap.avgCapturedMovePct.toFixed(1)}%, atraso medio=${cap.avgMoveLostBeforeEntryPct.toFixed(1)}%`);
    }
  }
  if (result.auditData?.aggregate) {
    const ag = result.auditData.aggregate;
    console.log(`[AUDIT] Comparações: ${ag.total}, Concordância: ${ag.agreementPct}%, Nexus acurácia: ${ag.nexusAccuracy}%, Manual acurácia: ${ag.manualAccuracy}%, Vencedor: ${ag.winner}`);
  }
  process.exit(0);
} catch (error) {
  console.error(`[LIVE REPLAY] Falhou: ${error.stack || error.message}`);
  process.exit(1);
}
