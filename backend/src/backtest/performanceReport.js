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

export const MIN_VALIDATED_SAMPLE = 100;

export function getValidationStatus(closedTrades = 0, hasOutOfSampleValidation = false) {
  const sample = Math.max(0, Number(closedTrades) || 0);
  if (sample < MIN_VALIDATED_SAMPLE) return 'INSUFFICIENT_SAMPLE';
  if (sample < 300 || !hasOutOfSampleValidation) return 'EXPERIMENTAL';
  return 'VALIDATED';
}

export function getReplayEvidenceVerdict(summary = {}, label = 'modo selecionado') {
  const trades = Math.max(0, Number(summary.trades) || 0);
  if (trades < MIN_VALIDATED_SAMPLE) {
    return `INSUFFICIENT_SAMPLE: ${label} fechou ${trades}/${MIN_VALIDATED_SAMPLE} trades. O resultado serve apenas como diagnostico e nao prova edge.`;
  }
  return null;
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
    maxRealizedDrawdownPct: calcMaxDrawdown(equityCurve.map(point => ({ ...point, equity: point.realizedEquity ?? point.equity })), initialCapital),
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
  lines.push(`# Live Replay Binance 30d - Nexus`);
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

  if (result.productionComparison) {
    lines.push(`## Replay vs Logs reais do Nexus`);
    lines.push('');
    if (result.productionComparison.available) {
      lines.push(`Fonte: ${result.productionComparison.filePath}`);
      lines.push(`Registros reais carregados: ${result.productionComparison.productionRecords}`);
      lines.push(`Registros reais dentro da janela: ${result.productionComparison.productionRecordsInWindow}`);
      lines.push(`Tolerancia de casamento: ${Math.round((result.productionComparison.toleranceMs || 0) / 60000)} min`);
      lines.push('');
      lines.push(`| Modo | Trades no replay | Encontrados nos logs | Match | Lado divergente | Replay sem log real | Logs reais sem replay |`);
      lines.push(`| ---- | ----------------: | -------------------: | ----: | --------------: | ------------------: | -------------------: |`);
      for (const row of result.productionComparison.modes || []) {
        lines.push(`| ${row.label} | ${row.replayTrades} | ${row.matched} | ${pct(row.matchPct)} | ${row.sideMismatches} | ${row.missingFromProduction} | ${row.productionOnly} |`);
      }
    } else {
      lines.push(`Comparacao indisponivel: ${result.productionComparison.reason || 'sem journal real'}.`);
      lines.push(`Caminho esperado: ${result.productionComparison.filePath || 'backend/data/signal_journal.json'}`);
    }
    lines.push('');
  }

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

  if (result.movementCaptureComparison?.rows?.length) {
    lines.push(`## Captura do movimento - antes vs depois`);
    lines.push('');
    lines.push(`Mede oportunidades em que o preco andou a favor depois da deteccao. A leitura principal aqui e: quantas oportunidades vivas foram executadas, quantas ficaram perdidas e quanto do movimento ja tinha sido perdido antes da entrada.`);
    lines.push('');
    lines.push(`| Modo | Oportunidades | Executadas | Perdidas | Grandes perdidas | Execucao | Movimento medio | Captura media | Movimento perdido antes da entrada | Atraso medio |`);
    lines.push(`| ---- | ------------: | ---------: | -------: | ---------------: | -------: | --------------: | ------------: | -------------------------------: | -----------: |`);
    for (const row of result.movementCaptureComparison.rows) {
      lines.push(`| ${row.label} | ${row.opportunities} | ${row.executed} | ${row.missed} | ${row.largeMissed} | ${pct(row.executionRatePct)} | ${pct(row.avgMaxMovePct)} | ${pct(row.avgCapturedMovePct)} | ${pct(row.avgMoveLostBeforeEntryPct)} | ${num(row.avgEntryDelayMinutes).toFixed(1)} min |`);
    }
    lines.push('');
  }

  for (const mode of result.modes || []) {
    lines.push(`## Resultado geral - ${mode.label}`);
    lines.push('');
    addSummary(lines, mode.summary, mode.costs);
    addOrderMetrics(lines, mode.orderMetrics);
    if (mode.auditTrailSummary) {
      lines.push('');
      lines.push(`### Auditoria de replay`);
      lines.push('');
      lines.push(`- Dossies auditaveis gerados: ${mode.auditTrailSummary.auditRecords}`);
      lines.push(`- Falhas anti-lookahead nos dossies: ${mode.auditTrailSummary.lookaheadFails}`);
      const warnings = Object.entries(mode.auditTrailSummary.warningCounts || {})
        .map(([key, count]) => `${key} (${count})`)
        .join('; ');
      lines.push(`- Alertas de integridade dos candles: ${warnings || 'nenhum'}`);
      if ((mode.auditTrailSummary.sampleProofHashes || []).length) {
        lines.push(`- Amostras de proofHash: ${mode.auditTrailSummary.sampleProofHashes.slice(0, 5).join(', ')}`);
      }
    }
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
    const rejectedSummary = mode.rejectedSummary;
    if (rejectedSummary) {
      lines.push(`Rejeicoes registradas: ${rejectedSummary.total}. Bloqueios corretos: ${rejectedSummary.correct}. Sinais bloqueados que depois tocaram +1R: ${rejectedSummary.missed} (contagem por candle). Episodios perdidos aproximados: ${rejectedSummary.missedEpisodes} (mesmo ativo/direcao agrupado em ate 1h). Sem candles suficientes para avaliar: ${rejectedSummary.unresolved}.`);
      if ((rejectedSummary.topReasons || []).length) {
        lines.push('');
        lines.push(`Principais motivos de rejeicao: ${rejectedSummary.topReasons.slice(0, 5).map(item => `${item.reason} (${item.count})`).join('; ')}.`);
      }
    } else {
      const missed = (mode.rejected || []).filter(item => item.wasCorrectBlock === false).length;
      const correct = (mode.rejected || []).filter(item => item.wasCorrectBlock === true).length;
      const unresolved = (mode.rejected || []).filter(item => item.wasCorrectBlock == null).length;
      const missedEpisodes = countBlockedOpportunityEpisodes(mode.rejected || []);
      lines.push(`Rejeicoes registradas: ${(mode.rejected || []).length}. Bloqueios corretos: ${correct}. Sinais bloqueados que depois tocaram +1R: ${missed} (contagem por candle). Episodios perdidos aproximados: ${missedEpisodes} (mesmo ativo/direcao agrupado em ate 1h). Sem candles suficientes para avaliar: ${unresolved}.`);
    }
    lines.push('');
    addMovementCaptureSection(lines, mode);
  }
  lines.push(`## Veredito`);
  lines.push('');
  lines.push(result.verdict || 'Veredito indisponivel.');
  lines.push('');
  return lines.join('\n');
}

function addMovementCaptureSection(lines, mode = {}) {
  const capture = mode.movementCapture;
  if (!capture?.summary) return;
  const s = capture.summary;
  lines.push(`### Captura do movimento - ${mode.label}`);
  lines.push('');
  lines.push(`- Oportunidades com movimento favoravel relevante: ${s.opportunities}`);
  lines.push(`- Executadas: ${s.executed} (${pct(s.executionRatePct)})`);
  lines.push(`- Perdidas sem entrada: ${s.missed}`);
  lines.push(`- Grandes oportunidades perdidas: ${s.largeMissed}`);
  lines.push(`- Movimento favoravel medio apos deteccao: ${pct(s.avgMaxMovePct)}`);
  lines.push(`- Captura media do movimento quando entrou: ${pct(s.avgCapturedMovePct)}`);
  lines.push(`- Movimento perdido antes da entrada: ${pct(s.avgMoveLostBeforeEntryPct)}`);
  lines.push(`- Atraso medio ate entrada: ${num(s.avgEntryDelayMinutes).toFixed(1)} min`);
  if ((capture.topMissed || []).length) {
    lines.push('');
    lines.push(`Top oportunidades perdidas:`);
    lines.push('');
    lines.push(`| Ativo | Lado | Detectou em | Preco detectado | Melhor preco em 24h | Movimento | Setup | Fase |`);
    lines.push(`| ----- | ---- | ----------- | ---------------: | ------------------: | --------: | ----- | ---- |`);
    for (const row of capture.topMissed.slice(0, 10)) {
      lines.push(`| ${row.symbol} | ${row.side} | ${row.firstTimestamp} | ${num(row.firstDetectedPrice).toFixed(8)} | ${num(row.bestFavorablePrice).toFixed(8)} | ${pct(row.maxMovePct)} | ${row.firstSetup || '-'} | ${row.firstMovementPhase || '-'} |`);
    }
  }
  if ((capture.latestEntries || []).length) {
    lines.push('');
    lines.push(`Entradas mais atrasadas:`);
    lines.push('');
    lines.push(`| Ativo | Lado | Detectou | Entrou | Atraso | Movimento perdido | Captura | Resultado R |`);
    lines.push(`| ----- | ---- | -------- | ------ | -----: | ----------------: | ------: | ----------: |`);
    for (const row of capture.latestEntries.slice(0, 10)) {
      lines.push(`| ${row.symbol} | ${row.side} | ${row.firstTimestamp} | ${row.entryTimestamp || '-'} | ${num(row.entryDelayMinutes).toFixed(1)} min | ${pct(row.moveLostBeforeEntryPct)} | ${pct(row.capturedMovePct)} | ${num(row.tradeResultR).toFixed(2)} |`);
    }
  }
  lines.push('');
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

function addOrderMetrics(lines, metrics = null) {
  if (!metrics || !Number.isFinite(Number(metrics.submitted))) return;
  lines.push('');
  lines.push(`### Preenchimento de entrada`);
  lines.push('');
  lines.push(`- Ordens pendentes submetidas: ${metrics.submitted}`);
  lines.push(`- Ordens preenchidas: ${metrics.filled}`);
  lines.push(`- Taxa de preenchimento: ${metrics.fillRatePct == null ? 'N/A' : pct(metrics.fillRatePct)}`);
  lines.push(`- Expiradas sem preenchimento: ${metrics.expired}`);
  lines.push(`- Invalidadas antes do preenchimento: ${metrics.invalidatedBeforeFill}`);
  lines.push(`- Entrada/saida ambigua no mesmo candle: ${metrics.ambiguous}`);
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
  if (row.trades < MIN_VALIDATED_SAMPLE) return `Amostra insuficiente (${row.trades}/${MIN_VALIDATED_SAMPLE}).`;
  if (row.profitFactor < 1) return 'Destruiu edge.';
  return 'Experimental; exige validacao fora da amostra.';
}

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT REPORT — Nexus vs Manual Comparison & Deep Analysis
// ─────────────────────────────────────────────────────────────────────────────

export function buildAuditMarkdownReport(result = {}, auditData = {}) {
  const lines = [];
  const comparisons = auditData.comparisons || [];
  const aggregate = auditData.aggregate || {};
  const errorClassification = auditData.errorClassification || {};
  const bestModeSummary = [...(result.modes || [])]
    .sort((a, b) => num(b.summary?.finalCapital) - num(a.summary?.finalCapital))[0]?.summary || {};
  const validationStatus = getValidationStatus(
    bestModeSummary.trades,
    auditData.hasOutOfSampleValidation === true
  );

  lines.push(`# 🧠 AUDITORIA DE PODER DE ANÁLISE — Nexus`);
  lines.push('');
  lines.push(`> Gerado em ${result.generatedAt || new Date().toISOString()}`);
  lines.push(`> Validation status: **${validationStatus}** (${bestModeSummary.trades || 0} trades fechados; minimo diagnostico=${MIN_VALIDATED_SAMPLE}).`);
  lines.push(`> Janela: ${result.window?.startIso || '?'} até ${result.window?.endIso || '?'}`);
  lines.push(`> Símbolos: ${(result.symbols || []).map(s => s.symbol).join(', ')}`);
  lines.push(`> Motor: analyzeAsset() unificado v4 — ambos os modos usam o mesmo engine.`);
  lines.push('');

  // ─── Section 1: Architecture Discovery ───
  lines.push(`## 1. Descoberta Arquitetural`);
  lines.push('');
  lines.push(`**FATO CRÍTICO:** O Nexus (varredura automática) e a Leitura Manual usam **exatamente o mesmo motor** — \`analyzeAsset()\` do \`analysis/index.js\`.`);
  lines.push('');
  lines.push(`As diferenças reais são:`);
  lines.push(`- **Nexus**: \`targetTimeframe: 'multi'\`, \`skipAI: true\`, filtragem via \`rankAssets()\` e \`getEliteSignals()\``);
  lines.push(`- **Manual**: Timeframe escolhido pelo operador (ex: \`1h\`, \`4h\`), sem filtro de elite`);
  lines.push(`- **Dados live**: CVD real, orderbook, news guard disponíveis no live — proxy/ausentes no backtest`);
  lines.push('');

  // ─── Section 2: Nexus vs Manual Comparison ───
  lines.push(`## 2. Comparação Nexus (multi) vs Manual (1h)`);
  lines.push('');
  lines.push(`Total de comparações realizadas: **${aggregate.total || 0}**`);
  lines.push(`Avaliadas com candles futuros: **${aggregate.evaluated || 0}**`);
  lines.push('');
  lines.push(`| Métrica | Nexus (multi) | Manual (1h) | Vencedor |`);
  lines.push(`| ------- | ------------: | ----------: | -------- |`);
  lines.push(`| Sinais LONG/SHORT avaliados | ${aggregate.nexusDirectionalCount || 0} | ${aggregate.manualDirectionalCount || 0} | - |`);
  lines.push(`| Acertos LONG/SHORT | ${aggregate.nexusDirectionalCorrectCount || 0} (${aggregate.nexusDirectionalAccuracy || 'N/A'}%) | ${aggregate.manualDirectionalCorrectCount || 0} (${aggregate.manualDirectionalAccuracy || 'N/A'}%) | **${aggregate.winner || '?'}** |`);
  lines.push(`| NO_TRADE sem movimento de 1 ATR | ${aggregate.nexusNoTradeCorrectCount || 0}/${aggregate.nexusNoTradeCount || 0} (${aggregate.nexusNoTradeQuietRate || 'N/A'}%) | ${aggregate.manualNoTradeCorrectCount || 0}/${aggregate.manualNoTradeCount || 0} (${aggregate.manualNoTradeQuietRate || 'N/A'}%) | - |`);
  lines.push(`| Pares com LONG/SHORT dos dois lados | ${aggregate.directionalComparisonCount || 0} | - | - |`);
  lines.push(`| Concordância entre modos | ${aggregate.agreements || 0}/${aggregate.total || 0} (${aggregate.agreementPct || '0.0'}%) | - | - |`);
  lines.push(`| Divergências críticas | ${aggregate.criticalDivergences || 0} | - | - |`);
  lines.push(`| Nexus acertou e Manual errou | ${aggregate.nexusBetterCount || 0} | - | - |`);
  lines.push(`| Manual acertou e Nexus errou | - | ${aggregate.manualBetterCount || 0} | - |`);
  lines.push(`| Ambos acertaram | ${aggregate.bothCorrect || 0} | - | - |`);
  lines.push(`| Ambos erraram | ${aggregate.bothWrong || 0} | - | - |`);
  lines.push(`> Acertos LONG/SHORT possuem denominadores independentes. Quando eles diferem, o relatorio nao declara vencedor entre Nexus e Manual.`);
  lines.push('');

  // ─── Section 3: Divergence Breakdown ───
  lines.push(`## 3. Tipos de Divergência`);
  lines.push('');
  if (aggregate.divergenceTypes && Object.keys(aggregate.divergenceTypes).length > 0) {
    lines.push(`| Tipo | Ocorrências |`);
    lines.push(`| ---- | ----------: |`);
    for (const [type, count] of Object.entries(aggregate.divergenceTypes).sort((a, b) => b[1] - a[1])) {
      lines.push(`| ${type} | ${count} |`);
    }
  } else {
    lines.push(`Nenhuma divergência registrada (modos concordaram 100%).`);
  }
  lines.push('');

  // ─── Section 4: Score Correlation ───
  lines.push(`## 4. Correlação Score vs Acerto`);
  lines.push('');
  lines.push(`A pergunta: "Score alto = trade certo? Score baixo = trade errado?"`);
  lines.push('');
  const nc = aggregate.nexusScoreCorrelation || {};
  const mc = aggregate.manualScoreCorrelation || {};
  lines.push(`| Sistema | Score ≥75 WinRate | Score 50-74 WinRate | Amostras ≥75 | Amostras 50-74 |`);
  lines.push(`| ------- | ---------------: | ------------------: | -----------: | -------------: |`);
  lines.push(`| Nexus | ${nc.highScoreWinRate != null ? nc.highScoreWinRate.toFixed(1) + '%' : 'N/A'} | ${nc.lowScoreWinRate != null ? nc.lowScoreWinRate.toFixed(1) + '%' : 'N/A'} | ${nc.highScoreCount || 0} | ${nc.lowScoreCount || 0} |`);
  lines.push(`| Manual | ${mc.highScoreWinRate != null ? mc.highScoreWinRate.toFixed(1) + '%' : 'N/A'} | ${mc.lowScoreWinRate != null ? mc.lowScoreWinRate.toFixed(1) + '%' : 'N/A'} | ${mc.highScoreCount || 0} | ${mc.lowScoreCount || 0} |`);
  lines.push('');
  if (nc.highScoreWinRate != null && nc.lowScoreWinRate != null) {
    const correlation = nc.highScoreWinRate > nc.lowScoreWinRate + 5 ? 'SIM' : 'NÃO';
    lines.push(`**Veredito:** O score tem correlação real com acertos? **${correlation}** (Nexus: ${nc.highScoreWinRate?.toFixed(1)}% high vs ${nc.lowScoreWinRate?.toFixed(1)}% low).`);
  }
  lines.push('');

  // ─── Section 5: Setup Accuracy ───
  lines.push(`## 5. Acurácia por Tipo de Setup`);
  lines.push('');
  if ((aggregate.setupAccuracy || []).length > 0) {
    lines.push(`| Sistema | Setup | Trades | Acertos | Win Rate |`);
    lines.push(`| ------- | ----- | -----: | ------: | -------: |`);
    for (const row of aggregate.setupAccuracy) {
      lines.push(`| ${row.system} | ${row.setup} | ${row.total} | ${row.correct} | ${row.winRate}% |`);
    }
  } else {
    lines.push(`Sem dados de setup suficientes.`);
  }
  lines.push('');

  // ─── Section 6: Error Classification ───
  lines.push(`## 6. Classificação de Erros`);
  lines.push('');
  const errTypes = errorClassification.byType || {};
  if (Object.keys(errTypes).length > 0) {
    lines.push(`| Tipo de Erro | Nexus | Manual | Total |`);
    lines.push(`| ------------ | ----: | -----: | ----: |`);
    for (const [type, counts] of Object.entries(errTypes)) {
      lines.push(`| ${type} | ${counts.nexus || 0} | ${counts.manual || 0} | ${(counts.nexus || 0) + (counts.manual || 0)} |`);
    }
  } else {
    lines.push(`Sem erros classificados (sem dados avaliados suficientes).`);
  }
  lines.push('');
  lines.push(`### Descrição dos tipos:`);
  lines.push(`- **DIRECTION_ERROR**: Entrou na direção errada, ou entrou quando deveria ficar fora.`);
  lines.push(`- **FILTER_ERROR**: Bloqueou um trade que teria sido lucrativo (oportunidade perdida por filtro).`);
  lines.push(`- **TIMING_ERROR**: Score não detectou a oportunidade a tempo.`);
  lines.push('');

  // ─── Section 7: SL/TP Quality ───
  lines.push(`## 7. Qualidade do SL/TP`);
  lines.push('');
  const slTpStats = auditData.slTpStats || {};
  lines.push(`| Sistema | SL Estrutural | SL Matemático | TP Estrutural | TP Matemático |`);
  lines.push(`| ------- | ------------: | ------------: | ------------: | ------------: |`);
  lines.push(`| Nexus | ${slTpStats.nexusStructuralSL || 0} | ${slTpStats.nexusMathSL || 0} | ${slTpStats.nexusStructuralTP || 0} | ${slTpStats.nexusMathTP || 0} |`);
  lines.push(`| Manual | ${slTpStats.manualStructuralSL || 0} | ${slTpStats.manualMathSL || 0} | ${slTpStats.manualStructuralTP || 0} | ${slTpStats.manualMathTP || 0} |`);
  lines.push('');
  const totalNexusSL = (slTpStats.nexusStructuralSL || 0) + (slTpStats.nexusMathSL || 0);
  const totalManualSL = (slTpStats.manualStructuralSL || 0) + (slTpStats.manualMathSL || 0);
  if (totalNexusSL > 0) {
    const nexusStructPct = ((slTpStats.nexusStructuralSL || 0) / totalNexusSL * 100).toFixed(1);
    lines.push(`Nexus usa SL estrutural em **${nexusStructPct}%** dos casos.`);
  }
  if (totalManualSL > 0) {
    const manualStructPct = ((slTpStats.manualStructuralSL || 0) / totalManualSL * 100).toFixed(1);
    lines.push(`Manual usa SL estrutural em **${manualStructPct}%** dos casos.`);
  }
  lines.push('');

  // ─── Section 8: Rejected Trades Deep Analysis ───
  lines.push(`## 8. Análise de Trades Rejeitados`);
  lines.push('');
  const rejStats = auditData.rejectedStats || {};
  if (rejStats.totalRejected > 0) {
    lines.push(`Total de rejeições: **${rejStats.totalRejected}**`);
    lines.push(`Bloqueios corretos (evitou perda): **${rejStats.correctBlocks || 0}** (${rejStats.correctBlockPct || '0.0'}%)`);
    lines.push(`Oportunidades perdidas (teria lucrado): **${rejStats.missedOpportunities || 0}** (${rejStats.missedPct || '0.0'}%)`);
    lines.push(`Sem dados para avaliar: **${rejStats.unresolved || 0}**`);
    lines.push('');
    if ((rejStats.topBlockReasons || []).length > 0) {
      lines.push(`### Motivos de bloqueio mais frequentes:`);
      lines.push('');
      lines.push(`| Motivo | Contagem | Categoria |`);
      lines.push(`| ------ | -------: | --------- |`);
      for (const item of rejStats.topBlockReasons.slice(0, 15)) {
        lines.push(`| ${item.reason} | ${item.count} | ${item.category} |`);
      }
      lines.push('');
    }
  } else {
    lines.push(`Nenhum trade rejeitado registrado.`);
  }
  lines.push('');

  // ─── Section 9: The 15 Mandatory Audit Questions ───
  lines.push(`## 9. As 15 Perguntas Obrigatórias da Auditoria`);
  lines.push('');
  const answers = build15Answers(result, auditData, aggregate);
  for (let i = 0; i < answers.length; i++) {
    lines.push(`### ${i + 1}. ${answers[i].question}`);
    lines.push('');
    lines.push(answers[i].answer);
    lines.push('');
  }

  // ─── Section 10: Final Verdict ───
  lines.push(`## 10. Veredito Final`);
  lines.push('');
  lines.push(buildAuditVerdict(result, auditData, aggregate));
  lines.push('');

  return lines.join('\n');
}

function build15Answers(result, auditData, aggregate) {
  const modes = result.modes || [];
  const bestMode = [...modes].sort((a, b) => (b.summary?.finalCapital || 0) - (a.summary?.finalCapital || 0))[0];
  const s = bestMode?.summary || {};
  const nc = aggregate.nexusScoreCorrelation || {};
  const rejStats = auditData.rejectedStats || {};

  return [
    {
      question: 'O Nexus realmente sabe ler mercado?',
      answer: s.trades >= MIN_VALIDATED_SAMPLE
        ? `Baseado em ${s.trades} trades reais sem lookahead: Win Rate ${num(s.winRate).toFixed(1)}%, Profit Factor ${numOrInf(s.profitFactor)}, Retorno ${num(s.returnPct).toFixed(2)}%. ${s.profitFactor >= 1.15 ? 'O motor demonstra capacidade de leitura acima do aleatório.' : 'O motor ainda não provou edge estatístico consistente.'}`
        : `Amostra insuficiente (${s.trades || 0} trades). Impossível concluir.`
    },
    {
      question: 'Ele gera sinais atrasados?',
      answer: `Dos trades rejeitados, ${rejStats.timingErrors || 0} foram classificados como TIMING_ERROR (score não detectou a tempo). ${(rejStats.lateEntryBlocks || 0) > 0 ? `O blocker ENTRY_TOO_LATE apareceu ${rejStats.lateEntryBlocks} vezes, indicando que o sistema conscientemente recusa entradas atrasadas.` : 'O blocker de entrada tardia não apareceu com frequência significativa.'}`
    },
    {
      question: 'Ele erra a direção do mercado?',
      answer: `Erros de direção (DIRECTION_ERROR): Nexus ${(auditData.errorClassification?.byType?.DIRECTION_ERROR?.nexus || 0)}, Manual ${(auditData.errorClassification?.byType?.DIRECTION_ERROR?.manual || 0)}. ${aggregate.nexusDirectionalAccuracy && aggregate.manualDirectionalAccuracy ? `Taxa de acerto direcional LONG/SHORT: Nexus ${aggregate.nexusDirectionalAccuracy}%, Manual ${aggregate.manualDirectionalAccuracy}%.` : 'Sem amostra direcional suficiente.'}`
    },
    {
      question: 'O score reflete a realidade do trade?',
      answer: nc.highScoreWinRate != null && (num(nc.highScoreCount) + num(nc.lowScoreCount)) >= MIN_VALIDATED_SAMPLE
        ? `Score ≥75 acertou ${nc.highScoreWinRate.toFixed(1)}% das vezes. Score 50-74 acertou ${(nc.lowScoreWinRate || 0).toFixed(1)}%. ${nc.highScoreWinRate > (nc.lowScoreWinRate || 0) + 5 ? 'O score tem correlação real com resultado — scores altos realmente filtram melhor.' : 'A correlação é fraca — score alto não garante acerto significativamente maior.'}`
        : 'Dados insuficientes para avaliar correlação score vs resultado.'
    },
    {
      question: 'Ele detecta manipulação (fakeout, stop hunt)?',
      answer: `O motor possui: detectLiquiditySweeps(), detectEqualLevels() (EQH/EQL), classifySmcZoneLifecycle(). ${s.trades > 0 ? `Nos ${s.trades} trades, o sistema usou esses filtros para evitar ${rejStats.manipulationBlocks || 0} entradas em zonas de manipulação.` : 'Sem trades para avaliar eficácia prática.'}`
    },
    {
      question: 'Ele diferencia reversão de continuação corretamente?',
      answer: (() => {
        const setups = aggregate.setupAccuracy || [];
        const contSetups = setups.filter(s => /CONTINUATION/i.test(s.setup));
        const revSetups = setups.filter(s => /REVERSAL/i.test(s.setup));
        const contWr = contSetups.length ? (contSetups.reduce((s, r) => s + Number(r.winRate), 0) / contSetups.length).toFixed(1) : 'N/A';
        const revWr = revSetups.length ? (revSetups.reduce((s, r) => s + Number(r.winRate), 0) / revSetups.length).toFixed(1) : 'N/A';
        return `Win Rate por tipo: Continuação ${contWr}%, Reversão ${revWr}%. ${contSetups.length + revSetups.length > 0 ? 'O motor classifica e trata diferentemente — via tradeContextClassifier.js e marketRegimeEngine.js.' : 'Sem dados suficientes para comparar.'}`;
      })()
    },
    {
      question: 'O SL é colocado em zona estrutural real?',
      answer: `Nexus SL estrutural: ${auditData.slTpStats?.nexusStructuralSL || 0}/${(auditData.slTpStats?.nexusStructuralSL || 0) + (auditData.slTpStats?.nexusMathSL || 0)} trades. O motor usa zoneEngine.js para ancorar SL em Order Blocks e zonas de liquidez quando disponíveis. Quando não há zona próxima, usa ATR como fallback.`
    },
    {
      question: 'O TP é realista ou genérico?',
      answer: `TP estrutural (ancorado em zonas/liquidez): Nexus ${auditData.slTpStats?.nexusStructuralTP || 0}, Manual ${auditData.slTpStats?.manualStructuralTP || 0}. O motor prioriza TPs em zonas de liquidez (EQH/EQL, OB, FVG) via selectTargetZones(). Quando não existe estrutura, usa múltiplos de ATR.`
    },
    {
      question: 'Nexus e Manual usam o mesmo motor?',
      answer: `**SIM.** Ambos chamam analyzeAsset() do analysis/index.js. A diferença: Nexus usa targetTimeframe "multi" (5m→4h adaptativo) e aplica filtros de elite pós-análise. Manual usa o timeframe escolhido pelo operador. O score final passa pelo mesmo scoreCalibration.js com os mesmos caps e famílias.`
    },
    {
      question: 'Existe divergência entre os modos?',
      answer: `De ${aggregate.total || 0} comparações: ${aggregate.agreements || 0} concordaram (${aggregate.agreementPct || '0.0'}%), ${aggregate.criticalDivergences || 0} divergências críticas (direção oposta). Tipos mais comuns: ${Object.entries(aggregate.divergenceTypes || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, c]) => `${t}(${c})`).join(', ') || 'nenhum'}.`
    },
    {
      question: 'Qual modo acerta mais?',
      answer: `Nexus acertou ${aggregate.nexusAccuracy || '0.0'}% vs Manual ${aggregate.manualAccuracy || '0.0'}%. Vencedor: **${aggregate.winner || '?'}**. Nexus foi melhor em ${aggregate.nexusBetterCount || 0} casos, Manual em ${aggregate.manualBetterCount || 0}.`
    },
    {
      question: 'O sistema perde oportunidades boas por excesso de filtros?',
      answer: (num(rejStats.correctBlocks) + num(rejStats.missedOpportunities)) >= MIN_VALIDATED_SAMPLE
        ? `${rejStats.missedOpportunities || 0} trades bloqueados teriam sido lucrativos (${rejStats.missedPct || '0.0'}% dos bloqueios avaliados). ${(rejStats.missedOpportunities || 0) > (rejStats.correctBlocks || 0) ? 'O sistema pode estar conservador demais.' : 'Os bloqueios avaliados evitaram mais perdas do que oportunidades.'}`
        : `AMOSTRA INSUFICIENTE: apenas ${num(rejStats.correctBlocks) + num(rejStats.missedOpportunities)} bloqueios possuem desfecho; ${rejStats.unresolved || 0} continuam sem resolução.`
    },
    {
      question: 'O drawdown máximo é aceitável para 100 USDT?',
      answer: s.trades >= MIN_VALIDATED_SAMPLE
        ? `Max drawdown observado: ${num(s.maxDrawdownPct).toFixed(2)}% em ${s.trades} trades fechados. Deve ser revalidado fora da amostra antes de definir risco real.`
        : `Max drawdown observado: ${num(s.maxDrawdownPct).toFixed(2)}%, mas a amostra de ${s.trades || 0} trades é insuficiente para classificá-lo como aceitável.`
    },
    {
      question: 'O sistema funciona em todas as moedas ou só em BTC?',
      answer: (() => {
        const bySymbol = bestMode?.bySymbol || [];
        const profitable = bySymbol.filter(r => r.pnl > 0);
        const negative = bySymbol.filter(r => r.pnl <= 0);
        return s.trades >= MIN_VALIDATED_SAMPLE
          ? `Moedas lucrativas: ${profitable.map(r => `${r.key}(+${num(r.pnl).toFixed(2)})`).join(', ') || 'nenhuma'}. Moedas negativas: ${negative.map(r => `${r.key}(${num(r.pnl).toFixed(2)})`).join(', ') || 'nenhuma'}. A estabilidade ainda deve ser confirmada por ativo e período.`
          : `AMOSTRA INSUFICIENTE (${s.trades || 0} trades) para concluir se o resultado é distribuído entre ativos.`;
      })()
    },
    {
      question: 'O sistema está pronto para operar real?',
      answer: `**NÃO APROVADO PARA OPERAÇÃO REAL POR ESTE RELATÓRIO.** Status ${getValidationStatus(s.trades, auditData.hasOutOfSampleValidation === true)} com ${s.trades || 0} trades fechados. Backtest isolado não autoriza capital real; ainda exige validação cronológica fora da amostra e shadow/forward test.`
    }
  ];
}

function buildAuditVerdict(result, auditData, aggregate) {
  const modes = result.modes || [];
  const bestMode = [...modes].sort((a, b) => (b.summary?.finalCapital || 0) - (a.summary?.finalCapital || 0))[0];
  const s = bestMode?.summary || {};
  const lines = [];

  const validationStatus = getValidationStatus(s.trades, auditData.hasOutOfSampleValidation === true);
  const directionalSample = num(aggregate.nexusDirectionalCount);
  const scoreSample = num(aggregate.nexusScoreCorrelation?.highScoreCount) + num(aggregate.nexusScoreCorrelation?.lowScoreCount);

  lines.push(`### Evidências observadas`);
  lines.push('');
  lines.push(`| Dimensão | Amostra | Resultado descritivo |`);
  lines.push(`| -------- | ------: | -------------------- |`);
  lines.push(`| Trades fechados | ${s.trades || 0} | WR ${num(s.winRate).toFixed(2)}%, PF ${numOrInf(s.profitFactor)}, retorno ${num(s.returnPct).toFixed(2)}% |`);
  lines.push(`| Direção LONG/SHORT | ${directionalSample} | Acurácia ${aggregate.nexusDirectionalAccuracy ?? 'N/A'}% |`);
  lines.push(`| Correlação de score | ${scoreSample} | High ${aggregate.nexusScoreCorrelation?.highScoreWinRate ?? 'N/A'}%, mid ${aggregate.nexusScoreCorrelation?.lowScoreWinRate ?? 'N/A'}% |`);
  lines.push(`| Drawdown observado | ${s.trades || 0} | ${num(s.maxDrawdownPct).toFixed(2)}% |`);
  lines.push('');
  lines.push(`**Validation status: ${validationStatus}.**`);
  lines.push('');
  if (validationStatus === 'INSUFFICIENT_SAMPLE') {
    lines.push(`Não há amostra suficiente para atribuir notas, declarar edge, calibrar thresholds ou aprovar operação real. O relatório permanece diagnóstico.`);
  } else if (validationStatus === 'EXPERIMENTAL') {
    lines.push(`Os resultados são experimentais. Exigem estabilidade entre ativos e regimes, período fora da amostra e forward test antes de qualquer promoção operacional.`);
  } else {
    lines.push(`A quantidade e a validação fora da amostra atendem ao critério mínimo do relatório, mas a liberação operacional continua dependendo dos contratos de risco e de autorização humana.`);
  }

  return lines.join('\n');
}

function numOrInf(value) {
  return Number.isFinite(value) ? value.toFixed(2) : 'INF';
}

export function buildRejectedStats(rejected = []) {
  const totalRejected = rejected.length;
  const correctBlocks = rejected.filter(r => r.wasCorrectBlock === true).length;
  const missedOpportunities = rejected.filter(r => r.wasCorrectBlock === false).length;
  const unresolved = rejected.filter(r => r.wasCorrectBlock == null).length;

  const reasonCounts = {};
  for (const r of rejected) {
    const reason = r.reasonBlocked || 'UNKNOWN';
    reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
  }

  const categorize = (reason) => {
    const r = String(reason).toUpperCase();
    if (/ENTRY_TOO_LATE|LATE_ENTRY|SLIPPAGE/.test(r)) return 'TIMING';
    if (/GUARD|RISK|DAILY_STOP|COOLDOWN|MAX_TRADES|MAX_SIMUL/.test(r)) return 'RISK_MANAGEMENT';
    if (/REGIME|RANGE|CHOP|SIDEWAYS|SQUEEZE/.test(r)) return 'REGIME_FILTER';
    if (/SCORE|DIRECTIONAL|EDGE/.test(r)) return 'SCORE_FILTER';
    if (/BTC|NEWS|MACRO/.test(r)) return 'CONTEXT_FILTER';
    if (/SL|TP|PLANO|TARGET/.test(r)) return 'STRUCTURE_FILTER';
    if (/SWEEP|FAKEOUT|MANIPULATION/.test(r)) return 'MANIPULATION_FILTER';
    return 'OTHER';
  };

  const topBlockReasons = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count, category: categorize(reason) }))
    .sort((a, b) => b.count - a.count);

  const lateEntryBlocks = topBlockReasons
    .filter(r => r.category === 'TIMING')
    .reduce((s, r) => s + r.count, 0);

  const manipulationBlocks = topBlockReasons
    .filter(r => r.category === 'MANIPULATION_FILTER')
    .reduce((s, r) => s + r.count, 0);

  return {
    totalRejected,
    correctBlocks,
    correctBlockPct: totalRejected > 0 ? (correctBlocks / totalRejected * 100).toFixed(1) : '0.0',
    missedOpportunities,
    missedPct: totalRejected > 0 ? (missedOpportunities / totalRejected * 100).toFixed(1) : '0.0',
    unresolved,
    topBlockReasons,
    lateEntryBlocks,
    manipulationBlocks,
    timingErrors: topBlockReasons.filter(r => r.category === 'TIMING').reduce((s, r) => s + r.count, 0)
  };
}

export function buildSlTpStats(comparisons = []) {
  const stats = {
    nexusStructuralSL: 0, nexusMathSL: 0,
    nexusStructuralTP: 0, nexusMathTP: 0,
    manualStructuralSL: 0, manualMathSL: 0,
    manualStructuralTP: 0, manualMathTP: 0
  };
  for (const c of comparisons) {
    if (c.nexus?.slTp?.slSource === 'STRUCTURAL') stats.nexusStructuralSL++;
    else stats.nexusMathSL++;
    if (c.nexus?.slTp?.tpSource === 'STRUCTURAL') stats.nexusStructuralTP++;
    else stats.nexusMathTP++;
    if (c.manual?.slTp?.slSource === 'STRUCTURAL') stats.manualStructuralSL++;
    else stats.manualMathSL++;
    if (c.manual?.slTp?.tpSource === 'STRUCTURAL') stats.manualStructuralTP++;
    else stats.manualMathTP++;
  }
  return stats;
}

export function buildErrorClassification(comparisons = []) {
  const byType = {};
  for (const c of comparisons) {
    if (c.outcome !== 'EVALUATED') continue;
    // Determine correct side from future data
    const correctSide = c.nexusCorrect && !c.manualCorrect ? c.nexus.side
      : c.manualCorrect && !c.nexusCorrect ? c.manual.side
      : c.nexusCorrect && c.manualCorrect ? c.nexus.side // both correct
      : 'NO_TRADE'; // both wrong — correct was NO_TRADE

    for (const [label, side] of [['nexus', c.nexus.side], ['manual', c.manual.side]]) {
      const isCorrect = label === 'nexus' ? c.nexusCorrect : c.manualCorrect;
      if (isCorrect) continue;
      let errType = 'DIRECTION_ERROR';
      if (side === 'NO_TRADE' && correctSide !== 'NO_TRADE') errType = 'FILTER_ERROR';
      else if (side !== 'NO_TRADE' && correctSide === 'NO_TRADE') errType = 'DIRECTION_ERROR';
      if (!byType[errType]) byType[errType] = { nexus: 0, manual: 0 };
      byType[errType][label]++;
    }
  }
  return { byType };
}
