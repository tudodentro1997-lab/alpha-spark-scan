import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = {
    repoRoot: path.resolve(scriptDir, '../../../..'),
    logTailLines: 5000,
    maxLogBytes: 4 * 1024 * 1024
  };

  for (const arg of argv) {
    if (arg.startsWith('--repo-root=')) args.repoRoot = path.resolve(arg.split('=').slice(1).join('='));
    else if (arg.startsWith('--log-tail-lines=')) args.logTailLines = Number(arg.split('=')[1]);
    else if (arg.startsWith('--max-log-bytes=')) args.maxLogBytes = Number(arg.split('=')[1]);
  }

  return args;
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return { value: fallback, error: null };

  try {
    return { value: JSON.parse(fs.readFileSync(filePath, 'utf8')), error: null };
  } catch (error) {
    return { value: fallback, error: error.message };
  }
}

function topValues(items, property, limit = 10) {
  const counts = new Map();

  for (const item of items) {
    const value = item?.[property];
    if (value === null || value === undefined || String(value).length === 0) continue;
    const key = String(value);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));
}

function readTailLines(filePath, maxLines, maxBytes) {
  if (!fs.existsSync(filePath)) return { lines: [], stat: null, scannedBytes: 0 };

  const stat = fs.statSync(filePath);
  const scannedBytes = Math.min(stat.size, maxBytes);
  const start = stat.size - scannedBytes;
  const handle = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(scannedBytes);

  try {
    fs.readSync(handle, buffer, 0, scannedBytes, start);
  } finally {
    fs.closeSync(handle);
  }

  let lines = buffer.toString('utf8').split(/\r?\n/);
  if (start > 0 && lines.length > 1) lines = lines.slice(1);
  if (lines.at(-1) === '') lines.pop();

  return {
    lines: lines.slice(-maxLines),
    stat,
    scannedBytes
  };
}

function summarizeLog(filePath, patterns, options) {
  const { lines, stat, scannedBytes } = readTailLines(
    filePath,
    options.logTailLines,
    options.maxLogBytes
  );

  if (!stat) {
    return {
      exists: false,
      lengthBytes: 0,
      lastWriteTime: null,
      scannedTailLines: 0,
      scannedTailBytes: 0,
      patterns: []
    };
  }

  return {
    exists: true,
    lengthBytes: stat.size,
    lastWriteTime: stat.mtime.toISOString(),
    scannedTailLines: lines.length,
    scannedTailBytes: scannedBytes,
    patterns: patterns.map(pattern => ({
      pattern,
      count: lines.reduce((total, line) => total + Number(line.includes(pattern)), 0)
    }))
  };
}

function latestReports(reportsPath) {
  if (!fs.existsSync(reportsPath)) return [];

  return fs.readdirSync(reportsPath, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const filePath = path.join(reportsPath, entry.name);
      const stat = fs.statSync(filePath);
      return {
        name: entry.name,
        lengthBytes: stat.size,
        lastWriteTime: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => b.lastWriteTime.localeCompare(a.lastWriteTime))
    .slice(0, 10);
}

const args = parseArgs(process.argv.slice(2));
const journalPath = path.join(args.repoRoot, 'backend', 'data', 'signal_journal.json');
const combinedLogPath = path.join(args.repoRoot, 'backend', 'logs', 'combined.log');
const errorLogPath = path.join(args.repoRoot, 'backend', 'logs', 'error.log');
const reportsPath = path.join(args.repoRoot, 'backend', 'data', 'reports');
const journalResult = readJson(journalPath, []);
const journal = Array.isArray(journalResult.value) ? journalResult.value : [];
const timestamps = journal
  .map(item => Number(item?.timestamp))
  .filter(Number.isFinite)
  .sort((a, b) => a - b);
const oldestTimestamp = timestamps[0] ?? null;
const newestTimestamp = timestamps.at(-1) ?? null;
const retentionHours = oldestTimestamp !== null && newestTimestamp !== null
  ? Number(((newestTimestamp - oldestTimestamp) / 3_600_000).toFixed(2))
  : null;
const patterns = [
  'Executando trade automatica',
  'CIRCUIT_BREAKER_OPEN',
  'Too many visits',
  'Ciclo trigger ignorado',
  'Ciclo watcher ignorado',
  'Nenhum Stop Loss confirmado',
  'Stop Loss sincronizado com sucesso',
  'QUALITY_GATE_BLOCKED',
  'LATE_EXECUTION',
  'MAX_CONCURRENT_TRADES_REACHED',
  'BOT_INACTIVE'
];

const result = {
  generatedAt: new Date().toISOString(),
  mode: 'read-only-local-evidence',
  repoRoot: args.repoRoot,
  journal: {
    path: journalPath,
    exists: fs.existsSync(journalPath),
    parseError: journalResult.error,
    records: journal.length,
    oldestTimestamp: oldestTimestamp === null ? null : new Date(oldestTimestamp).toISOString(),
    newestTimestamp: newestTimestamp === null ? null : new Date(newestTimestamp).toISOString(),
    retentionHours,
    decisionStatus: topValues(journal, 'decisionStatus'),
    executionOutcome: topValues(journal, 'executionOutcome'),
    rejectionReason: topValues(journal, 'rejectionReason'),
    source: topValues(journal, 'source')
  },
  logs: {
    combined: summarizeLog(combinedLogPath, patterns, args),
    error: summarizeLog(errorLogPath, patterns, args)
  },
  latestReports: latestReports(reportsPath)
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
