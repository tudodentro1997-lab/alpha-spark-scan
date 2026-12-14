import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';

const QUARTERS = Object.freeze({
  q1: { endTime: '2025-04-01T00:00:00.000Z', days: 90 },
  q2: { endTime: '2025-07-01T00:00:00.000Z', days: 91 },
  q3: { endTime: '2025-10-01T00:00:00.000Z', days: 92 },
  q4: { endTime: '2026-01-01T00:00:00.000Z', days: 92 },
});

const part = String(process.argv[2] || '').toLowerCase();
if (!QUARTERS[part]) {
  throw new Error('Usage: node backend/scripts/runBtcReplay2025Quarter.mjs <q1|q2|q3|q4>');
}

const root = process.cwd();
const gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const gitRef = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
const outputDir = path.resolve(root, 'audit_results', 'live_replay_btc_2025', part);
const config = QUARTERS[part];

const response = await runLiveReplayBinance30d({
  root,
  outputDir,
  endTime: Date.parse(config.endTime),
  days: config.days,
  warmupDays: 245,
  symbols: [{ display: 'BTC/USDT', alternatives: ['BTCUSDT'] }],
  marketType: 'futures',
  decisionTimeframe: '1h',
  analysisTargetTimeframe: '1h',
  executionTimeframe: '5m',
  decisionSampleStep: 1,
  derivativesMode: 'disabled',
  gitCommit,
  gitRef,
  modes: ['conservative', 'hunter'],
  opportunityAudit: true,
  targetAuditHorizonCandles: 576,
  compactOutput: false,
  auditCompare: false,
  lifecycleCompare: false,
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

console.log(JSON.stringify({
  part,
  jsonPath: response.jsonPath,
  mdPath: response.mdPath,
  verdict: response.result?.verdict,
}, null, 2));
