import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const DEFAULT_REPLAY_CRITICAL_FILES = Object.freeze([
  'backend/src/services/analysis/index.js',
  'backend/src/services/analysis/indicators.js',
  'backend/src/services/analysis/smartMoney.js',
  'backend/src/services/analysis/marketRegimeEngine.js',
  'backend/src/services/analysis/executionDecision.js',
  'backend/src/services/scanner/executionWatcher.js',
  'backend/src/services/scanner/hybridTrigger.js',
  'backend/src/backtest/liveReplayEngine.js',
  'backend/src/backtest/tradeSimulator.js',
  'backend/src/backtest/noLookaheadValidator.js',
  'backend/src/backtest/replayRunConfig.js'
]);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function gitOutput(root, args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 20 * 1024 * 1024
    }).trim();
  } catch {
    return null;
  }
}

export function combineReplaySourceHashes(files = []) {
  return sha256(
    [...files]
      .sort((left, right) => left.path.localeCompare(right.path))
      .map(file => `${file.path}:${file.sha256}`)
      .join('\n')
  );
}

export function collectReplaySourceProvenance(root, options = {}) {
  const criticalFiles = options.criticalFiles || DEFAULT_REPLAY_CRITICAL_FILES;
  const files = criticalFiles.map(relativePath => {
    const absolutePath = path.resolve(root, relativePath);
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`Replay provenance incompleta: arquivo critico ausente (${relativePath})`);
    }
    return {
      path: relativePath.replaceAll('\\', '/'),
      sha256: sha256(fs.readFileSync(absolutePath)),
      bytes: fs.statSync(absolutePath).size
    };
  });
  const worktreeStatusRaw = gitOutput(root, ['status', '--porcelain=v1', '--untracked-files=all']);
  const worktreeStatus = worktreeStatusRaw ? worktreeStatusRaw.split(/\r?\n/).filter(Boolean) : [];
  const unstagedDiff = gitOutput(root, ['diff', '--no-ext-diff', '--binary', '--', ...criticalFiles]) || '';
  const stagedDiff = gitOutput(root, ['diff', '--cached', '--no-ext-diff', '--binary', '--', ...criticalFiles]) || '';

  return {
    version: 'replay-source-provenance-v1',
    sourceHash: combineReplaySourceHashes(files),
    files,
    gitAvailable: worktreeStatusRaw != null,
    gitWorktreeDirty: worktreeStatus.length > 0,
    worktreeStatus,
    worktreeStatusHash: sha256(worktreeStatus.join('\n')),
    criticalDiffHash: sha256(`${unstagedDiff}\n${stagedDiff}`)
  };
}
