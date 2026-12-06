import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import test from 'node:test';
import { readLastLines } from '../utils/fileTail.js';

test('readLastLines reads only the requested tail from a large file', () => {
  const filePath = path.join(os.tmpdir(), `andros-file-tail-${process.pid}-${Date.now()}.log`);
  const lines = Array.from({ length: 1000 }, (_, index) => `line-${index + 1}`);
  fs.writeFileSync(filePath, lines.join('\n'));

  try {
    assert.deepEqual(readLastLines(filePath, { maxLines: 3, maxBytes: 1024 }), [
      'line-998',
      'line-999',
      'line-1000'
    ]);
  } finally {
    fs.unlinkSync(filePath);
  }
});

test('readLastLines returns an empty list for a missing file', () => {
  assert.deepEqual(readLastLines(path.join(os.tmpdir(), `missing-${Date.now()}.log`)), []);
});
