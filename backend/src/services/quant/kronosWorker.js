import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const script = fileURLToPath(new URL('../../../../services/kronos-observer/snapshot_worker.py', import.meta.url));

// One resident worker, one inference at a time. A timeout kills the process;
// the next request starts a fresh worker and cannot consume a late response.
export function createKronosWorker({ python, labRoot, timeoutMs = 120_000, spawnProcess = spawn }) {
  let child = null, pending = null, generation = 0, stopped = Promise.resolve();
  const permittedEnvironment = ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR',
    'USERPROFILE', 'HOME', 'LOCALAPPDATA', 'LANG', 'LC_ALL', 'CUDA_VISIBLE_DEVICES', 'CUDA_PATH', 'OMP_NUM_THREADS',
    'MKL_NUM_THREADS', 'KRONOS_DEVICE', 'KRONOS_THREADS', 'KRONOS_BATCH_SIZE', 'PYTHONUTF8', 'PYTHONIOENCODING'];
  const workerEnv = Object.fromEntries(permittedEnvironment.filter(key => typeof process.env[key] === 'string').map(key => [key, process.env[key]]));
  workerEnv.KRONOS_SCENARIO_LAB_ROOT = labRoot;
  function stop() {
    const old = child;
    child = null;
    generation += 1;
    if (old && old.exitCode === null && old.signalCode === null) {
      stopped = new Promise(resolve => {
        let escalation;
        old.once('close', () => { clearTimeout(escalation); resolve(); });
        if (!old.killed) old.kill();
        escalation = setTimeout(() => { if (old.exitCode === null && old.signalCode === null) old.kill('SIGKILL'); }, 2000);
        escalation.unref();
      });
    }
  }
  function start() {
    if (!python || !labRoot) throw new Error('KRONOS_RUNTIME_UNAVAILABLE');
    const current = ++generation;
    const proc = spawnProcess(python, [script], { env: workerEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    child = proc;
    proc.stderr.on('data', () => {});
    const lines = createInterface({ input: proc.stdout, crlfDelay: Infinity });
    const fail = () => {
      if (current !== generation) return;
      const currentPending = pending;
      pending = null;
      stop();
      currentPending?.reject(new Error('KRONOS_WORKER_EXITED'));
    };
    proc.once('error', fail);
    proc.once('exit', fail);
    lines.on('line', line => {
      if (current !== generation || !pending) return;
      const currentPending = pending;
      pending = null;
      try {
        if (line.length > 2_000_000) throw new Error('INVALID_WORKER_RESPONSE');
        const message = JSON.parse(line);
        if (!message.ok) throw new Error(message.error === 'SNAPSHOT_EXPIRED' ? 'SNAPSHOT_EXPIRED' : 'KRONOS_WORKER_ERROR');
        if (message.result?.requestId !== currentPending.id) throw new Error('WORKER_IDENTITY_MISMATCH');
        currentPending.resolve(message.result);
      } catch (error) { stop(); currentPending.reject(error); }
    });
    return proc;
  }
  async function infer({ envelope, requestId }) {
    if (pending) throw new Error('WORKER_BUSY');
    await stopped;
    if (pending) throw new Error('WORKER_BUSY');
    const proc = child || start();
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        pending = { id: requestId, resolve, reject };
        timer = setTimeout(() => {
          if (pending?.id !== requestId) return;
          pending = null; stop(); reject(new Error('KRONOS_TIMEOUT'));
        }, timeoutMs);
        proc.stdin.write(`${JSON.stringify({ requestId, mode: 'LIVE_OBSERVER', envelope })}\n`, error => {
          if (error && pending?.id === requestId) { pending = null; stop(); reject(new Error('KRONOS_WORKER_WRITE_FAILED')); }
        });
      });
    } finally { clearTimeout(timer); }
  }
  return { infer, stop };
}
