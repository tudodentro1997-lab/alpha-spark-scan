import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  collectReplaySourceProvenance,
  combineReplaySourceHashes,
  DEFAULT_REPLAY_CRITICAL_FILES
} from '../backtest/replaySourceProvenance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('replay provenance hashes every critical source and records dirty state', () => {
  const provenance = collectReplaySourceProvenance(ROOT);

  assert.strictEqual(provenance.version, 'replay-source-provenance-v1');
  assert.strictEqual(provenance.files.length, DEFAULT_REPLAY_CRITICAL_FILES.length);
  assert.match(provenance.sourceHash, /^[a-f0-9]{64}$/);
  assert.strictEqual(typeof provenance.gitWorktreeDirty, 'boolean');
  assert.ok(provenance.files.every(file => file.bytes > 0 && /^[a-f0-9]{64}$/.test(file.sha256)));
});

test('combined replay source hash is independent of file ordering', () => {
  const files = [
    { path: 'b.js', sha256: '2' },
    { path: 'a.js', sha256: '1' }
  ];
  assert.strictEqual(combineReplaySourceHashes(files), combineReplaySourceHashes([...files].reverse()));
});
