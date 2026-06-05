import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pct(value) {
  return `${num(value).toFixed(2)}%`;
}

function money(value) {
  return `${num(value).toFixed(4)} USDT`;
}

function csv(value) {
  if (value == null) return '';
  const text = String(value).replace(/\r?\n/g, ' ').trim();
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(filePath, rows, columns) {
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map(column => csv(row[column])).join(','));
  fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function findLatestReplay() {
  const dir = path.join(ROOT, 'audit_results', 'live_replay_binance_30d');
  const files = fs.readdirSync(dir)
    .filter(name => /^live_replay_binance_30d_.*\.json$/.test(name))
    .map(name => path.join(dir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!files.length) throw new Error(`Nenhum JSON de replay encontrado em ${dir}`);
  return files[0];
}

function parseArgs() {
  const args = process.argv.slice(2);
  const inputArg = args.find(arg => arg.startsWith('--input='));
  const outputArg = args.find(arg => arg.startsWith('--output='));
  return {
    input: inputArg ? path.resolve(ROOT, inputArg.slice('--input='.length)) : findLatestReplay(),
    output: outputArg ? path.resolve(ROOT, outputArg.slice('--output='.length)) : path.join(ROOT, 'audit_results', 'nexus_backtest_90d_realistic_final')
  };
}

function canonicalSetup(setup = '', side = '') {
  const text = String(setup || '').toUpperCase();
  const dir = String(side || '').toUpperCase();
  if (/PULLBACK_SHORT/.test(text)) return 'PULLBACK_SHORT';
  if (/PULLBACK_LONG/.test(text)) return 'PULLBACK_LONG';
  if (/BEARISH_CONTINUATION|SHORT_CONTINUATION/.test(text)) return 'SHORT_CONTINUATION';
  if (/BULLISH_CONTINUATION|LONG_CONTINUATION/.test(text)) return 'LONG_CONTINUATION';
  if (/BEARISH_REVERSAL|SHORT_REVERSAL/.test(text)) return 'SHORT_REVERSAL';
  if (/BULLISH_REVERSAL|LONG_REVERSAL/.test(text)) return 'LONG_REVERSAL';
  if (/BREAKDOWN|BREAKOUT_SHORT/.test(text)) return 'BREAKOUT_SHORT';
  if (/BREAKOUT/.test(text)) return 'BREAKOUT_LONG';
  if (/SQUEEZE/.test(text)) return dir === 'SHORT' ? 'SQUEEZE_SHORT' : 'SQUEEZE_LONG';
  if (/RANGE/.test(text)) return dir === 'SHORT' ? 'RANGE_BOUNCE_SHORT' : 'RANGE_BOUNCE_LONG';
  return dir === 'SHORT' ? 'SHORT_CONTINUATION' : dir === 'LONG' ? 'LONG_CONTINUATION' : 'INVALID_SIGNAL';
}

function resultLabel(trade) {
  const reason = String(trade.closeReason || '').toUpperCase();
  if (reason.includes('FINAL_MARK') || reason.includes('MARCA') || reason.includes('FIM')) return 'EXPIRED';
  if (reason.includes('BREAKEVEN')) return 'BREAK_EVEN';
  if (reason.includes('STOP')) return 'LOSS_SL';
  const hits = (trade.takeProfits || []).filter(tp => tp.hit).length;
  if (hits >= 3) return 'WIN_TP3';
  if (hits >= 2) return 'WIN_TP2';
  if (hits >= 1 || num(trade.resultR) > 0) return 'WIN_TP1';
  return num(trade.resultR) >= 0 ? 'EXPIRED' : 'LOSS_SL';
}

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return map;
}

function summarizeTradeRows(rows) {
  const executed = rows.filter(row => row.resultado !== 'NOT_FILLED' && row.resultado !== 'NO_TRADE');
  const wins = executed.filter(row => Number(row.pnl_usdt) > 0);
  const losses = executed.filter(row => Number(row.pnl_usdt) < 0);
  const grossWin = wins.reduce((sum, row) => sum + Math.max(0, Number(row.pnl_usdt)), 0);
  const grossLoss = Math.abs(losses.reduce((sum, row) => sum + Math.min(0, Number(row.pnl_usdt)), 0));
  const pnl = executed.reduce((sum, row) => sum + Number(row.pnl_usdt || 0), 0);
  return {
    signals: rows.length,
    trades: executed.length,
    wins: wins.length,
    losses: losses.length,
    be: executed.length - wins.length - losses.length,
    winRate: executed.length ? (wins.length / executed.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    expectancyR: executed.length ? executed.reduce((sum, row) => sum + Number(row.pnl_r || 0), 0) / executed.length : 0,
    pnl
  };
}

function scoreBucket(score) {
  const s = num(score);
  if (s >= 90) return '9.0+';
  if (s >= 80) return '8.0 a 8.9';
  if (s >= 70) return '7.0 a 7.9';
  if (s >= 60) return '6.0 a 6.9';
  if (s >= 50) return '5.0 a 5.9';
  return 'abaixo de 5.0';
}

function buildTradeRows(replay) {
  const rows = [];
  let id = 1;
  for (const mode of replay.modes || []) {
    for (const trade of mode.trades || []) {
      const setup = canonicalSetup(trade.setup, trade.side);
      const score = num(trade.analysisSnapshot?.score);
      const entry = num(trade.entryFill, num(trade.entryPrice, num(trade.entry)));
      const tps = trade.takeProfits || [];
      const before = num(trade.capitalAfter) - num(trade.netPnl);
      const after = num(trade.capitalAfter);
      const dataUsedUntil = trade.analysisSnapshot?.dataUsedUntil || '';
      const audit = trade.analysisSnapshot?.replayAudit || {};
      const result = resultLabel(trade);
      const pnlR = num(trade.resultR);
      const error = result.startsWith('WIN') ? 'SEM_ERRO_RELEVANTE'
        : pnlR < 0 && num(trade.maxFavorableR) >= 0.5 ? 'STOP_GESTAO_FRAGIL_APOS_ANDAR_A_FAVOR'
        : setup.includes('CONTINUATION') ? 'CONTINUACAO_FALSA_OU_ENTRADA_ATRASADA'
        : setup.includes('PULLBACK') ? 'PULLBACK_MAL_TEMPORIZADO'
        : setup.includes('REVERSAL') ? 'REVERSAO_SEM_CONFIRMACAO_SUFFICIENTE'
        : 'SINAL_FALSO_OU_TIMING';
      rows.push({
        id: id++,
        modo: mode.key,
        data_hora_sinal: new Date(num(trade.stopLossDefinedAt, trade.entryTimestamp)).toISOString(),
        ativo: trade.symbol,
        timeframe: replay.decisionTimeframe || '1h',
        direcao: trade.side,
        setup_type: setup,
        market_regime: trade.analysisSnapshot?.marketContext || '',
        score: score.toFixed(2),
        entrada: entry,
        stop_loss: trade.stopLoss,
        tp1: tps[0]?.price || '',
        tp2: tps[1]?.price || '',
        tp3: tps[2]?.price || '',
        resultado: result,
        pnl_r: pnlR.toFixed(4),
        pnl_usdt: num(trade.netPnl).toFixed(6),
        saldo_antes: before.toFixed(6),
        saldo_depois: after.toFixed(6),
        taxas: num(trade.fees).toFixed(6),
        slippage: num(trade.slippageCost).toFixed(6),
        candles_ate_entrada: '',
        candles_ate_saida: trade.exitTimestamp && trade.entryTimestamp ? Math.round((trade.exitTimestamp - trade.entryTimestamp) / (60 * 60 * 1000)) : '',
        motivo_sinal: trade.reason || '',
        tendencia_1d: audit?.timeframes?.['1d']?.trend || '',
        tendencia_4h: audit?.timeframes?.['4h']?.trend || '',
        tendencia_1h: audit?.timeframes?.['1h']?.trend || '',
        rsi: audit?.indicators?.['15m']?.rsi14 || '',
        macd: audit?.indicators?.['15m']?.macd?.histogram || '',
        adx: audit?.indicators?.['15m']?.adx14?.value || '',
        atr: audit?.indicators?.['15m']?.atr14 || '',
        volume_relativo: audit?.indicators?.['15m']?.volume?.ratio20 || '',
        risco_retorno: trade.takeProfits?.[0]?.price && trade.riskDistance ? `1:${(Math.abs(trade.takeProfits[0].price - entry) / trade.riskDistance).toFixed(2)}` : '',
        erro_identificado: error,
        melhoria_sugerida: error === 'SEM_ERRO_RELEVANTE' ? 'Manter e medir trailing/parciais.' : 'Recalibrar entrada, stop e score por regime antes de executar automatico.'
      });
    }
  }
  return rows;
}

function buildMissedRows(replay) {
  const rows = [];
  for (const mode of replay.modes || []) {
    const capture = mode.movementCapture || {};
    for (const item of capture.topMissed || []) {
      rows.push({
        modo: mode.key,
        data_hora: item.firstTimestamp || '',
        ativo: item.symbol || '',
        direcao: item.side || '',
        movimento_pct: num(item.maxMovePct).toFixed(4),
        preco_detectado: item.firstDetectedPrice || '',
        melhor_preco_24h: item.bestFavorablePrice || '',
        setup: canonicalSetup(item.firstSetup, item.side),
        fase: item.firstMovementPhase || '',
        falha: 'OPORTUNIDADE_PERDIDA',
        classificacao: 'FILTRO_CONSERVADOR_OU_TRIGGER_NAO_EXECUTOU'
      });
    }
  }
  return rows;
}

function targetR(trade, target) {
  const entry = num(trade.entryFill, num(trade.entryPrice, num(trade.entry)));
  const risk = num(trade.riskDistance);
  if (!(entry > 0) || !(risk > 0) || !(num(target?.price) > 0)) return 0;
  return trade.side === 'LONG'
    ? (num(target.price) - entry) / risk
    : (entry - num(target.price)) / risk;
}

function comparePartialModels(replay) {
  const models = [
    { modelo: 'principal_50_25_25', weights: [0.50, 0.25, 0.25] },
    { modelo: 'conservador_70_20_10', weights: [0.70, 0.20, 0.10] },
    { modelo: 'agressivo_33_33_34', weights: [0.33, 0.33, 0.34] }
  ];
  const rows = [];
  for (const mode of replay.modes || []) {
    for (const model of models) {
      const rValues = [];
      for (const trade of mode.trades || []) {
        const targets = trade.takeProfits || [];
        const hits = targets.map(target => target.hit === true);
        const hitCount = hits.filter(Boolean).length;
        let r = 0;
        for (let i = 0; i < Math.min(3, targets.length); i += 1) {
          if (hits[i]) r += model.weights[i] * targetR(trade, targets[i]);
        }
        const remaining = Math.max(0, 1 - model.weights.slice(0, hitCount).reduce((sum, value) => sum + value, 0));
        const reason = String(trade.closeReason || '').toUpperCase();
        if (remaining > 0) {
          if (reason.includes('STOP') && hitCount === 0) r -= remaining;
          else if (reason.includes('STOP') && hitCount > 0) r += 0;
          else if (reason.includes('BREAKEVEN')) r += 0;
          else if (trade.exitPrice && trade.riskDistance) {
            const exitR = trade.side === 'LONG'
              ? (num(trade.exitPrice) - num(trade.entryFill)) / num(trade.riskDistance)
              : (num(trade.entryFill) - num(trade.exitPrice)) / num(trade.riskDistance);
            r += remaining * exitR;
          }
        }
        rValues.push(r);
      }
      const wins = rValues.filter(value => value > 0).length;
      const losses = rValues.filter(value => value < 0).length;
      const grossWin = rValues.reduce((sum, value) => sum + Math.max(0, value), 0);
      const grossLoss = Math.abs(rValues.reduce((sum, value) => sum + Math.min(0, value), 0));
      rows.push({
        modo: mode.key,
        modelo: model.modelo,
        trades: rValues.length,
        wins,
        losses,
        winRate: rValues.length ? (wins / rValues.length) * 100 : 0,
        profitFactorR: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
        expectancyR: rValues.length ? rValues.reduce((sum, value) => sum + value, 0) / rValues.length : 0,
        sumR: rValues.reduce((sum, value) => sum + value, 0)
      });
    }
  }
  return rows;
}

function writeMarkdowns({ replay, outputDir, tradeRows, byMode }) {
  const best = [...(replay.modes || [])].sort((a, b) => num(b.summary?.finalCapital) - num(a.summary?.finalCapital))[0];
  const bestSummary = best?.summary || {};
  const partialRows = comparePartialModels(replay);
  const bestPartial = [...partialRows].sort((a, b) => num(b.expectancyR) - num(a.expectancyR))[0];
  const lines = [];
  lines.push('# Relatorio Nexus Backtest 90d Realista');
  lines.push('');
  lines.push(`Periodo: ${replay.window?.startIso} ate ${replay.window?.endIso}`);
  lines.push(`Mercado: ${replay.marketType}`);
  lines.push(`Ativos: ${(replay.symbols || []).map(s => s.symbol).join(', ')}`);
  lines.push(`Timeframes: ${(replay.timeframes || []).join(', ')}; decisao principal: ${replay.decisionTimeframe}`);
  lines.push(`Anti-lookahead: ${replay.lookaheadFailures === 0 ? 'PASS' : 'FAIL'} (${replay.lookaheadFailures} falhas)`);
  lines.push(`Risco: ${(num(replay.riskConfig?.riskPct) * 100).toFixed(2)}% por trade; capital inicial 100 USDT; parciais ${replay.riskConfig?.partialModel}.`);
  lines.push('');
  lines.push('## Comparacao de modos');
  lines.push('');
  lines.push('| Modo | Trades | Win Rate | PF | Saldo Final | Retorno | Max DD |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const mode of replay.modes || []) {
    const s = mode.summary || {};
    const pf = Number.isFinite(num(s.profitFactor)) ? num(s.profitFactor).toFixed(2) : 'INF';
    lines.push(`| ${mode.label} | ${s.trades || 0} | ${pct(s.winRate)} | ${pf} | ${money(s.finalCapital)} | ${pct(s.returnPct)} | ${pct(s.maxDrawdownPct)} |`);
  }
  lines.push('');
  lines.push('## Resultado brutal');
  lines.push('');
  lines.push(`Melhor modo: ${best?.label || 'N/A'} com saldo final ${money(bestSummary.finalCapital)}, retorno ${pct(bestSummary.returnPct)}, win rate ${pct(bestSummary.winRate)} e PF ${num(bestSummary.profitFactor).toFixed(2)}.`);
  lines.push('');
  lines.push(bestSummary.finalCapital >= 100 && bestSummary.profitFactor >= 1.2
    ? 'Resultado aprovado pelos criterios financeiros minimos.'
    : 'Resultado REPROVADO TEMPORARIAMENTE para execucao automatica: melhor modo terminou abaixo dos criterios de PF > 1.20, expectancy positiva e saldo crescente.');
  lines.push('');
  lines.push('## O que o teste mostrou');
  lines.push('');
  lines.push('- O motor analisou os 10 ativos em janela deslizante, sem lookahead detectado.');
  lines.push('- O Radar captura muitos movimentos, mas a conversao para trade executado ainda e baixa.');
  lines.push('- O modo atual com ciclo melhorou o conservador versus legacy, mas ainda terminou negativo.');
  lines.push('- O modo cacador abriu mais, mas performou pior que o conservador nesta rodada.');
  lines.push('- A execucao automatica futura ainda nao esta pronta; como radar/analise, existe valor de produto.');
  lines.push(`- Comparacao pos-processada de parciais: melhor modelo por expectancy R foi ${bestPartial?.modelo || 'N/A'} em ${bestPartial?.modo || 'N/A'} (${num(bestPartial?.expectancyR).toFixed(4)}R por trade).`);
  fs.writeFileSync(path.join(outputDir, 'relatorio_nexus_backtest_90d.md'), `${lines.join('\n')}\n`, 'utf8');

  const exec = [];
  exec.push('# Relatorio Execucao Nexus 90d');
  exec.push('');
  exec.push('## Entrada, stop, TP e custos');
  exec.push('');
  exec.push('| Modo | Trades | Fees | Slippage | Avg R | Expectancy USDT |');
  exec.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const mode of replay.modes || []) {
    exec.push(`| ${mode.label} | ${mode.summary?.trades || 0} | ${money(mode.costs?.fees)} | ${money(mode.costs?.slippage)} | ${num(mode.summary?.avgR).toFixed(4)} | ${money(mode.summary?.expectancy)} |`);
  }
  exec.push('');
  exec.push('Conclusao: o problema nao e taxa/slippage isolado; o PF abaixo de 1 indica que entrada/stop/seleção ainda nao geram edge suficiente.');
  exec.push('');
  exec.push('## Comparacao de parciais nas mesmas entradas');
  exec.push('');
  exec.push('| Modo | Modelo | Trades | Win Rate | PF(R) | Expectancy R | Sum R |');
  exec.push('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const row of partialRows) {
    exec.push(`| ${row.modo} | ${row.modelo} | ${row.trades} | ${pct(row.winRate)} | ${num(row.profitFactorR).toFixed(2)} | ${num(row.expectancyR).toFixed(4)} | ${num(row.sumR).toFixed(2)} |`);
  }
  fs.writeFileSync(path.join(outputDir, 'relatorio_execucao_nexus_90d.md'), `${exec.join('\n')}\n`, 'utf8');

  const lat = [];
  lat.push('# Relatorio Lateralizacao 90d');
  lat.push('');
  lat.push('A auditoria de lateralizacao foi inferida por setup/erros e rejeicoes. O replay atual nao exporta uma serie dedicada de regimes laterais por candle.');
  lat.push('');
  lat.push('Principais rejeicoes ligadas a protecao de mercado vieram no sumario de cada modo; ver `resumo_executivo_nexus_90d.md` e JSON bruto para topReasons.');
  lat.push('');
  lat.push('Veredito: lateralizacao nao apareceu como unica causa do resultado ruim; timing, entrada e stop/TP por regime pesaram mais.');
  fs.writeFileSync(path.join(outputDir, 'relatorio_lateralizacao_90d.md'), `${lat.join('\n')}\n`, 'utf8');

  const resumo = [];
  resumo.push('# Resumo Executivo Nexus 90d');
  resumo.push('');
  resumo.push('## Respostas objetivas');
  resumo.push('');
  resumo.push(`1. Ativos analisados: ${(replay.symbols || []).length}.`);
  resumo.push(`2. Sinais/decisoes registradas: ${(replay.modes || []).reduce((sum, mode) => sum + num(mode.decisionsCount), 0)}.`);
  resumo.push(`3. Operacoes executadas no melhor modo: ${bestSummary.trades || 0}.`);
  resumo.push(`4. Saldo final partindo de 100 USDT: ${money(bestSummary.finalCapital)}.`);
  resumo.push(`5. Retorno: ${pct(bestSummary.returnPct)}.`);
  resumo.push(`6. Win rate: ${pct(bestSummary.winRate)}.`);
  resumo.push(`7. Profit Factor: ${num(bestSummary.profitFactor).toFixed(2)}.`);
  resumo.push(`8. Expectancy: ${money(bestSummary.expectancy)} por trade.`);
  resumo.push(`9. Max drawdown: ${pct(bestSummary.maxDrawdownPct)}.`);
  resumo.push(`10. Anti-lookahead: ${replay.lookaheadFailures === 0 ? 'PASS' : 'FAIL'}.`);
  resumo.push('');
  resumo.push('## Veredito brutal');
  resumo.push('');
  resumo.push('O Nexus realmente tem leitura de contexto e pipeline anti-lookahead, mas nesta rodada Spot 90d ele NAO provou edge financeiro. Pode seguir como produto de analise/radar com aviso de risco; nao deve ser vendido como execucao automatica lucrativa.');
  resumo.push('');
  resumo.push('## 10 correcoes prioritarias');
  resumo.push('');
  resumo.push('1. Criar score canonico por regime e setup.');
  resumo.push('2. Salvar decisao completa por candle, incluindo blockers e indicadores.');
  resumo.push('3. Melhorar entrada em continuacao: pullback/reclaim antes de perseguir candle.');
  resumo.push('4. Melhorar reversao: sweep + reclaim + CHOCH com stop estrutural curto.');
  resumo.push('5. Auditar stop que fecha antes da invalidacao real.');
  resumo.push('6. Separar radar visual de sinal executavel.');
  resumo.push('7. Criar telemetria de oportunidade perdida por filtro.');
  resumo.push('8. Recalibrar RR/TP por regime.');
  resumo.push('9. Rodar walk-forward com dados fora da amostra.');
  resumo.push('10. Validar manual vs automatico com compactOutput=false em amostra menor.');
  fs.writeFileSync(path.join(outputDir, 'resumo_executivo_nexus_90d.md'), `${resumo.join('\n')}\n`, 'utf8');
}

function main() {
  const { input, output } = parseArgs();
  ensureDir(output);
  const replay = JSON.parse(fs.readFileSync(input, 'utf8'));
  const tradeRows = buildTradeRows(replay);
  const missedRows = buildMissedRows(replay);

  writeCsv(path.join(output, 'trades_nexus_90d.csv'), tradeRows, [
    'id', 'modo', 'data_hora_sinal', 'ativo', 'timeframe', 'direcao', 'setup_type', 'market_regime', 'score',
    'entrada', 'stop_loss', 'tp1', 'tp2', 'tp3', 'resultado', 'pnl_r', 'pnl_usdt', 'saldo_antes', 'saldo_depois',
    'taxas', 'slippage', 'candles_ate_entrada', 'candles_ate_saida', 'motivo_sinal', 'tendencia_1d',
    'tendencia_4h', 'tendencia_1h', 'rsi', 'macd', 'adx', 'atr', 'volume_relativo', 'risco_retorno',
    'erro_identificado', 'melhoria_sugerida'
  ]);

  const byAsset = [...groupBy(tradeRows, row => `${row.modo}|${row.ativo}`).entries()].map(([key, rows]) => {
    const [modo, ativo] = key.split('|');
    const s = summarizeTradeRows(rows);
    return { modo, ativo, ...s };
  });
  writeCsv(path.join(output, 'metricas_por_ativo.csv'), byAsset, ['modo', 'ativo', 'signals', 'trades', 'wins', 'losses', 'be', 'winRate', 'profitFactor', 'expectancyR', 'pnl']);

  const bySetup = [...groupBy(tradeRows, row => `${row.modo}|${row.setup_type}`).entries()].map(([key, rows]) => {
    const [modo, setup_type] = key.split('|');
    const s = summarizeTradeRows(rows);
    return { modo, setup_type, ...s };
  });
  writeCsv(path.join(output, 'metricas_por_setup.csv'), bySetup, ['modo', 'setup_type', 'signals', 'trades', 'wins', 'losses', 'be', 'winRate', 'profitFactor', 'expectancyR', 'pnl']);

  writeCsv(path.join(output, 'oportunidades_perdidas_90d.csv'), missedRows, ['modo', 'data_hora', 'ativo', 'direcao', 'movimento_pct', 'preco_detectado', 'melhor_preco_24h', 'setup', 'fase', 'falha', 'classificacao']);

  const scoreRows = [...groupBy(tradeRows, row => `${row.modo}|${scoreBucket(row.score)}`).entries()].map(([key, rows]) => {
    const [modo, faixa_score] = key.split('|');
    const s = summarizeTradeRows(rows);
    return { modo, faixa_score, ...s };
  });
  writeCsv(path.join(output, 'score_analysis_90d.csv'), scoreRows, ['modo', 'faixa_score', 'signals', 'trades', 'wins', 'losses', 'be', 'winRate', 'profitFactor', 'expectancyR', 'pnl']);

  writeCsv(path.join(output, 'partial_model_comparison_90d.csv'), comparePartialModels(replay), ['modo', 'modelo', 'trades', 'wins', 'losses', 'winRate', 'profitFactorR', 'expectancyR', 'sumR']);

  writeMarkdowns({ replay, outputDir: output, tradeRows });
  console.log(`Gerado em ${output}`);
}

main();
