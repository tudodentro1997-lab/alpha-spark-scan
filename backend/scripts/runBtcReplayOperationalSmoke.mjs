import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';

const root = process.cwd();
const gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const gitRef = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
const outputDir = path.resolve(root, 'audit_results', 'live_replay_btc_2025', 'q1_operational_smoke_v2');
const cacheDir = path.resolve(root, 'audit_results', 'live_replay_btc_2025', 'q1', 'cache');

const response = await runLiveReplayBinance30d({
  root,
  outputDir,
  cacheDir,
  endTime: Date.parse('2025-04-01T00:00:00.000Z'),
  days: 7,
  // 7 + 328 preserves the exact cached Q1 fetch window (335 days).
  warmupDays: 328,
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
  opportunityAudit: false,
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
  refresh: false
});

console.log(JSON.stringify({
  jsonPath: response.jsonPath,
  mdPath: response.mdPath,
  modes: response.result?.modes?.map(mode => ({
    key: mode.key,
    summary: mode.summary,
    replayClock: mode.replayClock
  })),
  verdict: response.result?.verdict
}, null, 2));
