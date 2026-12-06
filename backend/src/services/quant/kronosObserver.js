import { spawn } from 'node:child_process';
import { appendFile, mkdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { exchange } from '../exchange.js';
import { collectSharedKronosHistory } from './sharedKronosHistory.js';
import { createKronosJobs } from './kronosJobs.js';
import { createKronosWorker } from './kronosWorker.js';
import { kronosPublicHistory, needsKronosPublicHistory } from './kronosPublicHistory.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const compareScript = resolve(root, 'backend/scripts/kronosObserveAndros.mjs');
const predictionDir = resolve(root, 'backend/data/kronos-observer');
const labRoot = process.env.KRONOS_SCENARIO_LAB_ROOT;
const worker = createKronosWorker({ python: process.env.KRONOS_PYTHON, labRoot });
const runtimeSettings = { device: process.env.KRONOS_DEVICE || 'auto', threads: process.env.KRONOS_THREADS || '4', batchSize: process.env.KRONOS_BATCH_SIZE || 'runtime-default' };

async function runtimeIdentity() {
  const rootPath = labRoot;
  if (!rootPath) throw new Error('KRONOS_RUNTIME_UNAVAILABLE');
  const files = { adapterSourceSha256: 'generate_snapshot.py', assetSourceSha256: 'assets.py', modelInitSha256: 'kronos/model/__init__.py',
    modelModuleSha256: 'kronos/model/module.py', modelSourceSha256: 'kronos/model/kronos.py', modelConfigSha256: 'weights/small/config.json',
    tokenizerConfigSha256: 'weights/tokenizer/config.json',
    modelWeightsSha256: 'weights/small/model.safetensors', tokenizerWeightsSha256: 'weights/tokenizer/model.safetensors' };
  const fingerprint = {};
  const workerHash = createHash('sha256');
  for await (const chunk of createReadStream(resolve(root, 'services/kronos-observer/snapshot_worker.py'))) workerHash.update(chunk);
  fingerprint.workerSourceSha256 = workerHash.digest('hex');
  for (const [key, file] of Object.entries(files)) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(resolve(rootPath, file))) hash.update(chunk);
    fingerprint[key] = hash.digest('hex');
  }
  return { fingerprint, settings: runtimeSettings, cacheable: ['cpu', 'cuda'].includes(runtimeSettings.device) };
}

async function collect(job) {
  const exchangeService = needsKronosPublicHistory(job.symbol) ? kronosPublicHistory : exchange;
  const history = await collectSharedKronosHistory({ exchangeService, ...job });
  const tfs = ['5m', '15m', '1h', '4h', '1d', '1w'].filter(tf => tf !== job.timeframe);
  const entries = await Promise.all(tfs.map(async tf => {
    const limit = ['5m', '15m'].includes(tf) ? 56 : tf === '1w' ? 52 : 206;
    const rows = await exchangeService.fetchOHLCV(job.symbol, tf, limit, job.exchange, job.market);
    const source = rows?.collection;
    if (!source || source.symbol !== job.symbol || source.exchange !== job.exchange || source.marketType !== job.market || source.timeframe !== tf) throw new Error('HTF_SOURCE_UNVERIFIED');
    return [tf, rows];
  }));
  return { ...history, contexts: Object.fromEntries(entries) };
}

async function analyze({ history }) {
  return new Promise((resolveResult, reject) => {
    const proc = spawn(process.execPath, ['--experimental-vm-modules', compareScript], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let output = '', settled = false, terminationError = null, escalation;
    const done = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); clearTimeout(escalation); error ? reject(error) : resolveResult(value); };
    const terminate = error => {
      if (terminationError) return;
      terminationError = error;
      proc.kill();
      escalation = setTimeout(() => { if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL'); }, 2000);
      escalation.unref();
    };
    const timer = setTimeout(() => terminate(new Error('ANDROS_OBSERVER_TIMEOUT')), 30_000);
    proc.stdout.on('data', chunk => { if (!terminationError) { output += chunk; if (output.length > 500_000) terminate(new Error('ANDROS_OUTPUT_TOO_LARGE')); } });
    proc.stderr.on('data', () => {});
    proc.once('error', () => done(new Error('ANDROS_OBSERVER_UNAVAILABLE')));
    proc.once('close', code => {
      if (terminationError) return done(terminationError);
      if (code !== 0) return done(new Error('ANDROS_OBSERVER_FAILED'));
      try { done(null, JSON.parse(output)); } catch { done(new Error('ANDROS_OBSERVER_BAD_OUTPUT')); }
    });
    proc.stdin.on('error', () => terminate(new Error('ANDROS_OBSERVER_INPUT_FAILED')));
    proc.stdin.end(JSON.stringify({ envelope: history.envelope, contexts: history.contexts }));
  });
}

async function persist(prediction) {
  await mkdir(predictionDir, { recursive: true });
  await appendFile(resolve(predictionDir, 'predictions.jsonl'), `${JSON.stringify(prediction)}\n`, { encoding: 'utf8', mode: 0o600 });
}

export const kronosObserver = createKronosJobs({ collect, analyze, infer: worker.infer, persist, runtimeIdentity, onRuntimeMismatch: worker.stop });
export const kronosEnabled = () => process.env.KRONOS_OBSERVER_ENABLED === 'true' && Boolean(process.env.KRONOS_PYTHON && process.env.KRONOS_SCENARIO_LAB_ROOT);
export const shutdownKronosObserver = () => worker.stop();
