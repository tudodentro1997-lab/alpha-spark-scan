import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStatisticalClaims } from '../src/backtest/advancedAudit/statisticalClaims.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    inputRoot: path.join(ROOT, 'audit_results', 'advanced_motor_audit', 'full', 'historical'),
    outputDir: path.join(ROOT, 'audit_results', 'advanced_motor_audit', 'final_report', 'statistical_claims')
  };
  for (const arg of argv) {
    if (arg.startsWith('--input-root=')) args.inputRoot = path.resolve(arg.slice('--input-root='.length));
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }
  return args;
}

function walk(dir, output = []) {
  if (!fs.existsSync(dir)) return output;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, output);
    else output.push(full);
  }
  return output;
}

function readJsonl(filePath) {
  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function csvEscape(value) {
  if (value == null) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(filePath, rows) {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const body = [columns.join(','), ...rows.map(row => columns.map(column => csvEscape(row[column])).join(','))].join('\n');
  fs.writeFileSync(filePath, `${body}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeJsonl(filePath, rows) {
  fs.writeFileSync(filePath, rows.map(row => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  return sha256(fs.readFileSync(filePath));
}

const args = parseArgs(process.argv.slice(2));
const decisionFiles = walk(args.inputRoot).filter(file => path.basename(file) === 'advanced_decisions.jsonl');
if (!decisionFiles.length) throw new Error(`STATISTICAL_CLAIMS_DECISION_FILES_MISSING:${args.inputRoot}`);
const rows = decisionFiles.flatMap(file => readJsonl(file));
if (!rows.length) throw new Error('STATISTICAL_CLAIMS_ROWS_EMPTY');
const timestamps = rows.map(row => Number(row.timestampMs)).filter(Number.isFinite);
const startTime = Math.min(...timestamps);
const endTime = Math.max(...timestamps);
const claims = buildStatisticalClaims(rows, { startTime, endTime });
fs.mkdirSync(args.outputDir, { recursive: true });
const files = {};
files.annotated = writeJsonl(path.join(args.outputDir, 'deduplicated_annotated_events.jsonl'), claims.rows);
files.byEngine = writeCsv(path.join(args.outputDir, 'claims_by_engine.csv'), claims.byEngine);
files.byWalkForward = writeCsv(path.join(args.outputDir, 'claims_by_walk_forward.csv'), claims.byWalkForward);
files.byMonth = writeCsv(path.join(args.outputDir, 'claims_by_month.csv'), claims.byMonth);
files.assetConcentration = writeCsv(path.join(args.outputDir, 'asset_concentration.csv'), claims.assetConcentration);
files.monthConcentration = writeCsv(path.join(args.outputDir, 'month_concentration.csv'), claims.monthConcentration);
const report = { ...claims };
delete report.rows;
files.report = writeJson(path.join(args.outputDir, 'STATISTICAL_CLAIMS_REPORT.json'), report);
const deterministic = {
  schema: 'andros-statistical-claims-manifest-v1',
  status: claims.status,
  inputFiles: decisionFiles.map(file => path.relative(args.inputRoot, file)).sort(),
  window: { startTime, endTime },
  observations: claims.observations,
  primaryEconomicEvents: claims.primaryEconomicEvents,
  duplicatesCollapsed: claims.duplicatesCollapsed,
  promotionAllowed: claims.promotionAllowed,
  files
};
const manifest = {
  ...deterministic,
  generatedAt: new Date().toISOString(),
  deterministicHash: sha256(stableStringify(deterministic))
};
writeJson(path.join(args.outputDir, 'STATISTICAL_CLAIMS_MANIFEST.json'), manifest);
if (claims.status !== 'COMPLETE') throw new Error(`STATISTICAL_CLAIMS_FAILED:${claims.status}`);
console.log(`STATISTICAL_CLAIMS_MANIFEST=${path.join(args.outputDir, 'STATISTICAL_CLAIMS_MANIFEST.json')}`);
console.log(`STATISTICAL_CLAIMS_HASH=${manifest.deterministicHash}`);
