import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const MIN_DIAGNOSTIC_SAMPLE = 100;
const MIN_VALIDATED_SAMPLE = 300;

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getLegacyReportValidationStatus(data = {}) {
  const results = Array.isArray(data.results) ? data.results : [];
  const closed = results.filter(result => result.hit || (
    result.exitPnlR !== null &&
    result.exitPnlR !== undefined &&
    Number.isFinite(Number(result.exitPnlR))
  )).length;
  if (closed < MIN_DIAGNOSTIC_SAMPLE) return 'INSUFFICIENT_SAMPLE';
  if (closed < MIN_VALIDATED_SAMPLE) return 'EXPERIMENTAL';
  return data.outOfSampleValidated === true && data.antiLookaheadValidated === true && data.stableAcrossPeriods === true
    ? 'VALIDATED'
    : 'EXPERIMENTAL';
}

export function summarizeLegacyResults(data = {}) {
  const results = Array.isArray(data.results) ? data.results : [];
  const closed = results.filter(result => result.hit || (
    result.exitPnlR !== null &&
    result.exitPnlR !== undefined &&
    Number.isFinite(Number(result.exitPnlR))
  ));
  const wins = closed.filter(result => number(result.exitPnlR) > 0).length;
  const losses = closed.filter(result => number(result.exitPnlR) < 0).length;
  const totalPnlR = closed.reduce((sum, result) => sum + number(result.exitPnlR), 0);
  const grossProfitR = closed.reduce((sum, result) => sum + Math.max(0, number(result.exitPnlR)), 0);
  const grossLossR = Math.abs(closed.reduce((sum, result) => sum + Math.min(0, number(result.exitPnlR)), 0));
  return {
    totalRecords: results.length,
    closed: closed.length,
    wins,
    losses,
    winRate: closed.length > 0 ? Number(((wins / closed.length) * 100).toFixed(2)) : null,
    totalPnlR: Number(totalPnlR.toFixed(4)),
    expectancyR: closed.length > 0 ? Number((totalPnlR / closed.length).toFixed(4)) : null,
    profitFactor: grossLossR > 0 ? Number((grossProfitR / grossLossR).toFixed(4)) : null,
    validationStatus: getLegacyReportValidationStatus(data)
  };
}

function csvValue(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCSV(results = []) {
  const headers = ['id', 'timestamp', 'asset', 'direction', 'score', 'entry', 'stopLoss', 'tp1', 'tp2', 'tp3', 'outcome', 'realizedPnlR'];
  const rows = results.map((result, index) => [
    result.id || index + 1,
    result.time || result.timestamp || '',
    result.asset || result.symbol || '',
    result.dir || result.direction || '',
    result.score ?? '',
    result.entry ?? '',
    result.sl ?? result.stopLoss ?? '',
    result.tp1 ?? '',
    result.tp2 ?? '',
    result.tp3 ?? '',
    result.hit || result.outcome || '',
    Number.isFinite(Number(result.exitPnlR)) ? Number(result.exitPnlR) : ''
  ].map(csvValue).join(','));
  fs.writeFileSync(path.join(ROOT, 'trades_nexus_backtest_90d.csv'), `${headers.join(',')}\n${rows.join('\n')}\n`);
}

function scoreBucket(score) {
  const value = number(score);
  if (value >= 8) return '8+';
  if (value >= 7) return '7-7.99';
  if (value >= 6) return '6-6.99';
  return '<6';
}

function buildScoreRows(results = []) {
  const buckets = new Map();
  for (const result of results) {
    const key = scoreBucket(result.score);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(result);
  }
  return [...buckets.entries()].map(([key, list]) => {
    const stats = summarizeLegacyResults({ results: list });
    return `| ${key} | ${stats.closed} | ${stats.winRate ?? 'N/A'} | ${stats.expectancyR ?? 'N/A'} | ${stats.validationStatus} |`;
  }).join('\n');
}

function reportHeader(title, rawFile, summary) {
  return `# ${title}\n\n` +
    `- Fonte bruta: \`${path.basename(rawFile)}\`\n` +
    `- Registros: ${summary.totalRecords}\n` +
    `- Resultados fechados: ${summary.closed}\n` +
    `- Status de validacao: **${summary.validationStatus}**\n\n` +
    `Este gerador nao comprova sozinho anti-lookahead, custos, estabilidade ou validacao fora da amostra.\n\n`;
}

function writeReports(data, rawFile) {
  const results = Array.isArray(data.results) ? data.results : [];
  const missed = Array.isArray(data.missedOps) ? data.missedOps : [];
  const summary = summarizeLegacyResults(data);
  const header = reportHeader('Relatorio reproduzivel do Nexus', rawFile, summary);
  const metrics = `## Metricas calculadas\n\n` +
    `| Metrica | Valor |\n| --- | ---: |\n` +
    `| Win rate | ${summary.winRate ?? 'N/A'} |\n` +
    `| PnL realizado total (R) | ${summary.totalPnlR} |\n` +
    `| Expectativa (R) | ${summary.expectancyR ?? 'N/A'} |\n` +
    `| Profit factor | ${summary.profitFactor ?? 'N/A'} |\n` +
    `| Oportunidades perdidas registradas | ${missed.length} |\n`;
  fs.writeFileSync(path.join(ROOT, 'relatorio_nexus_backtest_90d.md'), header + metrics);

  const scoreReport = reportHeader('Validacao observacional do Score Nexus', rawFile, summary) +
    `| Faixa | Fechados | Win rate (%) | Expectativa (R) | Status |\n| --- | ---: | ---: | ---: | --- |\n` +
    `${buildScoreRows(results) || '| Sem dados | 0 | N/A | N/A | INSUFFICIENT_SAMPLE |'}\n`;
  fs.writeFileSync(path.join(ROOT, 'relatorio_score_nexus.md'), scoreReport);

  const limitation = reportHeader('Limites da avaliacao Nexus', rawFile, summary) +
    `Nao ha base neste gerador para atribuir notas de robustez, declarar filtros superiores ou aprovar execucao automatica. ` +
    `Essas conclusoes exigem replay anti-lookahead reproduzivel, custos, controles pareados e teste fora da amostra.\n`;
  for (const filename of [
    'relatorio_execucao_nexus.md',
    'relatorio_analise_grafica_nexus.md',
    'relatorio_filtros_nexus.md',
    'relatorio_lateralizacao.md',
    'resumo_executivo_nexus.md'
  ]) {
    fs.writeFileSync(path.join(ROOT, filename), limitation);
  }

  const missedReport = reportHeader('Oportunidades perdidas registradas', rawFile, summary) +
    `Total registrado no arquivo bruto: ${missed.length}. Motivos e impacto devem ser calculados dos registros individuais; este gerador nao presume uma causa.\n`;
  fs.writeFileSync(path.join(ROOT, 'relatorio_oportunidades_perdidas.md'), missedReport);
}

function main() {
  const rawFile = path.join(ROOT, 'nexus_backtest_raw_results.json');
  if (!fs.existsSync(rawFile)) {
    console.log('Aguardando nexus_backtest_raw_results.json...');
    return;
  }
  const data = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
  const results = Array.isArray(data.results) ? data.results : [];
  writeCSV(results);
  writeReports(data, rawFile);
  console.log(`Relatorios calculados gerados com status ${getLegacyReportValidationStatus(data)}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
