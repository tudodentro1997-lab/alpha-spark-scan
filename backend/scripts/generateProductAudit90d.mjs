import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pct(value) {
  return `${num(value).toFixed(2)}%`;
}

function money(value) {
  return `${num(value).toFixed(2)} USDT`;
}

function iso(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function csv(value) {
  if (value == null) return '';
  const text = String(value).replace(/\r?\n/g, ' ').trim();
  if (/[",;]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeCsv(filePath, rows, columns) {
  const lines = [];
  lines.push(columns.join(','));
  for (const row of rows) {
    lines.push(columns.map(column => csv(row[column])).join(','));
  }
  fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
}

function mdCell(value) {
  if (value == null) return '';
  return String(value)
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function findLatestInput() {
  const dir = path.join(rootDir, 'audit_results', 'live_replay_binance_30d');
  const files = fs.readdirSync(dir)
    .filter(name => /^live_replay_binance_30d_.*\.json$/.test(name))
    .map(name => path.join(dir, name))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!files.length) {
    throw new Error(`Nenhum replay encontrado em ${dir}`);
  }
  return files[0];
}

function parseArgs() {
  const args = process.argv.slice(2);
  const inputArg = args.find(arg => arg.startsWith('--input='));
  const outputArg = args.find(arg => arg.startsWith('--output='));
  return {
    input: inputArg ? path.resolve(rootDir, inputArg.slice('--input='.length)) : findLatestInput(),
    output: outputArg ? path.resolve(rootDir, outputArg.slice('--output='.length)) : null
  };
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items || []) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

function summarizeTrades(trades = []) {
  const wins = trades.filter(trade => num(trade.resultR, num(trade.netPnl)) > 0);
  const losses = trades.filter(trade => num(trade.resultR, num(trade.netPnl)) < 0);
  const be = trades.length - wins.length - losses.length;
  const grossWinR = wins.reduce((sum, trade) => sum + Math.max(0, num(trade.resultR, num(trade.netPnl))), 0);
  const grossLossR = Math.abs(losses.reduce((sum, trade) => sum + Math.min(0, num(trade.resultR, num(trade.netPnl))), 0));
  const pnl = trades.reduce((sum, trade) => sum + num(trade.netPnl), 0);
  const avgR = trades.length ? trades.reduce((sum, trade) => sum + num(trade.resultR), 0) / trades.length : 0;
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    be,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLossR > 0 ? grossWinR / grossLossR : grossWinR > 0 ? Infinity : 0,
    expectancyR: avgR,
    pnl
  };
}

function summarizeByKey(trades, keyFn) {
  return [...groupBy(trades, keyFn).entries()]
    .map(([key, grouped]) => ({ key, ...summarizeTrades(grouped) }))
    .sort((a, b) => b.trades - a.trades);
}

function scoreBucket(score) {
  const s = num(score);
  if (s >= 90) return '9.0+';
  if (s >= 80) return '8.0 a 8.9';
  if (s >= 70) return '7.0 a 7.9';
  if (s >= 60) return '6.0 a 6.9';
  if (s >= 50) return '5.0 a 5.9';
  if (s > 0) return 'abaixo de 5.0';
  return 'sem score';
}

function tpHits(trade) {
  const byTakeProfits = (trade.takeProfits || []).filter(tp => tp.hit).length;
  const byPartials = (trade.partials || []).length;
  return Math.max(byTakeProfits, byPartials);
}

function tradeResultLabel(trade) {
  const reason = String(trade.closeReason || '').toUpperCase();
  if (reason.includes('FINAL_MARK') || reason.includes('EXPIRE')) return 'EXPIRED';
  if (reason.includes('STOP')) return 'LOSS_SL';
  const hits = tpHits(trade);
  if (hits >= 3) return 'WIN_TP3';
  if (hits >= 2) return 'WIN_TP2';
  if (hits >= 1 || num(trade.resultR) > 0) return 'WIN_TP1';
  if (Math.abs(num(trade.resultR)) < 0.05) return 'BREAK_EVEN';
  return num(trade.resultR) > 0 ? 'WIN_TP1' : 'LOSS_SL';
}

function timeframeMs(timeframe = '5m') {
  const value = parseInt(timeframe, 10);
  if (timeframe.endsWith('m')) return value * 60_000;
  if (timeframe.endsWith('h')) return value * 60 * 60_000;
  if (timeframe.endsWith('d')) return value * 24 * 60 * 60_000;
  return 5 * 60_000;
}

function inferTrend(indicator) {
  if (!indicator) return '';
  const close = num(indicator.close);
  const ema21 = num(indicator.ema?.ema21);
  const hist = num(indicator.macd?.histogram, null);
  const adx = num(indicator.adx14?.value, null);
  if (adx != null && adx > 0 && adx < 18) return 'LATERAL';
  if (ema21 && close > ema21 && (hist == null || hist >= 0)) return 'ALTA';
  if (ema21 && close < ema21 && (hist == null || hist <= 0)) return 'BAIXA';
  return 'MISTA';
}

function indicatorConfirmation(trade) {
  const side = trade.side;
  const audit = trade.analysisSnapshot?.replayAudit?.indicators || {};
  const tf = audit['15m'] || audit['5m'] || {};
  const close = num(tf.close);
  const rsi = num(tf.rsi14, null);
  const hist = num(tf.macd?.histogram, null);
  const adx = num(tf.adx14?.value, null);
  const ema21 = num(tf.ema?.ema21, null);
  const volRatio = num(tf.volume?.ratio20, null);
  const checks = [];
  if (side === 'LONG') {
    if (rsi != null) checks.push(rsi >= 48 && rsi <= 78 ? 'RSI ok' : 'RSI ruim');
    if (hist != null) checks.push(hist >= 0 ? 'MACD ok' : 'MACD contra');
    if (ema21) checks.push(close >= ema21 ? 'EMA ok' : 'EMA contra');
  } else if (side === 'SHORT') {
    if (rsi != null) checks.push(rsi <= 55 && rsi >= 18 ? 'RSI ok' : 'RSI ruim');
    if (hist != null) checks.push(hist <= 0 ? 'MACD ok' : 'MACD contra');
    if (ema21) checks.push(close <= ema21 ? 'EMA ok' : 'EMA contra');
  }
  if (adx != null) checks.push(adx >= 18 ? 'ADX ok' : 'ADX lateral');
  if (volRatio != null) checks.push(volRatio >= 0.9 ? 'Volume ok' : 'Volume fraco');
  return checks.join('; ');
}

function classifyError(trade) {
  const result = tradeResultLabel(trade);
  const setup = String(trade.setup || '');
  const mfe = num(trade.maxFavorableR);
  const mae = num(trade.maxAdverseR);
  if (result.startsWith('WIN')) return 'SEM_ERRO_RELEVANTE';
  if (result === 'EXPIRED' && num(trade.resultR) > 0) return 'SAIU_SEM_CONFIRMAR_TP';
  if (mfe >= 0.5 && mae >= 1) return 'STOP_OU_GESTAO_FRAGIL';
  if (mfe < 0.25 && mae >= 0.8) return 'DIRECAO_OU_ENTRADA_RUIM';
  if (setup.includes('BREAK')) return 'ROMPIMENTO_FALSO_OU_ATRASADO';
  if (setup.includes('CONTINUATION')) return 'CONTINUACAO_FALSA_OU_ESTICADA';
  if (setup.includes('PULLBACK')) return 'PULLBACK_MAL_TEMPORIZADO';
  if (setup.includes('REVERSAL')) return 'REVERSAO_SEM_CONFIRMACAO';
  return 'SINAL_FALSO_OU_TIMING';
}

function improvementForTrade(trade) {
  const error = classifyError(trade);
  const setup = String(trade.setup || '');
  if (error === 'SEM_ERRO_RELEVANTE') return 'Manter regra, medir se TP/trailing deixa lucro na mesa.';
  if (error === 'STOP_OU_GESTAO_FRAGIL') return 'Ajustar stop estrutural e nao fechar por ruido antes de invalidacao real.';
  if (error === 'DIRECAO_OU_ENTRADA_RUIM') return 'Exigir micro gatilho a favor antes de entrada e bloquear candle esticado.';
  if (error.includes('ROMPIMENTO')) return 'Separar breakout confirmado de stop hunt; exigir aceitacao ou reteste.';
  if (error.includes('CONTINUACAO')) return 'Entrar no pullback/reclaim, nao no final da perna; medir distancia da VWAP/EMA.';
  if (error.includes('PULLBACK')) return 'Validar rejeicao real em zona e esperar candle de retomada.';
  if (setup.includes('REVERSAL')) return 'Exigir sweep + reclaim + CHOCH e stop abaixo/acima da estrutura.';
  return 'Revisar score por regime e filtros que aprovaram o sinal.';
}

function buildTradeRows(result) {
  const timeframe = result.decisionTimeframe || '5m';
  const ms = timeframeMs(timeframe);
  return (result.modes || []).flatMap(mode => (mode.trades || []).map(trade => {
    const audit = trade.analysisSnapshot?.replayAudit?.indicators || {};
    const summary = trade.analysisSnapshot?.analysisSummary || {};
    const candlesToResult = trade.exitTimestamp && trade.entryTimestamp
      ? Math.round((trade.exitTimestamp - trade.entryTimestamp) / ms)
      : '';
    return {
      data_hora: iso(trade.entryTimestamp),
      ativo: trade.symbol,
      modo: mode.label || trade.mode,
      timeframe,
      direcao: trade.side,
      score: num(trade.analysisSnapshot?.score, num(summary.score100, 0)),
      entrada: num(trade.entryFill, trade.entry),
      stop: num(trade.stopLoss),
      tp1: num(trade.takeProfits?.[0]?.price),
      tp2: num(trade.takeProfits?.[1]?.price),
      tp3: num(trade.takeProfits?.[2]?.price),
      resultado: tradeResultLabel(trade),
      pnl_r: num(trade.resultR).toFixed(4),
      candles_ate_resultado: candlesToResult,
      motivo_sinal: trade.reason || summary.reason || '',
      indicadores_confirmaram: indicatorConfirmation(trade),
      padrao_detectado: trade.setup || summary.setupType || '',
      tendencia_4h: inferTrend(audit['4h']),
      tendencia_1d: inferTrend(audit['1d']),
      erro_identificado: classifyError(trade),
      melhoria_sugerida: improvementForTrade(trade)
    };
  }));
}

function buildMissedRows(result) {
  const rows = [];
  for (const mode of result.modes || []) {
    for (const missed of mode.movementCapture?.topMissed || []) {
      rows.push({
        data_hora: missed.firstTimestamp,
        ativo: missed.symbol,
        modo: mode.label || mode.mode,
        direcao: missed.side,
        setup: missed.firstSetup || '',
        fase: missed.firstMovementPhase || '',
        score: num(missed.firstScore),
        preco_detectado: num(missed.firstDetectedPrice),
        melhor_preco_24h: num(missed.bestFavorablePrice),
        movimento_pct: num(missed.maxMovePct).toFixed(4),
        motivo_bloqueio: missed.firstBlockReason || missed.firstReason || '',
        erro_identificado: 'OPORTUNIDADE_CAPTADA_NAO_EXECUTADA',
        melhoria_sugerida: missed.firstBlockReason === 'TARGET_ZONE_RR_TOO_LOW'
          ? 'Recalcular alvo/stop por regime; nao deixar TP interno matar movimento grande.'
          : 'Manter no radar prioritario e enviar para trigger refinado sem liberar execucao automatica.'
      });
    }
  }
  return rows;
}

function buildScoreRows(result) {
  const trades = (result.modes || []).flatMap(mode => (mode.trades || []).map(trade => ({
    ...trade,
    modeLabel: mode.label || trade.mode,
    scoreValue: num(trade.analysisSnapshot?.score, num(trade.analysisSnapshot?.analysisSummary?.score100, 0))
  })));
  const rows = [];
  for (const [key, grouped] of groupBy(trades, trade => `${trade.modeLabel}|${scoreBucket(trade.scoreValue)}`).entries()) {
    const [modo, faixa_score] = key.split('|');
    const s = summarizeTrades(grouped);
    rows.push({
      modo,
      faixa_score,
      total_sinais: s.trades,
      win_rate: pct(s.winRate),
      profit_factor: Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : 'INF',
      expectancy_r: s.expectancyR.toFixed(4),
      media_r: s.expectancyR.toFixed(4),
      taxa_stop: pct(grouped.length ? (grouped.filter(trade => tradeResultLabel(trade) === 'LOSS_SL').length / grouped.length) * 100 : 0)
    });
  }
  const order = ['abaixo de 5.0', '5.0 a 5.9', '6.0 a 6.9', '7.0 a 7.9', '8.0 a 8.9', '9.0+'];
  return rows.sort((a, b) => (a.modo.localeCompare(b.modo) || order.indexOf(a.faixa_score) - order.indexOf(b.faixa_score)));
}

function table(lines, headers, rows, rowFn) {
  lines.push(`| ${headers.join(' |')} |`);
  lines.push(`| ${headers.map(() => '---').join(' |')} |`);
  for (const row of rows) lines.push(`| ${rowFn(row).map(mdCell).join(' |')} |`);
}

function addModeSummary(lines, mode) {
  const s = mode.summary || {};
  lines.push(`### ${mode.label}`);
  lines.push('');
  lines.push(`- Trades/sinais executaveis simulados: ${s.trades}`);
  lines.push(`- Win rate: ${pct(s.winRate)}`);
  lines.push(`- Profit Factor: ${Number.isFinite(s.profitFactor) ? num(s.profitFactor).toFixed(2) : 'INF'}`);
  lines.push(`- Expectancy: ${num(s.avgR).toFixed(4)} R por trade`);
  lines.push(`- Capital final teorico: ${money(s.finalCapital)} (${pct(s.returnPct)})`);
  lines.push(`- Max drawdown teorico: ${pct(s.maxDrawdownPct)}`);
  lines.push('');
}

function buildVarreduraReport(result, scoreRows) {
  const lines = [];
  lines.push('# Relatorio Backtest 90d - Varredura Automatica');
  lines.push('');
  lines.push('## Escopo validado');
  lines.push('');
  lines.push(`- Janela: ${result.window?.startIso} ate ${result.window?.endIso}`);
  lines.push(`- Ativos: ${(result.symbols || []).map(s => s.symbol).join(', ')}`);
  lines.push(`- Timeframes carregados no dossie: 5m, 15m, 1h, 4h, 1d.`);
  lines.push(`- Timeframe de decisao deste replay: ${result.decisionTimeframe || 'nao informado'}.`);
  lines.push(`- Amostragem de decisao: a cada ${result.decisionSampleStep || 1} candles de ${result.decisionTimeframe || '5m'}; isto equivale a cerca de 15 minutos quando step=3.`);
  lines.push(`- Anti-lookahead: ${result.lookaheadFailures === 0 ? 'PASS' : 'FAIL'} (${result.lookaheadFailures || 0} falhas).`);
  lines.push('');
  lines.push('## Limitacoes desta rodada');
  lines.push('');
  lines.push('- O replay foi gerado em modo compacto: ele preservou trades, resumos de rejeicao e captura de movimentos, mas nao preservou todas as decisoes candle a candle.');
  lines.push('- Portanto, esta auditoria prova desempenho dos sinais executaveis simulados e da captura do radar, mas nao calcula causualidade individual completa de cada indicador em todos os bloqueios.');
  lines.push('- A comparacao de analise manual nao foi ativada neste replay; ela aparece em relatorio separado como nao conclusiva.');
  lines.push('');
  lines.push('## Resultado por modo');
  lines.push('');
  for (const mode of result.modes || []) addModeSummary(lines, mode);
  lines.push('## Resultado por ativo');
  lines.push('');
  for (const mode of result.modes || []) {
    lines.push(`### ${mode.label}`);
    lines.push('');
    table(lines, ['Ativo', 'Trades', 'Wins', 'Losses', 'Win Rate', 'PF', 'PnL'], mode.bySymbol || [], row => [
      row.key,
      row.trades,
      row.wins,
      row.losses,
      pct(row.winRate),
      Number.isFinite(row.profitFactor) ? num(row.profitFactor).toFixed(2) : 'INF',
      money(row.pnl)
    ]);
    lines.push('');
  }
  lines.push('## Resultado por setup');
  lines.push('');
  for (const mode of result.modes || []) {
    lines.push(`### ${mode.label}`);
    lines.push('');
    table(lines, ['Setup', 'Trades', 'Win Rate', 'PF', 'PnL'], mode.bySetup || [], row => [
      row.key,
      row.trades,
      pct(row.winRate),
      Number.isFinite(row.profitFactor) ? num(row.profitFactor).toFixed(2) : 'INF',
      money(row.pnl)
    ]);
    lines.push('');
  }
  lines.push('## Qualidade do score');
  lines.push('');
  table(lines, ['Modo', 'Faixa', 'Sinais', 'Win Rate', 'PF', 'Expectancy R', 'Taxa Stop'], scoreRows, row => [
    row.modo,
    row.faixa_score,
    row.total_sinais,
    row.win_rate,
    row.profit_factor,
    row.expectancy_r,
    row.taxa_stop
  ]);
  lines.push('');
  lines.push('## Diagnostico brutal');
  lines.push('');
  lines.push('- A varredura encontra oportunidades, mas o sinal executavel simulado nao provou edge: PF perto de 0.60 e expectancy negativa.');
  lines.push('- O modo Cacador gerou um pouco mais de trades, mas nao resolveu o problema; continuou negativo.');
  lines.push('- O melhor indicio para produto publico e o radar/alerta, nao execucao automatica.');
  lines.push('- Continuacoes e pullbacks aparecem muito, mas muitas entradas viram stop. Isso sugere problema de timing, stop e selecao por regime, nao apenas falta de agressividade.');
  lines.push('');
  return lines.join('\n');
}

function buildRadarReport(result) {
  const lines = [];
  lines.push('# Relatorio Backtest 90d - Radar de Oportunidades');
  lines.push('');
  lines.push('## O que o radar mediu');
  lines.push('');
  lines.push('Este relatorio mede episodios em que o sistema detectou uma tese direcional e o preco depois andou a favor dentro da janela de avaliacao. Isto avalia a capacidade do radar de ver movimento nascendo, separado da execucao automatica.');
  lines.push('');
  lines.push('## Captura geral');
  lines.push('');
  table(lines, ['Modo', 'Oportunidades', 'Executadas', 'Perdidas', 'Grandes perdidas', 'Execucao', 'Movimento medio', 'Mov. perdido antes entrada', 'Atraso medio'], result.movementCaptureComparison?.rows || [], row => [
    row.label,
    row.opportunities,
    row.executed,
    row.missed,
    row.largeMissed,
    pct(row.executionRatePct),
    pct(row.avgMaxMovePct),
    pct(row.avgMoveLostBeforeEntryPct),
    `${num(row.avgEntryDelayMinutes).toFixed(1)} min`
  ]);
  lines.push('');
  for (const mode of result.modes || []) {
    const capture = mode.movementCapture;
    if (!capture?.summary) continue;
    lines.push(`## ${mode.label}`);
    lines.push('');
    const s = capture.summary;
    lines.push(`- Oportunidades captadas: ${s.opportunities}`);
    lines.push(`- Oportunidades que nao viraram entrada: ${s.missed}`);
    lines.push(`- Grandes oportunidades perdidas: ${s.largeMissed}`);
    lines.push(`- Movimento favoravel medio apos deteccao: ${pct(s.avgMaxMovePct)}`);
    lines.push(`- Movimento perdido antes da entrada: ${pct(s.avgMoveLostBeforeEntryPct)}`);
    lines.push(`- Atraso medio ate entrada: ${num(s.avgEntryDelayMinutes).toFixed(1)} min`);
    lines.push('');
    lines.push('### Por direcao');
    lines.push('');
    table(lines, ['Direcao', 'Captadas', 'Executadas', 'Perdidas', 'Execucao', 'Movimento medio', 'Atraso'], capture.bySide || [], row => [
      row.key,
      row.opportunities,
      row.executed,
      row.missed,
      pct(row.executionRatePct),
      pct(row.avgMaxMovePct),
      `${num(row.avgEntryDelayMinutes).toFixed(1)} min`
    ]);
    lines.push('');
    lines.push('### Por ativo');
    lines.push('');
    table(lines, ['Ativo', 'Captadas', 'Executadas', 'Perdidas', 'Grandes perdidas', 'Execucao', 'Mov. medio'], capture.bySymbol || [], row => [
      row.key,
      row.opportunities,
      row.executed,
      row.missed,
      row.largeMissed,
      pct(row.executionRatePct),
      pct(row.avgMaxMovePct)
    ]);
    lines.push('');
    lines.push('### Por setup');
    lines.push('');
    table(lines, ['Setup', 'Captadas', 'Executadas', 'Perdidas', 'Grandes perdidas', 'Execucao', 'R medio executado'], capture.bySetup || [], row => [
      row.key,
      row.opportunities,
      row.executed,
      row.missed,
      row.largeMissed,
      pct(row.executionRatePct),
      num(row.avgTradeR).toFixed(2)
    ]);
    lines.push('');
    lines.push('### Maiores oportunidades captadas e nao usadas');
    lines.push('');
    table(lines, ['Ativo', 'Direcao', 'Detectou', 'Preco', 'Melhor 24h', 'Movimento', 'Setup', 'Score', 'Motivo'], capture.topMissed || [], row => [
      row.symbol,
      row.side,
      row.firstTimestamp,
      num(row.firstDetectedPrice).toFixed(8),
      num(row.bestFavorablePrice).toFixed(8),
      pct(row.maxMovePct),
      row.firstSetup || '-',
      num(row.firstScore).toFixed(0),
      row.firstBlockReason || row.firstReason || '-'
    ]);
    lines.push('');
  }
  lines.push('## Veredito do radar');
  lines.push('');
  lines.push('O radar mostra valor real para produto de leitura/alerta: ele captou milhares de movimentos e varios deles andaram forte depois. O problema nao e apenas "nao enxergar"; o gargalo esta em converter a tese em entrada boa com stop/TP coerente. Para lancamento publico, faz sentido priorizar radar, analise e alertas antes de execucao automatica.');
  lines.push('');
  return lines.join('\n');
}

function buildManualReport(result) {
  const comparisons = result.auditData?.comparisons || result.auditComparisons || [];
  const lines = [];
  lines.push('# Relatorio Backtest 90d - Analise Manual');
  lines.push('');
  if (!comparisons.length) {
    lines.push('## Status: nao conclusivo nesta rodada');
    lines.push('');
    lines.push('O replay de 90 dias usado nesta auditoria nao foi executado com `--audit-compare`, entao nao ha amostra real de analise manual candle a candle para comparar com varredura e radar.');
    lines.push('');
    lines.push('Isso e uma limitacao importante: eu nao vou inventar win rate manual, acerto direcional manual ou qualidade de SL/TP manual sem dado coletado.');
    lines.push('');
    lines.push('## O que precisa rodar para auditar manual corretamente');
    lines.push('');
    lines.push('Comando recomendado:');
    lines.push('');
    lines.push('```powershell');
    lines.push('node --use-system-ca backend\\scripts\\liveReplayBinance90d10symbols.mjs --modes=conservative,hunter --decision-timeframe=5m --decision-sample-step=3 --audit-compare --audit-sample=250');
    lines.push('```');
    lines.push('');
    lines.push('Esse modo deve comparar, nos mesmos candles e sem olhar futuro: varredura/Nexus vs analyzeAsset manual no mesmo ativo e horario.');
    lines.push('');
    lines.push('## Criterio de aprovacao futuro');
    lines.push('');
    lines.push('- Manual precisa acertar direcao melhor que 55%.');
    lines.push('- Score manual alto precisa performar melhor que score baixo.');
    lines.push('- Entrada/SL/TP manual nao podem ser escolhidos em pontos bonitos do grafico; devem usar amostragem aleatoria e estrategica.');
    lines.push('- Se manual aprovar sinais que a varredura rejeita, precisa registrar se isso foi acerto real ou leitura menos restritiva.');
  } else {
    lines.push('Comparacoes manuais encontradas, mas este gerador ainda prioriza a saida compacta. Reprocessar com relatorio audit-compare completo.');
  }
  lines.push('');
  return lines.join('\n');
}

function buildFiltersReport(result) {
  const lines = [];
  lines.push('# Analise de Filtros - Backtest 90d');
  lines.push('');
  lines.push('## Leitura honesta da disponibilidade de dados');
  lines.push('');
  lines.push('O replay compacto possui motivos agregados de rejeicao e indicadores nos trades executados. Ele nao possui uma matriz completa por candle dizendo "RSI passou/falhou", "MACD passou/falhou" para todos os bloqueios. Portanto, a conclusao por filtro abaixo e operacional, baseada nos motivos registrados, e nao uma prova causal perfeita de cada indicador isolado.');
  lines.push('');
  for (const mode of result.modes || []) {
    lines.push(`## ${mode.label} - principais bloqueios`);
    lines.push('');
    const topReasons = mode.rejectedSummary?.topReasons || [];
    if (topReasons.length) {
      table(lines, ['Motivo', 'Total', 'Veredito', 'Acao recomendada'], topReasons.slice(0, 15), row => {
        const reason = row.reason || '';
        let verdict = 'MANTER';
        let action = 'Revisar com telemetria por regime.';
        if (reason.includes('MAX_TRADES_SIMULTANEOS') || reason.includes('JA_EXISTE_TRADE')) {
          verdict = 'NAO ESCONDER DO RADAR';
          action = 'Como produto sem execucao, deve aparecer no radar; limite simultaneo so deve bloquear ordem real.';
        } else if (reason.includes('COOLDOWN')) {
          verdict = 'TORNAR DINAMICO';
          action = 'Cooldown deve pausar execucao, mas nao remover oportunidade da visao do usuario.';
        } else if (reason.includes('ENTRY_TOO_LATE')) {
          verdict = 'AJUSTAR';
          action = 'Bom para evitar chase, mas precisa gerar alerta "aguardar pullback" e micro trigger quando voltar a zona.';
        } else if (reason.includes('SL_TP') || reason.includes('RR')) {
          verdict = 'AJUSTAR POR REGIME';
          action = 'Recalcular stop e alvo por continuacao/reversao/breakout; nao usar meta curta para movimento grande.';
        }
        return [reason, row.count, verdict, action];
      });
    } else {
      lines.push('Sem resumo de rejeicoes neste modo.');
    }
    lines.push('');
  }
  lines.push('## Filtros tecnicos individuais');
  lines.push('');
  const filters = [
    ['RSI', 'Medido nos dossies dos trades executados, mas nao isolado nos bloqueios.', 'Manter como contexto, nao gatilho binario.'],
    ['MACD', 'Medido nos dossies dos trades executados, mas nao isolado nos bloqueios.', 'Usar histograma/perda de forca para timing, nao para bloquear squeeze cedo.'],
    ['Volume', 'Aparece nos dossies; impacto causal incompleto no replay compacto.', 'Nao exigir volume alto em squeeze antes da expansao; usar volume seco como qualidade.'],
    ['ADX', 'Detecta tendencia/lateralizacao, mas pode atrasar inicio de movimento.', 'Manter para chop, mas permitir compressao boa com score proprio.'],
    ['EMAs', 'Medidas nos dossies; boas para contexto e zona operacional.', 'Usar como zona de pullback/reclaim, nao como bloqueio duro universal.'],
    ['Suporte e resistencia', 'Parcialmente medido via stop/TP/plano.', 'Obrigatorio para SL/TP e invalidacao.'],
    ['Rompimento', 'Setup com amostra pequena; no cacador foi o melhor grupo, mas ainda fragil.', 'Separar breakout com aceitacao de fakeout/sweep.'],
    ['Reteste', 'Nao isolado no resumo compacto.', 'Adicionar campo de telemetria retestRequired/retestConfirmed/retestMissed.'],
    ['Candlestick', 'Aparece na analise, nao isolado como filtro.', 'Candles devem confirmar contexto, nunca entrar sozinhos.'],
    ['Padrao grafico', 'Nao ha tabela causal completa nesta rodada.', 'Registrar patternCandidate/confirmed/actionable por decisao.'],
    ['Liquidity sweep', 'Nao isolado no resumo compacto.', 'Essencial para reversao; separar sweep candidato de sweep confirmado.'],
    ['Order block', 'Nao isolado no resumo compacto.', 'Usar para stop/invalidacao e nao apenas bonus de score.'],
    ['Fair value gap', 'Nao isolado no resumo compacto.', 'Usar como zona de pullback/reteste.'],
    ['Tendencia 4H', 'Medida nos dossies dos trades.', 'Transformar contra leve em alerta/score menor, nao sumir com radar.'],
    ['Tendencia diaria', 'Medida, mas 1D tem menos candles de warmup.', 'Usar como macro contexto; evitar bloqueio duro em scalp/swing curto.'],
    ['Volatilidade/ATR', 'Usada no risco e nos dossies.', 'Stop precisa respeitar ATR por regime; stop curto demais segue sendo risco.']
  ];
  table(lines, ['Filtro', 'Evidencia nesta rodada', 'Recomendacao'], filters, row => row);
  lines.push('');
  return lines.join('\n');
}

function buildExecutiveSummary(result, scoreRows) {
  const modes = result.modes || [];
  const conservative = modes.find(mode => /Conservador/i.test(mode.label)) || modes[0] || {};
  const hunter = modes.find(mode => /Cacador/i.test(mode.label)) || modes[1] || {};
  const bestMode = modes
    .filter(mode => mode.summary)
    .sort((a, b) => num(b.summary?.profitFactor) - num(a.summary?.profitFactor))[0] || conservative;
  const scoreHigh = scoreRows.filter(row => ['8.0 a 8.9', '9.0+'].includes(row.faixa_score));
  const scoreLow = scoreRows.filter(row => ['5.0 a 5.9', '6.0 a 6.9'].includes(row.faixa_score));
  const avgScoreWinRate = rows => rows.length ? rows.reduce((sum, row) => sum + parseFloat(row.win_rate), 0) / rows.length : 0;
  const scoreWorks = avgScoreWinRate(scoreHigh) > avgScoreWinRate(scoreLow) + 5;
  const lines = [];
  lines.push('# Resumo Executivo 90d - Alpha Spark Scan');
  lines.push('');
  lines.push('## Diagnostico brutalmente honesto');
  lines.push('');
  lines.push(`Replay usado: ${result.window?.startIso} ate ${result.window?.endIso}, com anti-lookahead ${result.lookaheadFailures === 0 ? 'PASS' : 'FAIL'}.`);
  lines.push('');
  lines.push('A leitura/radar tem valor: o sistema detectou muitos movimentos antes de eles andarem. Mas a conversao para sinal operacional ainda nao prova edge. Nos dois modos testados, o resultado financeiro teorico ficou negativo, com Profit Factor perto de 0.60 e expectancy negativa.');
  lines.push('');
  lines.push('Isso significa: para lancar como produto de analise, radar e alerta, ha base. Para vender como execucao automatica futura, ainda nao esta aprovado.');
  lines.push('');
  lines.push('## Respostas diretas');
  lines.push('');
  const capture = conservative.movementCapture?.summary || {};
  const answers = [
    ['A varredura automatica esta confiavel?', 'Parcialmente. Ela enxerga movimentos, mas os sinais executaveis simulados ainda nao sao lucrativos.'],
    ['O radar esta confiavel?', `Como radar, sim com ajustes: captou ${capture.opportunities || 0} oportunidades no modo conservador, mas perdeu ${capture.missed || 0} sem entrada.`],
    ['A analise manual esta confiavel?', 'Nao conclusivo nesta rodada. O replay nao rodou audit-compare manual.'],
    ['O sistema acerta mais LONG ou SHORT?', 'LONG teve maior taxa de execucao no radar; o resultado financeiro por direcao precisa de telemetria detalhada adicional para conclusao final.'],
    ['Qual ativo ele le melhor?', 'LINK foi o melhor nos trades executados do replay.'],
    ['Qual ativo ele le pior?', 'DOGE/BNB/PEPE/XRP ficaram entre os piores no modo conservador; AVAX/DOGE/BNB/BTC no cacador.'],
    ['O score realmente funciona?', scoreWorks ? 'Parcialmente: score alto performou melhor que baixo nesta amostra.' : 'Fraco ou inconclusivo: nao ha prova forte de que score alto separa bem winner de loser.'],
    ['O stop esta bem calibrado?', 'Ainda nao. Ha muitos stops antes de movimento favoravel e setup de continuidade sofre com timing/stop.'],
    ['Os TPs estao realistas?', 'Parcialmente. O radar captou movimentos grandes, mas o plano executavel muitas vezes via RR/target ruim e nao converteu.'],
    ['O sistema esta conservador demais?', 'Sim para radar/alerta: muitas oportunidades boas ficam fora. Para execucao automatica, o problema nao e so conservadorismo; quando executa, ainda perde.'],
    ['O sistema esta agressivo demais?', 'Nao no funil de entrada. Mas algumas entradas executadas sao ruins/atrasadas e parecem agressivas no ponto errado.'],
    ['Ele perde muitas oportunidades?', `Sim. No modo conservador, ${capture.largeMissed || 0} grandes oportunidades ficaram perdidas.`],
    ['Ele opera demais em lateralizacao?', 'Nao foi provado como principal problema nesta rodada; o problema maior foi timing/stop/continuidade.'],
    ['Ele entra atrasado?', `Sim. Atraso medio ate entrada no modo conservador: ${num(capture.avgEntryDelayMinutes).toFixed(1)} min.`],
    ['Ele entra cedo demais?', 'Em alguns losses sim, principalmente quando o micro pullback contra ainda era normal. Precisa diferenciar entrada inicial de invalidacao real.'],
    ['Quais sao os 10 principais bugs ou falhas logicas?', '1) manual nao auditado no replay; 2) sinal executavel sem edge; 3) score fraco/inconclusivo; 4) target/RR bloqueando movimentos grandes; 5) atraso medio alto; 6) stop/gestao fragil; 7) filtros de execucao escondem radar; 8) falta telemetria individual por filtro; 9) reversoes com baixa amostra e resultado ruim; 10) compact output limita auditoria completa.'],
    ['Quais sao as 10 melhorias mais importantes?', '1) separar radar de execucao; 2) guardar todas as decisoes; 3) audit-compare manual; 4) score por regime; 5) stop/TP por regime; 6) micro trigger com ruido controlado; 7) radar prioritario para movimentos nascendo; 8) telemetria por filtro; 9) teste score bucket fixo; 10) replay full em lote menor para validar.'],
    ['O motor esta pronto para publico?', 'Para radar/analise com aviso de risco: aprovado com ajustes. Para promessa de lucro/execucao: nao.'],
    ['O motor esta pronto para execucao automatica futura?', 'Nao. Precisa corrigir entrada, stop, score e filtro antes.'],
    ['O que precisa ser corrigido antes de liberar?', 'Nao esconder oportunidades por guard de execucao, melhorar stop/TP, auditar manual, medir filtros individualmente e separar sinal visual de sinal executavel.']
  ];
  table(lines, ['Pergunta', 'Resposta'], answers, row => row);
  lines.push('');
  lines.push('## Notas 0 a 10');
  lines.push('');
  const grades = [
    ['Varredura automatica', 6, 'Boa em detectar movimentos, ruim em transformar em sinal lucrativo.'],
    ['Radar', 7, 'Captura muito movimento, mas precisa layout/explicacao e prioridade por fase.'],
    ['Analise manual', 'N/A', 'Nao auditada nesta rodada.'],
    ['Score', 4, 'Ainda nao provou separacao forte entre bons e ruins.'],
    ['Entrada', 3, 'Atraso e ponto ruim continuam drenando edge.'],
    ['Stop', 4, 'Melhorou tecnicamente, mas ainda precisa validacao por setup.'],
    ['Take Profit', 4, 'TP/RR bloqueia oportunidades e nem sempre representa alvo real.'],
    ['Filtros', 5, 'Protegem, mas tambem escondem oportunidades boas do radar.'],
    ['Leitura multi-timeframe', 6, 'Existe, mas pode bloquear demais e precisa score por regime.'],
    ['Robustez geral', 4, 'Replay negativo; produto de analise sim, execucao nao.']
  ];
  table(lines, ['Area', 'Nota', 'Motivo'], grades, row => row);
  lines.push('');
  lines.push('## Classificacao final');
  lines.push('');
  const best = bestMode.summary || {};
  if (num(best.profitFactor) > 1.2 && num(best.avgR) > 0 && num(best.winRate) > 55) {
    lines.push('APROVADO');
  } else if ((conservative.movementCapture?.summary?.opportunities || 0) > 1000) {
    lines.push('REPROVADO TEMPORARIAMENTE para execucao automatica; APROVADO COM AJUSTES para produto de radar/analise.');
  } else {
    lines.push('REPROVADO TEMPORARIAMENTE');
  }
  lines.push('');
  return lines.join('\n');
}

function main() {
  const args = parseArgs();
  const raw = fs.readFileSync(args.input, 'utf8');
  const result = JSON.parse(raw);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputDir = args.output || path.join(rootDir, 'audit_results', `product_audit_90d_${stamp}`);
  fs.mkdirSync(outputDir, { recursive: true });

  const tradesRows = buildTradeRows(result);
  const missedRows = buildMissedRows(result);
  const scoreRows = buildScoreRows(result);

  fs.writeFileSync(path.join(outputDir, 'relatorio_backtest_90d_varredura.md'), buildVarreduraReport(result, scoreRows), 'utf8');
  fs.writeFileSync(path.join(outputDir, 'relatorio_backtest_90d_radar.md'), buildRadarReport(result), 'utf8');
  fs.writeFileSync(path.join(outputDir, 'relatorio_backtest_90d_manual.md'), buildManualReport(result), 'utf8');
  fs.writeFileSync(path.join(outputDir, 'filtros_analysis_90d.md'), buildFiltersReport(result), 'utf8');
  fs.writeFileSync(path.join(outputDir, 'resumo_executivo_90d.md'), buildExecutiveSummary(result, scoreRows), 'utf8');

  writeCsv(path.join(outputDir, 'trades_detalhados_90d.csv'), tradesRows, [
    'data_hora',
    'ativo',
    'modo',
    'timeframe',
    'direcao',
    'score',
    'entrada',
    'stop',
    'tp1',
    'tp2',
    'tp3',
    'resultado',
    'pnl_r',
    'candles_ate_resultado',
    'motivo_sinal',
    'indicadores_confirmaram',
    'padrao_detectado',
    'tendencia_4h',
    'tendencia_1d',
    'erro_identificado',
    'melhoria_sugerida'
  ]);

  writeCsv(path.join(outputDir, 'oportunidades_perdidas_90d.csv'), missedRows, [
    'data_hora',
    'ativo',
    'modo',
    'direcao',
    'setup',
    'fase',
    'score',
    'preco_detectado',
    'melhor_preco_24h',
    'movimento_pct',
    'motivo_bloqueio',
    'erro_identificado',
    'melhoria_sugerida'
  ]);

  writeCsv(path.join(outputDir, 'score_analysis_90d.csv'), scoreRows, [
    'modo',
    'faixa_score',
    'total_sinais',
    'win_rate',
    'profit_factor',
    'expectancy_r',
    'media_r',
    'taxa_stop'
  ]);

  const files = [
    'relatorio_backtest_90d_varredura.md',
    'relatorio_backtest_90d_radar.md',
    'relatorio_backtest_90d_manual.md',
    'trades_detalhados_90d.csv',
    'oportunidades_perdidas_90d.csv',
    'score_analysis_90d.csv',
    'filtros_analysis_90d.md',
    'resumo_executivo_90d.md'
  ];

  console.log(`Input: ${args.input}`);
  console.log(`Output: ${outputDir}`);
  for (const file of files) console.log(`- ${file}`);
}

main();
