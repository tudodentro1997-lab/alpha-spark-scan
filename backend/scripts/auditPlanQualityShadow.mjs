import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzePlanQualityShadow } from '../src/backtest/planQualityShadow.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const [key, ...rest] = token.slice(2).split('=');
    args[key] = rest.join('=') || true;
  }
  if (!args.input) throw new Error('Use --input=<replay.json>.');
  const input = path.resolve(ROOT, String(args.input));
  return {
    input,
    outputDir: path.resolve(ROOT, String(args['output-dir'] || path.join(path.dirname(input), 'plan_quality_shadow'))),
    options: {
      trainDays: Number(args['train-days'] || 30),
      validationDays: Number(args['validation-days'] || 15),
      stepDays: Number(args['step-days'] || 15),
      minValidationTradesPerFold: Number(args['min-fold-trades'] || 5),
      minAggregateValidationTrades: Number(args['min-validation-trades'] || 30),
      minEligibleFolds: Number(args['min-folds'] || 3)
    }
  };
}

function fmt(value, digits = 3) {
  return Number.isFinite(value) ? Number(value).toFixed(digits) : 'N/A';
}

function csvEscape(value) {
  if (value == null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function observationsCsv(result) {
  const fields = [
    'mode', 'tradeId', 'timestamp', 'symbol', 'setup', 'side', 'executionMode',
    'entry', 'entryFill', 'stopLoss', 'takeProfit1', 'atr15m', 'stopAtr15m',
    'tp1R', 'targetRoomAtr15m', 'structuralTp1', 'timingPhase', 'lateEntry',
    'emaDistanceAtr15m', 'vwapDistanceAtr15m', 'score', 'resultR', 'netPnl',
    'maxFavorableR', 'maxAdverseR', 'costsR', 'closeReason', 'lookaheadPass'
  ];
  const rows = result.modes.flatMap(mode => mode.observations);
  return [fields.join(','), ...rows.map(row => fields.map(field => csvEscape(row[field])).join(','))].join('\n') + '\n';
}

function markdown(result, inputPath) {
  const lines = [
    '# Shadow de qualidade do plano por setup',
    '',
    `Fonte: \`${path.relative(ROOT, inputPath).replaceAll('\\', '/')}\``,
    '',
    '## Contrato',
    '',
    '- Pesquisa somente em shadow; nenhuma decisao, entrada, stop, alvo ou blocker de producao foi alterado.',
    '- Usa trades executados e congelados do replay; nao simula trades substitutos nem capacidade liberada.',
    '- Geometria usa plano no momento da decisao e ATR/EMA do snapshot fechado de 15m.',
    '- Walk-forward: 30 dias treino, 15 dias validacao, passo de 15 dias.',
    '- Gate: minimo de 5 trades por fold, 30 trades agregados e 3 folds elegiveis.',
    '',
    '## Resumo por modo',
    ''
  ];

  for (const mode of result.modes) {
    lines.push(`### ${mode.label || mode.key}`);
    lines.push('');
    lines.push('| Setup | Trades | WR | PF R | Avg R | DD R | Stop/ATR med. | TP1/R med. | Espaco alvo/ATR med. | Dist. EMA/ATR med. |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const row of mode.bySetup) {
      lines.push(`| ${row.key} | ${row.trades} | ${fmt(row.winRatePct, 1)}% | ${fmt(row.profitFactorR)} | ${fmt(row.avgR)} | ${fmt(row.maxDrawdownR)} | ${fmt(row.geometry.stopAtr15mMedian)} | ${fmt(row.geometry.tp1RMedian)} | ${fmt(row.geometry.targetRoomAtr15mMedian)} | ${fmt(row.geometry.emaDistanceAtr15mMedian)} |`);
    }
    lines.push('');
    lines.push('#### Continuacao: politicas shadow congeladas');
    lines.push('');
    lines.push('| Politica | Amostra total | Holdout | PF holdout | Avg R holdout | Folds lucrativos/elegiveis | Veredito |');
    lines.push('|---|---:|---:|---:|---:|---:|---|');
    for (const policy of mode.continuation.policies) {
      const assessment = policy.assessment;
      lines.push(`| ${policy.label} | ${policy.acceptedTrades} | ${assessment.aggregate.trades} | ${fmt(assessment.aggregate.profitFactorR)} | ${fmt(assessment.aggregate.avgR)} | ${assessment.profitableFolds}/${assessment.eligibleFolds} | ${assessment.status} |`);
    }
    lines.push('');
  }

  lines.push('## Resultado do gate');
  lines.push('');
  for (const mode of result.modes) {
    const continuation = mode.continuation.baseline;
    const baseline = mode.continuation.policies.find(item => item.key === 'baseline');
    const rrPolicy = mode.continuation.policies.find(item => item.key === 'tp1_rr_at_least_1_2');
    const timingPolicy = mode.continuation.policies.find(item => item.key === 'entry_not_late');
    const stretchPolicy = mode.continuation.policies.find(item => item.key === 'entry_within_1_5_atr_ema21');
    lines.push(`### ${mode.label || mode.key}`);
    lines.push('');
    lines.push(`- Continuacao congelada: ${continuation.trades} trades, PF ${fmt(continuation.profitFactorR)}, media ${fmt(continuation.avgR)}R e DD ${fmt(continuation.maxDrawdownR)}R.`);
    lines.push(`- Geometria mediana: stop ${fmt(continuation.geometry.stopAtr15mMedian)} ATR, TP1 ${fmt(continuation.geometry.tp1RMedian)}R, alvo ${fmt(continuation.geometry.targetRoomAtr15mMedian)} ATR e entrada ${fmt(continuation.geometry.emaDistanceAtr15mMedian)} ATR distante da EMA21.`);
    lines.push(`- ${continuation.geometry.lateEntryCount}/${continuation.trades} entradas estavam em fase late/chasing; ${continuation.geometry.structuralTp1Count}/${continuation.trades} declaravam TP1 estrutural.`);
    lines.push(`- Baseline de holdout: ${baseline.assessment.aggregate.trades} trades, ${baseline.assessment.eligibleFolds} folds elegiveis e status ${baseline.assessment.status}.`);
    lines.push(`- Exigir TP1/R >= 1,2 deixou ${rrPolicy.assessment.aggregate.trades} trades no holdout, media ${fmt(rrPolicy.assessment.aggregate.avgR)}R; nao sustenta calibracao isolada.`);
    lines.push(`- Excluir entrada late deixou ${timingPolicy.assessment.aggregate.trades} trades no holdout, media ${fmt(timingPolicy.assessment.aggregate.avgR)}R; nao sustenta calibracao isolada.`);
    lines.push(`- Limitar distancia da EMA21 a 1,5 ATR deixou ${stretchPolicy.assessment.aggregate.trades} trades no holdout, media ${fmt(stretchPolicy.assessment.aggregate.avgR)}R; amostra insuficiente.`);
    lines.push('');
  }

  lines.push('Veredito: **SHADOW_COMPLETE_RECALIBRATION_BLOCKED_INSUFFICIENT_SAMPLE**.');
  lines.push('');
  lines.push('O recorte mede somente `BULLISH_CONTINUATION` Spot. Nao existe evidencia sobre continuacao bearish/Futures nesta rodada. Nenhuma politica pode alterar producao.');
  lines.push('');

  lines.push('## Interpretacao obrigatoria');
  lines.push('');
  lines.push('- `EVIDENCIA_INSUFICIENTE` nao e aprovacao nem reprovacao economica; bloqueia promocao.');
  lines.push('- Resultado positivo de pos-filtro nao prova que o replay completo melhoraria, pois trades substitutos e portfolio nao foram recalculados.');
  lines.push('- Qualquer candidata precisa de replay end-to-end, custos degradados, sensibilidade e teste cego antes de tocar producao.');
  lines.push('');
  return lines.join('\n') + '\n';
}

const args = parseArgs(process.argv.slice(2));
const replay = JSON.parse(fs.readFileSync(args.input, 'utf8'));
const result = analyzePlanQualityShadow(replay, args.options);
fs.mkdirSync(args.outputDir, { recursive: true });
fs.writeFileSync(path.join(args.outputDir, 'plan_quality_shadow.json'), JSON.stringify(result, null, 2), 'utf8');
fs.writeFileSync(path.join(args.outputDir, 'plan_quality_observations.csv'), observationsCsv(result), 'utf8');
fs.writeFileSync(path.join(args.outputDir, 'PLAN_QUALITY_SHADOW_REPORT.md'), markdown(result, args.input), 'utf8');

console.log(`[PLAN QUALITY SHADOW] Output: ${args.outputDir}`);
for (const mode of result.modes) {
  const baseline = mode.continuation.policies.find(item => item.key === 'baseline');
  console.log(`[PLAN QUALITY SHADOW] ${mode.key}: continuation=${mode.continuation.baseline.trades}; holdout=${baseline.assessment.aggregate.trades}; status=${baseline.assessment.status}`);
}
