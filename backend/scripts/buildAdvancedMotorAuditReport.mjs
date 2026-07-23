import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    inputRoot: path.join(ROOT, 'audit_results', 'advanced_motor_audit'),
    outputDir: path.join(ROOT, 'audit_results', 'advanced_motor_audit', 'final_report'),
    allowSmoke: false
  };
  for (const arg of argv) {
    if (arg === '--allow-smoke') args.allowSmoke = true;
    else if (arg.startsWith('--input-root=')) args.inputRoot = path.resolve(arg.slice('--input-root='.length));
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

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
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

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function csvEscape(value) {
  if (value == null) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(filePath, rows) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const body = [columns.join(','), ...rows.map(row => columns.map(column => csvEscape(row[column])).join(','))].join('\n');
  fs.writeFileSync(filePath, `${body}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeText(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, value, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function findSibling(filePath, name) {
  const candidate = path.join(path.dirname(filePath), name);
  return fs.existsSync(candidate) ? candidate : null;
}

function collectRuns(inputRoot) {
  const files = walk(inputRoot);
  const historicalManifests = files.filter(file => path.basename(file) === 'advanced_audit_manifest.json');
  const syntheticManifests = files.filter(file => path.basename(file) === 'synthetic_audit_manifest.json');
  const historical = historicalManifests.map(manifestPath => {
    const manifest = readJson(manifestPath);
    const reportPath = findSibling(manifestPath, 'advanced_audit_report.json');
    const decisionsPath = findSibling(manifestPath, 'advanced_decisions.jsonl');
    const missedPath = findSibling(manifestPath, 'missed_opportunities.jsonl');
    const errorsPath = findSibling(manifestPath, 'classified_errors.jsonl');
    return {
      type: 'HISTORICAL_REAL',
      manifestPath,
      manifest,
      report: reportPath ? readJson(reportPath) : null,
      decisions: decisionsPath ? readJsonl(decisionsPath) : [],
      missed: missedPath ? readJsonl(missedPath) : [],
      errors: errorsPath ? readJsonl(errorsPath) : [],
      portfolios: Object.fromEntries(['low', 'realistic', 'aggressive'].map(scenario => {
        const file = findSibling(manifestPath, `portfolio_${scenario}.json`);
        return [scenario.toUpperCase(), file ? readJson(file) : null];
      }))
    };
  });
  const synthetic = syntheticManifests.map(manifestPath => {
    const manifest = readJson(manifestPath);
    const reportPath = findSibling(manifestPath, 'synthetic_audit_report.json');
    const evaluationsPath = findSibling(manifestPath, 'synthetic_evaluations.jsonl');
    return {
      type: 'SYNTHETIC_CONTROLLED',
      manifestPath,
      manifest,
      report: reportPath ? readJson(reportPath) : null,
      evaluations: evaluationsPath ? readJsonl(evaluationsPath) : []
    };
  });
  return { historical, synthetic };
}

function assertRunIntegrity(runs, allowSmoke) {
  const errors = [];
  for (const run of [...runs.historical, ...runs.synthetic]) {
    const relative = run.manifestPath;
    if (run.manifest.status !== 'COMPLETE') errors.push(`${relative}:STATUS_${run.manifest.status}`);
    if (!run.manifest.deterministicHash) errors.push(`${relative}:HASH_MISSING`);
    if (!run.report) errors.push(`${relative}:REPORT_MISSING`);
    if (run.type === 'HISTORICAL_REAL') {
      if (!run.decisions.length) errors.push(`${relative}:DECISIONS_EMPTY`);
      if (num(run.manifest.counts?.lookaheadFailures) !== 0) errors.push(`${relative}:LOOKAHEAD_FAILURE`);
      if (run.manifest.derivativesMode !== 'disabled') errors.push(`${relative}:DERIVATIVES_NOT_DISABLED`);
    }
    if (run.type === 'SYNTHETIC_CONTROLLED') {
      if (!run.evaluations.length) errors.push(`${relative}:EVALUATIONS_EMPTY`);
      if (run.manifest.mixedWithHistorical !== false) errors.push(`${relative}:SYNTHETIC_MIXED_WITH_HISTORICAL`);
    }
    if (!allowSmoke && /[\\/]smoke[\\/]/i.test(relative)) errors.push(`${relative}:SMOKE_NOT_ALLOWED_FOR_FINAL`);
  }
  if (!runs.historical.length) errors.push('NO_HISTORICAL_RUNS');
  if (!runs.synthetic.length) errors.push('NO_SYNTHETIC_RUNS');
  return { pass: errors.length === 0, errors };
}

function summarizeR(rows, valueFn = row => row.netR ?? row.pnlR ?? row.resultR) {
  const values = rows.map(valueFn).map(Number).filter(Number.isFinite);
  const wins = values.filter(value => value > 0);
  const losses = values.filter(value => value < 0);
  const profit = wins.reduce((sum, value) => sum + value, 0);
  const loss = Math.abs(losses.reduce((sum, value) => sum + value, 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    trades: values.length,
    wins: wins.length,
    losses: losses.length,
    winRate: values.length ? Number((wins.length / values.length * 100).toFixed(2)) : 0,
    profitFactor: loss > 0 ? Number((profit / loss).toFixed(4)) : profit > 0 ? null : 0,
    expectancyR: values.length ? Number((total / values.length).toFixed(6)) : 0,
    totalR: Number(total.toFixed(6)),
    averageWinR: wins.length ? Number((profit / wins.length).toFixed(6)) : 0,
    averageLossR: losses.length ? Number((-loss / losses.length).toFixed(6)) : 0
  };
}

function historicalRows(runs) {
  return runs.historical.flatMap(run => run.decisions.map(row => ({
    ...row,
    sourceType: run.type,
    engine: run.manifest.engine,
    mode: run.manifest.mode,
    timeframe: run.manifest.decisionTimeframe,
    runHash: run.manifest.deterministicHash
  })));
}

function syntheticRows(runs) {
  return runs.synthetic.flatMap(run => run.evaluations.map(row => ({
    ...row,
    sourceType: run.type,
    engine: run.manifest.engine,
    timeframe: run.manifest.timeframe,
    runHash: run.manifest.deterministicHash
  })));
}

function group(rows, keyFn) {
  const result = new Map();
  for (const row of rows) {
    const key = String(keyFn(row) || 'UNKNOWN');
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(row);
  }
  return result;
}

function historicalPerformanceTable(rows) {
  const executable = rows.filter(row => row.externalExecutable === true && row.invalidReason === '');
  return [...group(executable, row => `${row.engine}|${row.mode}|${row.timeframe}`).entries()].map(([key, selected]) => {
    const [engine, mode, timeframe] = key.split('|');
    return { engine, mode, timeframe, ...summarizeR(selected, row => row.pnlR) };
  }).sort((a, b) => b.expectancyR - a.expectancyR);
}

function dimensionTable(rows, dimension, keyFn) {
  const executable = rows.filter(row => row.externalExecutable === true && row.invalidReason === '');
  return [...group(executable, row => `${row.engine}|${keyFn(row)}`).entries()].map(([key, selected]) => {
    const [engine, value] = key.split('|');
    return { engine, [dimension]: value, ...summarizeR(selected, row => row.pnlR) };
  }).sort((a, b) => b.expectancyR - a.expectancyR);
}

function explodePatterns(rows) {
  return rows.flatMap(row => (row.patterns || []).map(pattern => ({
    engine: row.engine,
    symbol: row.symbol,
    timeframe: row.timeframe,
    pattern: pattern.name || pattern.type || 'UNKNOWN',
    detected: true,
    confirmed: pattern.confirmed === true,
    tradable: pattern.tradable === true,
    visualOnly: pattern.visualOnly === true || pattern.tradable !== true,
    executable: row.externalExecutable === true,
    pnlR: row.externalExecutable && row.invalidReason === '' ? num(row.pnlR) : null
  })));
}

function explodeCandlesticks(rows) {
  return rows.flatMap(row => (row.candlesticks || []).map(candle => ({
    engine: row.engine,
    symbol: row.symbol,
    timeframe: row.timeframe,
    candlestick: candle.name || candle.type || 'UNKNOWN',
    confirmed: candle.confirmed === true,
    requiresConfirmation: candle.requiresConfirmation === true,
    executable: row.externalExecutable === true,
    pnlR: row.externalExecutable && row.invalidReason === '' ? num(row.pnlR) : null
  })));
}

function patternTable(rows) {
  return [...group(explodePatterns(rows), row => `${row.engine}|${row.pattern}`).entries()].map(([key, selected]) => {
    const [engine, pattern] = key.split('|');
    const trades = selected.filter(row => Number.isFinite(row.pnlR));
    return {
      engine,
      pattern,
      detections: selected.length,
      confirmed: selected.filter(row => row.confirmed).length,
      tradable: selected.filter(row => row.tradable).length,
      visualOnly: selected.filter(row => row.visualOnly).length,
      executions: trades.length,
      ...summarizeR(trades, row => row.pnlR)
    };
  });
}

function candlestickTable(rows) {
  return [...group(explodeCandlesticks(rows), row => `${row.engine}|${row.candlestick}`).entries()].map(([key, selected]) => {
    const [engine, candlestick] = key.split('|');
    const trades = selected.filter(row => Number.isFinite(row.pnlR));
    return {
      engine,
      candlestick,
      detections: selected.length,
      confirmed: selected.filter(row => row.confirmed).length,
      executions: trades.length,
      ...summarizeR(trades, row => row.pnlR)
    };
  });
}

function syntheticTable(rows) {
  return [...group(rows, row => `${row.engine}|${row.timeframe}|${row.regime}`).entries()].map(([key, selected]) => {
    const [engine, timeframe, regime] = key.split('|');
    const single = selected.filter(row => row.executable && !['INVALID', 'NOT_FILLED'].includes(row.singleEntry?.status));
    const layered = selected.filter(row => row.executable && !['INVALID', 'NOT_FILLED'].includes(row.layeredEntry?.status));
    return {
      engine,
      timeframe,
      regime,
      evaluations: selected.length,
      executable: selected.filter(row => row.executable).length,
      directionAccuracyPct: selected.length ? Number((selected.filter(row => row.directionCorrect).length / selected.length * 100).toFixed(2)) : 0,
      falsePositives: selected.filter(row => row.falsePositive).length,
      falseNegatives: selected.filter(row => row.falseNegative).length,
      trapFailures: selected.filter(row => row.trapFailure).length,
      singleTrades: single.length,
      singleExpectancyR: summarizeR(single, row => row.singleEntry?.resultR).expectancyR,
      layeredTrades: layered.length,
      layeredExpectancyR: summarizeR(layered, row => row.layeredEntry?.resultR).expectancyR
    };
  });
}

function frequencyTable(rows) {
  return [...group(rows.filter(row => row.externalExecutable), row => `${row.engine}|${row.symbol}|${row.timeframe}|${row.setup}`).entries()].map(([key, selected]) => {
    const [engine, symbol, timeframe, setup] = key.split('|');
    const timestamps = selected.map(row => num(row.timestampMs)).filter(Boolean);
    const weeks = timestamps.length > 1 ? Math.max(1, (Math.max(...timestamps) - Math.min(...timestamps)) / (7 * 86400000)) : 1;
    return {
      engine,
      symbol,
      timeframe,
      setup,
      trades: selected.length,
      tradesPerWeek: Number((selected.length / weeks).toFixed(3))
    };
  });
}

function missedTable(runs) {
  return runs.historical.flatMap(run => run.missed.map(row => ({
    engine: run.manifest.engine,
    mode: run.manifest.mode,
    timeframe: run.manifest.decisionTimeframe,
    symbol: row.symbol,
    timestamp: row.timestamp,
    setup: row.setup,
    score: row.score,
    missedReason: row.missedReason,
    potentialR: row.potentialR,
    blockers: (row.blockers || []).join('; ')
  }))).sort((a, b) => num(b.potentialR) - num(a.potentialR));
}

function errorTable(runs) {
  const rows = runs.historical.flatMap(run => run.errors.map(row => ({
    engine: run.manifest.engine,
    errorCategory: row.errorCategory,
    symbol: row.symbol,
    timeframe: run.manifest.decisionTimeframe,
    setup: row.setup,
    timing: row.timing,
    regime: row.regime,
    resultR: row.netR ?? row.pnlR
  })));
  return [...group(rows, row => `${row.engine}|${row.errorCategory}`).entries()].map(([key, selected]) => {
    const [engine, errorCategory] = key.split('|');
    return {
      engine,
      errorCategory,
      count: selected.length,
      totalR: Number(selected.reduce((sum, row) => sum + num(row.resultR), 0).toFixed(6))
    };
  }).sort((a, b) => b.count - a.count);
}

function scoreEngine({ historical, synthetic, missed, errors, engine }) {
  const h = historical.filter(row => row.engine === engine);
  const executable = h.filter(row => row.externalExecutable && row.invalidReason === '');
  const hp = summarizeR(executable, row => row.pnlR);
  const syn = synthetic.filter(row => row.engine === engine);
  const directionAccuracy = syn.length ? syn.filter(row => row.directionCorrect).length / syn.length : 0;
  const falsePositiveRate = syn.length ? syn.filter(row => row.falsePositive).length / syn.length : 1;
  const trapAvoidance = syn.length ? 1 - syn.filter(row => row.trapFailure).length / syn.length : 0;
  const missedCount = missed.filter(row => row.engine === engine).length;
  const errorCount = errors.filter(row => row.engine === engine).reduce((sum, row) => sum + row.count, 0);
  const clamp10 = value => Number(Math.max(0, Math.min(10, value)).toFixed(1));
  const sampleFactor = Math.min(1, executable.length / 60);
  const expectancyScore = clamp10(5 + hp.expectancyR * 5);
  const pfScore = hp.profitFactor == null ? (hp.totalR > 0 ? 8 : 0) : clamp10((hp.profitFactor - 0.8) * 5);
  return {
    engine,
    sampleTrades: executable.length,
    precision: clamp10(directionAccuracy * 10 * 0.6 + (1 - falsePositiveRate) * 10 * 0.4),
    profitability: clamp10((expectancyScore * 0.55 + pfScore * 0.45) * sampleFactor),
    robustness: clamp10((trapAvoidance * 4 + sampleFactor * 3 + Math.min(3, Math.max(0, hp.expectancyR + 0.5) * 3))),
    contextReading: clamp10(directionAccuracy * 6 + trapAvoidance * 4),
    chartPatternReading: clamp10((1 - falsePositiveRate) * 7 + directionAccuracy * 3),
    candlestickReading: clamp10((1 - falsePositiveRate) * 5 + trapAvoidance * 5),
    volumeReading: clamp10((1 - falsePositiveRate) * 6 + directionAccuracy * 4),
    breakoutRetestReading: clamp10(trapAvoidance * 6 + directionAccuracy * 4),
    riskControl: clamp10(10 - Math.min(10, errorCount / Math.max(1, executable.length) * 10)),
    operationalFrequency: clamp10(Math.min(10, executable.length / 6)),
    professionalBehavior: clamp10(trapAvoidance * 4 + directionAccuracy * 3 + Math.max(0, 3 - missedCount / Math.max(1, h.length) * 30)),
    evidencePenalty: Number((1 - sampleFactor).toFixed(3))
  };
}

function verdictForScore(score) {
  if (score.sampleTrades < 60) return 'EVIDENCIA_INSUFICIENTE_PARA_DINHEIRO_REAL';
  const core = (score.profitability + score.robustness + score.riskControl + score.contextReading) / 4;
  if (core >= 8) return 'PROMISSOR_SOMENTE_SHADOW';
  if (core >= 6) return 'EXPERIMENTAL_NAO_PRONTO';
  return 'NAO_PRONTO';
}

function renderEquitySvg(points = [], title = 'Equity Curve') {
  const width = 1000;
  const height = 360;
  const margin = 45;
  if (!points.length) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="20" y="40">Sem dados</text></svg>`;
  const values = points.map(point => num(point.equityR));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = Math.max(1e-9, max - min);
  const coords = values.map((value, index) => {
    const x = margin + index / Math.max(1, values.length - 1) * (width - margin * 2);
    const y = height - margin - (value - min) / range * (height - margin * 2);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="${margin}" y="25" font-family="sans-serif" font-size="18">${title}</text><line x1="${margin}" y1="${height - margin}" x2="${width - margin}" y2="${height - margin}" stroke="black"/><line x1="${margin}" y1="${margin}" x2="${margin}" y2="${height - margin}" stroke="black"/><polyline fill="none" stroke="black" stroke-width="2" points="${coords}"/><text x="5" y="${margin + 5}" font-family="sans-serif" font-size="12">${max.toFixed(2)}R</text><text x="5" y="${height - margin}" font-family="sans-serif" font-size="12">${min.toFixed(2)}R</text></svg>`;
}

function renderDrawdownSvg(points = [], title = 'Drawdown') {
  const normalized = points.map(point => ({ ...point, equityR: -Math.abs(num(point.drawdownR)) }));
  return renderEquitySvg(normalized, title);
}

function markdownTable(rows, columns, limit = 20) {
  if (!rows.length) return '_Sem dados._';
  const selected = rows.slice(0, limit);
  const header = `| ${columns.join(' | ')} |`;
  const separator = `| ${columns.map(() => '---').join(' | ')} |`;
  const body = selected.map(row => `| ${columns.map(column => String(row[column] ?? '')).join(' | ')} |`).join('\n');
  return `${header}\n${separator}\n${body}`;
}

function buildMarkdown({ integrity, performance, synthetic, rankings, grades, missed, errors, best, worst }) {
  const gradeRows = grades.map(item => ({ ...item, verdict: verdictForScore(item) }));
  const winner = rankings[0];
  return `# Auditoria Avancada — Manual, Automatico e Nexus\n\n## Veredito executivo\n\n- Integridade: **${integrity.pass ? 'APROVADA' : 'FALHOU'}**.\n- Melhor motor por score composto: **${winner?.engine || 'INDEFINIDO'}**.\n- Nenhum motor deve operar dinheiro real apenas por este relatorio; promocao exige revisao humana, forward block e shadow.\n- Historico real e sintetico foram calculados separadamente.\n\n## Ranking dos motores\n\n${markdownTable(rankings, ['rank', 'engine', 'compositeScore', 'verdict'], 10)}\n\n## Notas 0 a 10\n\n${markdownTable(gradeRows, ['engine', 'sampleTrades', 'precision', 'profitability', 'robustness', 'contextReading', 'chartPatternReading', 'candlestickReading', 'volumeReading', 'breakoutRetestReading', 'riskControl', 'operationalFrequency', 'professionalBehavior', 'verdict'], 10)}\n\n## Performance historica por motor/modo/timeframe\n\n${markdownTable(performance, ['engine', 'mode', 'timeframe', 'trades', 'winRate', 'profitFactor', 'expectancyR', 'totalR'], 30)}\n\n## Sintetico por regime\n\n${markdownTable(synthetic, ['engine', 'timeframe', 'regime', 'evaluations', 'directionAccuracyPct', 'falsePositives', 'falseNegatives', 'trapFailures', 'singleExpectancyR', 'layeredExpectancyR'], 40)}\n\n## 20 melhores trades\n\n${markdownTable(best, ['engine', 'symbol', 'timeframe', 'setup', 'regime', 'timing', 'pnlR'], 20)}\n\n## 20 piores trades\n\n${markdownTable(worst, ['engine', 'symbol', 'timeframe', 'setup', 'regime', 'timing', 'pnlR'], 20)}\n\n## 20 melhores oportunidades perdidas\n\n${markdownTable(missed, ['engine', 'symbol', 'timeframe', 'setup', 'score', 'missedReason', 'potentialR'], 20)}\n\n## Erros por categoria\n\n${markdownTable(errors, ['engine', 'errorCategory', 'count', 'totalR'], 40)}\n\n## Limites\n\n- Uma quantidade obrigatoria de 800 trades nao foi fabricada. Frequencia baixa e um resultado da auditoria.\n- Profit Factor infinito/sem perdas nao e tratado como prova de robustez.\n- Notas recebem penalidade de amostra.\n- Resultado historico nao garante desempenho futuro.\n`;
}

const args = parseArgs(process.argv.slice(2));
const runs = collectRuns(args.inputRoot);
const integrity = assertRunIntegrity(runs, args.allowSmoke);
if (!integrity.pass) {
  fs.mkdirSync(args.outputDir, { recursive: true });
  writeJson(path.join(args.outputDir, 'FINAL_AUDIT_BLOCKED.json'), {
    status: 'BLOCKED',
    errors: integrity.errors,
    historicalRuns: runs.historical.length,
    syntheticRuns: runs.synthetic.length
  });
  throw new Error(`FINAL_AUDIT_BLOCKED:${integrity.errors.join('|')}`);
}

const historical = historicalRows(runs);
const synthetic = syntheticRows(runs);
const performance = historicalPerformanceTable(historical);
const byAsset = dimensionTable(historical, 'asset', row => row.symbol);
const byTimeframe = dimensionTable(historical, 'timeframe', row => row.timeframe);
const bySetup = dimensionTable(historical, 'setup', row => row.setup);
const byRegime = dimensionTable(historical, 'regime', row => row.regime);
const byTiming = dimensionTable(historical, 'timing', row => row.timing);
const patterns = patternTable(historical);
const candlesticks = candlestickTable(historical);
const syntheticRegimes = syntheticTable(synthetic);
const frequency = frequencyTable(historical);
const missed = missedTable(runs);
const errors = errorTable(runs);
const engines = ['MANUAL', 'AUTOMATIC', 'NEXUS'];
const grades = engines.map(engine => scoreEngine({ historical, synthetic, missed, errors, engine }));
const rankings = grades.map(item => {
  const compositeScore = Number(((item.precision + item.profitability + item.robustness + item.contextReading + item.riskControl + item.professionalBehavior) / 6).toFixed(2));
  return { engine: item.engine, compositeScore, verdict: verdictForScore(item) };
}).sort((a, b) => b.compositeScore - a.compositeScore).map((item, index) => ({ rank: index + 1, ...item }));

const validTrades = historical.filter(row => row.externalExecutable && row.invalidReason === '' && Number.isFinite(Number(row.pnlR)));
const best = [...validTrades].sort((a, b) => num(b.pnlR) - num(a.pnlR)).slice(0, 20);
const worst = [...validTrades].sort((a, b) => num(a.pnlR) - num(b.pnlR)).slice(0, 20);

fs.mkdirSync(args.outputDir, { recursive: true });
const files = {};
const tables = {
  general_performance: performance,
  by_asset: byAsset,
  by_timeframe: byTimeframe,
  by_setup: bySetup,
  by_regime: byRegime,
  by_timing: byTiming,
  by_pattern: patterns,
  by_candlestick: candlesticks,
  synthetic_by_regime: syntheticRegimes,
  operational_frequency: frequency,
  missed_opportunities: missed,
  error_categories: errors,
  motor_rankings: rankings,
  motor_grades: grades,
  best_trades: best,
  worst_trades: worst
};
for (const [name, rows] of Object.entries(tables)) {
  files[`${name}.csv`] = writeCsv(path.join(args.outputDir, `${name}.csv`), rows);
}

for (const engine of engines) {
  const run = runs.historical.find(item => item.manifest.engine === engine && item.portfolios.REALISTIC?.accepted?.length);
  const points = run?.portfolios.REALISTIC?.accepted || [];
  files[`equity_${engine.toLowerCase()}.svg`] = writeText(path.join(args.outputDir, `equity_${engine.toLowerCase()}.svg`), renderEquitySvg(points, `${engine} — Equity em R`));
  files[`drawdown_${engine.toLowerCase()}.svg`] = writeText(path.join(args.outputDir, `drawdown_${engine.toLowerCase()}.svg`), renderDrawdownSvg(points, `${engine} — Drawdown em R`));
}

const finalReport = {
  schema: 'andros-advanced-final-audit-v1',
  status: 'COMPLETE',
  integrity,
  separation: { historicalReal: true, syntheticControlled: true, mixed: false },
  sourceRuns: {
    historical: runs.historical.map(run => ({ engine: run.manifest.engine, mode: run.manifest.mode, timeframe: run.manifest.decisionTimeframe, hash: run.manifest.deterministicHash })),
    synthetic: runs.synthetic.map(run => ({ engine: run.manifest.engine, timeframe: run.manifest.timeframe, hash: run.manifest.deterministicHash }))
  },
  rankings,
  grades,
  conclusions: Object.fromEntries(grades.map(item => [item.engine, {
    readyForRealMoney: false,
    verdict: verdictForScore(item),
    sampleTrades: item.sampleTrades
  }])),
  files
};
files['FINAL_AUDIT_REPORT.json'] = writeJson(path.join(args.outputDir, 'FINAL_AUDIT_REPORT.json'), finalReport);
const markdown = buildMarkdown({ integrity, performance, synthetic: syntheticRegimes, rankings, grades, missed, errors, best, worst });
files['FINAL_AUDIT_REPORT.md'] = writeText(path.join(args.outputDir, 'FINAL_AUDIT_REPORT.md'), markdown);

const deterministic = {
  schema: 'andros-advanced-final-audit-manifest-v1',
  status: 'COMPLETE',
  sourceHashes: [...runs.historical, ...runs.synthetic].map(run => run.manifest.deterministicHash).sort(),
  files
};
const manifest = {
  ...deterministic,
  generatedAt: new Date().toISOString(),
  deterministicHash: sha256(stableStringify(deterministic))
};
writeJson(path.join(args.outputDir, 'FINAL_AUDIT_MANIFEST.json'), manifest);
console.log(`FINAL_AUDIT_REPORT=${path.join(args.outputDir, 'FINAL_AUDIT_REPORT.md')}`);
console.log(`FINAL_AUDIT_HASH=${manifest.deterministicHash}`);
