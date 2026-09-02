import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  evaluateScoutPolicyWalkForward
} from '../src/backtest/scoutPolicyWalkForward.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_OUTPUT_DIR = path.join(ROOT, 'audit_results', 'live_replay_binance_30d');

function num(value, fallback) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function findLatestValidReplay() {
  const files = fs.readdirSync(DEFAULT_OUTPUT_DIR)
    .filter(name => /^live_replay_binance_30d_.*\.json$/.test(name))
    .map(name => path.join(DEFAULT_OUTPUT_DIR, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

  for (const file of files) {
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Number(report.lookaheadFailures) === 0 && Number(report.decisionSampleStep) === 1) {
      return file;
    }
  }
  throw new Error(`Nenhum replay sampleStep=1 e LOOKAHEAD=0 encontrado em ${DEFAULT_OUTPUT_DIR}`);
}

function parseArgs(argv) {
  const read = (name, fallback = null) => {
    const arg = argv.find(item => item.startsWith(`--${name}=`));
    return arg ? arg.slice(name.length + 3) : fallback;
  };
  const input = read('input');
  const outputDir = read('output-dir');
  return {
    input: input ? path.resolve(ROOT, input) : findLatestValidReplay(),
    outputDir: outputDir ? path.resolve(ROOT, outputDir) : DEFAULT_OUTPUT_DIR,
    options: {
      trainDays: num(read('train-days'), 30),
      validationDays: num(read('validation-days'), 15),
      stepDays: num(read('step-days'), 15),
      minValidationTradesPerFold: num(read('min-trades-per-fold'), 10),
      minAggregateValidationTrades: num(read('min-aggregate-trades'), 30),
      minEligibleFolds: num(read('min-eligible-folds'), 3),
      targetProfitFactor: num(read('target-pf'), 1.1),
      floorProfitFactor: num(read('floor-pf'), 0.8)
    }
  };
}

function pf(value) {
  return Number.isFinite(value) ? value.toFixed(2) : 'INF';
}

function signed(value) {
  const n = Number(value) || 0;
  return `${n >= 0 ? '+' : ''}${n.toFixed(4)}`;
}

function buildMarkdown(result, inputPath) {
  const lines = [
    '# Triagem Walk-forward de Politicas SCOUT',
    '',
    `Replay fonte: \`${path.relative(ROOT, inputPath).replaceAll('\\', '/')}\``,
    `Janela: ${result.source.window.startIso} ate ${result.source.window.endIso}`,
    `Integridade: LOOKAHEAD=${result.source.lookaheadFailures}; decisionSampleStep=${result.source.decisionSampleStep}.`,
    '',
    '## O que este teste prova',
    '',
    '- Compara politicas predefinidas em holdouts cronologicos sem alterar producao.',
    '- Usa apenas PnL liquido e resultados dos trades SCOUT congelados do replay fonte.',
    '',
    '## O que este teste nao prova',
    '',
    '- Nao mede trades substitutos que poderiam ocupar slots liberados.',
    '- Nao reproduz alteracoes de capacidade, cooldown ou estado futuro do Risk Guard.',
    '- Um candidato promissor ainda precisa de replay completo end-to-end antes de paper trading.',
    '',
    '## Criterios',
    '',
    `- Treino: ${result.methodology.trainDays} dias; holdout: ${result.methodology.validationDays} dias; passo: ${result.methodology.stepDays} dias.`,
    `- Minimo por fold elegivel: ${result.methodology.minValidationTradesPerFold} trades.`,
    `- Minimo agregado nos holdouts: ${result.methodology.minAggregateValidationTrades} trades.`,
    `- Para avancar: PF agregado >= ${result.methodology.targetProfitFactor.toFixed(2)}, PnL e R medios positivos, estabilidade entre folds e nenhum fold elegivel com PF < ${result.methodology.floorProfitFactor.toFixed(2)}.`,
    ''
  ];

  for (const mode of result.modes) {
    lines.push(`## ${mode.label}`);
    lines.push('');
    lines.push(`Trades no replay: ${mode.totalTrades}; SCOUT: ${mode.scoutTrades}; nao-SCOUT: ${mode.nonScoutTrades}.`);
    lines.push('');
    lines.push('| Politica | Aceitos | Excluidos | Holdout trades | PF | PnL | Avg R | Folds lucrativos/elegiveis | Status |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
    for (const policy of mode.policies) {
      const a = policy.assessment;
      lines.push(`| ${policy.label} | ${policy.acceptedTrades} | ${policy.excludedTrades} | ${a.aggregate.trades} | ${pf(a.aggregate.profitFactor)} | ${signed(a.aggregate.netPnl)} | ${a.aggregate.avgR.toFixed(3)} | ${a.profitableFolds}/${a.eligibleFolds} | ${a.status} |`);
    }
    lines.push('');

    for (const policy of mode.policies) {
      lines.push(`### ${policy.label}`);
      lines.push('');
      lines.push(policy.description);
      lines.push('');
      lines.push(`Veredito: **${policy.assessment.status}**. ${policy.assessment.reason}`);
      lines.push('');
      lines.push('| Fold | Treino | Treino trades/PF | Holdout | Holdout trades/PF | Holdout PnL |');
      lines.push('| ---: | --- | ---: | --- | ---: | ---: |');
      for (const fold of policy.folds) {
        lines.push(`| ${fold.index} | ${fold.trainStartIso.slice(0, 10)} a ${fold.trainEndIso.slice(0, 10)} | ${fold.train.summary.trades} / ${pf(fold.train.summary.profitFactor)} | ${fold.validationStartIso.slice(0, 10)} a ${fold.validationEndIso.slice(0, 10)} | ${fold.validation.summary.trades} / ${pf(fold.validation.summary.profitFactor)} | ${signed(fold.validation.summary.netPnl)} |`);
      }
      lines.push('');
    }
  }

  lines.push('## Regra de decisao');
  lines.push('');
  lines.push('Somente `PROMISSOR_PARA_REPLAY_COMPLETO` pode virar candidato de experimento. Nenhuma politica deste relatorio esta autorizada para producao ou dinheiro real.');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

const args = parseArgs(process.argv.slice(2));
const replay = JSON.parse(fs.readFileSync(args.input, 'utf8'));
const result = evaluateScoutPolicyWalkForward(replay, args.options);
result.source.replayPath = path.relative(ROOT, args.input).replaceAll('\\', '/');

fs.mkdirSync(args.outputDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const jsonPath = path.join(args.outputDir, `scout_policy_walk_forward_${stamp}.json`);
const mdPath = path.join(args.outputDir, `scout_policy_walk_forward_${stamp}.md`);
fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2), 'utf8');
fs.writeFileSync(mdPath, buildMarkdown(result, args.input), 'utf8');

console.log(`[SCOUT WALK-FORWARD] JSON: ${jsonPath}`);
console.log(`[SCOUT WALK-FORWARD] Relatorio: ${mdPath}`);
for (const mode of result.modes) {
  console.log(`[SCOUT WALK-FORWARD] ${mode.label}`);
  for (const policy of mode.policies) {
    const assessment = policy.assessment;
    console.log(`  ${policy.key}: ${assessment.status}; trades=${assessment.aggregate.trades}; PF=${pf(assessment.aggregate.profitFactor)}; PnL=${signed(assessment.aggregate.netPnl)}`);
  }
}
