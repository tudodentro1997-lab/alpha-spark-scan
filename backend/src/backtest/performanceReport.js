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

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function summarizeTrades(trades = [], equityCurve = [], initialCapital = 100) {
  const wins = trades.filter(trade => num(trade.netPnl) > 0);
  const losses = trades.filter(trade => num(trade.netPnl) < 0);
  const be = trades.length - wins.length - losses.length;
  const grossProfit = wins.reduce((sum, trade) => sum + num(trade.netPnl), 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + num(trade.netPnl), 0));
  const pnl = trades.reduce((sum, trade) => sum + num(trade.netPnl), 0);
  const finalCapital = equityCurve.length ? equityCurve[equityCurve.length - 1].equity : initialCapital + pnl;
  const maxDrawdown = calcMaxDrawdown(equityCurve, initialCapital);
  return {
    initialCapital,
    finalCapital,
    netPnl: finalCapital - initialCapital,
    netPnlFromTrades: pnl,
    returnPct: initialCapital > 0 ? ((finalCapital - initialCapital) / initialCapital) * 100 : 0,
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakEven: be,
    winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0,
    expectancy: trades.length ? pnl / trades.length : 0,
    maxDrawdownPct: maxDrawdown,
    avgWin: wins.length ? grossProfit / wins.length : 0,
    avgLoss: losses.length ? grossLoss / losses.length : 0,
    avgR: trades.length ? trades.reduce((sum, trade) => sum + num(trade.resultR), 0) / trades.length : 0,
    bestStreak: calcStreak(trades, trade => num(trade.netPnl) > 0),
    worstStreak: calcStreak(trades, trade => num(trade.netPnl) < 0)
  };
}

export function summarizeByKey(trades = [], keyFn) {
  return [...groupBy(trades, keyFn).entries()].map(([key, grouped]) => {
    const summary = summarizeTrades(grouped, [], 0);
    const bestSetup = bestWorstSetup(grouped, 'best');
    const worstSetup = bestWorstSetup(grouped, 'worst');
    return {
      key,
      trades: summary.trades,
      wins: summary.wins,
      losses: summary.losses,
      winRate: summary.winRate,
      profitFactor: summary.profitFactor,
      pnl: grouped.reduce((sum, trade) => sum + num(trade.netPnl), 0),
      bestSetup,
      worstSetup
    };
  }).sort((a, b) => b.pnl - a.pnl);
}

export function buildMarkdownReport(result = {}) {
  const lines = [];
  lines.push(`# Live Replay Binance 30d - Alpha Spark / Nexus`);
  lines.push('');
  lines.push(`Janela testada: ${result.window?.startIso} ate ${result.window?.endIso}`);
  lines.push(`Regra anti-lookahead: ${result.lookaheadFailures === 0 ? 'PASS' : 'FAIL'} (${result.lookaheadFailures || 0} falhas)`);
  if (result.analysisHistoryPolicy?.closedCandlesVisibleToEngine) {
    const visible = Object.entries(result.analysisHistoryPolicy.closedCandlesVisibleToEngine)
      .map(([timeframe, limit]) => `${timeframe}=${limit}`)
      .join(', ');
    lines.push(`Historico visivel por decisao: mesma janela da varredura real (${visible} candles fechados).`);
  }
  lines.push('');
  lines.push(`## Comparacao de modos`);
  lines.push('');
  lines.push(`| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |`);
  lines.push(`| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |`);
  for (const mode of result.modes || []) {
    const s = mode.summary;
    const pf = Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : 'INF';
    lines.push(`| ${mode.label} | ${s.trades} | ${pct(s.winRate)} | ${pf} | ${money(s.finalCapital)} | ${pct(s.maxDrawdownPct)} | ${mode.observation || ''} |`);
  }
  lines.push('');

  for (const mode of result.modes || []) {
    lines.push(`## Resultado geral - ${mode.label}`);
    lines.push('');
    addSummary(lines, mode.summary, mode.costs);
    lines.push('');
    lines.push(`### Resultado por moeda`);
    lines.push('');
    lines.push(`| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |`);
    lines.push(`| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |`);
    for (const row of mode.bySymbol || []) {
      const pf = Number.isFinite(row.profitFactor) ? row.profitFactor.toFixed(2) : 'INF';
      lines.push(`| ${row.key} | ${row.trades} | ${row.wins} | ${row.losses} | ${pct(row.winRate)} | ${pf} | ${money(row.pnl)} | ${row.bestSetup || '-'} | ${row.worstSetup || '-'} |`);
    }
    lines.push('');
    lines.push(`### Resultado por setup`);
    lines.push('');
    lines.push(`| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |`);
    lines.push(`| ----- | -----: | -------: | ------------: | --: | ---------- |`);
    for (const row of mode.bySetup || []) {
      const pf = Number.isFinite(row.profitFactor) ? row.profitFactor.toFixed(2) : 'INF';
      lines.push(`| ${row.key} | ${row.trades} | ${pct(row.winRate)} | ${pf} | ${money(row.pnl)} | ${setupObservation(row.key, row)} |`);
    }
    lines.push('');
    lines.push(`### Rejeicoes`);
    lines.push('');
    const missed = (mode.rejected || []).filter(item => item.wasCorrectBlock === false).length;
    const correct = (mode.rejected || []).filter(item => item.wasCorrectBlock === true).length;
    const unresolved = (mode.rejected || []).filter(item => item.wasCorrectBlock == null).length;
    const missedEpisodes = countBlockedOpportunityEpisodes(mode.rejected || []);
    lines.push(`Rejeicoes registradas: ${(mode.rejected || []).length}. Bloqueios corretos: ${correct}. Sinais bloqueados que depois tocaram +1R: ${missed} (contagem por candle). Episodios perdidos aproximados: ${missedEpisodes} (mesmo ativo/direcao agrupado em ate 1h). Sem candles suficientes para avaliar: ${unresolved}.`);
    lines.push('');
  }
  lines.push(`## Veredito`);
  lines.push('');
  lines.push(result.verdict || 'Veredito indisponivel.');
  lines.push('');
  return lines.join('\n');
}

function countBlockedOpportunityEpisodes(rejected = []) {
  const profitableBlocks = rejected
    .filter(item => item.wasCorrectBlock === false)
    .sort((a, b) => num(a.timestampMs) - num(b.timestampMs));
  const latestByRoute = new Map();
  let episodes = 0;
  for (const item of profitableBlocks) {
    const key = `${item.symbol || ''}|${item.sideCandidate || ''}`;
    const timestamp = num(item.timestampMs);
    const lastTimestamp = latestByRoute.get(key);
    if (!Number.isFinite(lastTimestamp) || timestamp - lastTimestamp > 60 * 60 * 1000) {
      episodes += 1;
    }
    latestByRoute.set(key, timestamp);
  }
  return episodes;
}

function addSummary(lines, summary, costs = {}) {
  const pf = Number.isFinite(summary.profitFactor) ? summary.profitFactor.toFixed(2) : 'INF';
  lines.push(`- Capital inicial: ${money(summary.initialCapital)}`);
  lines.push(`- Capital final: ${money(summary.finalCapital)}`);
  lines.push(`- Lucro/prejuizo liquido: ${money(summary.netPnl)} (${pct(summary.returnPct)})`);
  lines.push(`- Total de trades: ${summary.trades}`);
  lines.push(`- Wins/Losses/BE: ${summary.wins}/${summary.losses}/${summary.breakEven}`);
  lines.push(`- Win rate: ${pct(summary.winRate)}`);
  lines.push(`- Profit factor: ${pf}`);
  lines.push(`- Expectancy: ${money(summary.expectancy)} por trade`);
  lines.push(`- Max drawdown: ${pct(summary.maxDrawdownPct)}`);
  lines.push(`- RR medio: ${num(summary.avgR).toFixed(2)}R`);
  lines.push(`- Taxas pagas: ${money(costs.fees)}`);
  lines.push(`- Slippage estimado: ${money(costs.slippage)}`);
}

function calcMaxDrawdown(equityCurve = [], initialCapital = 100) {
  let peak = initialCapital;
  let maxDd = 0;
  for (const point of equityCurve) {
    const equity = num(point.equity, peak);
    peak = Math.max(peak, equity);
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - equity) / peak) * 100);
  }
  return maxDd;
}

function calcStreak(trades = [], predicate) {
  let best = 0;
  let current = 0;
  for (const trade of trades) {
    if (predicate(trade)) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
}

function bestWorstSetup(trades = [], mode) {
  const rows = summarizeBySetupInternal(trades);
  if (!rows.length) return '';
  rows.sort((a, b) => mode === 'best' ? b.pnl - a.pnl : a.pnl - b.pnl);
  return rows[0].key;
}

function summarizeBySetupInternal(trades = []) {
  return [...groupBy(trades, trade => trade.setup || 'UNKNOWN').entries()]
    .map(([key, grouped]) => ({ key, pnl: grouped.reduce((sum, trade) => sum + num(trade.netPnl), 0) }));
}

function setupObservation(setup, row) {
  if (row.trades < 3) return 'Amostra pequena.';
  if (row.profitFactor >= 1.4 && row.winRate >= 45) return 'Edge promissor.';
  if (row.profitFactor < 1) return 'Destruiu edge.';
  return 'Neutro/misto.';
}
