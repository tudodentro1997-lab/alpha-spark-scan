import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { TradeSimulator } from '../src/backtest/tradeSimulator.js';
import { summarizeByKey, summarizeTrades } from '../src/backtest/performanceReport.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.join(ROOT, 'audit_results', 'live_replay_binance_30d');
const CACHE_DIR = path.join(OUTPUT_DIR, 'cache');
const DEFAULT_BASELINE = path.join(
  OUTPUT_DIR,
  'live_replay_binance_30d_2026-05-24T19-27-24-817Z.json'
);

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function closeTime(candle) {
  return num(candle.openTime) + 5 * 60 * 1000;
}

function parseArgs(argv) {
  const baseline = argv.find(arg => arg.startsWith('--baseline='));
  return {
    baseline: baseline ? path.resolve(ROOT, baseline.slice('--baseline='.length)) : DEFAULT_BASELINE
  };
}

function loadMarketCandles(report) {
  const markets = {};
  for (const symbol of report.symbols || []) {
    const prefix = `${symbol.exchangeSymbol}_5m_`;
    const files = fs.readdirSync(CACHE_DIR)
      .filter(file => file.startsWith(prefix) && file.endsWith('.json'))
      .map(file => ({
        file,
        size: fs.statSync(path.join(CACHE_DIR, file)).size
      }))
      .sort((a, b) => b.size - a.size);
    if (!files.length) throw new Error(`Cache 5m nao encontrado para ${symbol.symbol}.`);
    const raw = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, files[0].file), 'utf8'));
    markets[symbol.symbol] = raw
      .filter(candle => closeTime(candle) <= report.window.end)
      .sort((a, b) => closeTime(a) - closeTime(b));
  }
  return markets;
}

function managementStrategyFor(trade, policy) {
  const setup = String(trade.setup || '').toUpperCase();
  const isContinuation = /CONTINUATION|PULLBACK|BREAKOUT|BREAKDOWN/.test(setup);
  if (!isContinuation) return null;
  if (policy === 'previous') {
    if (String(trade.executionMode).toUpperCase() === 'SCOUT') {
      return { tp1_weight: 0.30, tp2_weight: 0.25, tp3_weight: 0.20 };
    }
    return { tp1_weight: 0.40, tp2_weight: 0.25, tp3_weight: 0.20 };
  }
  if (String(trade.executionMode).toUpperCase() === 'SCOUT') {
    return { tp1_weight: 0.20, tp2_weight: 0.20, tp3_weight: 0.20 };
  }
  return { tp1_weight: 0.30, tp2_weight: 0.25, tp3_weight: 0.20 };
}

function tradeKey(trade) {
  return `${trade.entryTimestamp}|${trade.symbol}|${trade.side}|${trade.setup}`;
}

function simulateFixedEntries(mode, markets, policy, endTimestamp) {
  const simulator = new TradeSimulator({ initialCapital: 100 });
  const entries = [...mode.trades].sort((a, b) => a.entryTimestamp - b.entryTimestamp);
  const entriesByTime = new Map();
  for (const trade of entries) {
    const list = entriesByTime.get(trade.entryTimestamp) || [];
    list.push(trade);
    entriesByTime.set(trade.entryTimestamp, list);
  }

  const candlesByTime = new Map();
  for (const [symbol, candles] of Object.entries(markets)) {
    for (const candle of candles) {
      const timestamp = closeTime(candle);
      if (timestamp <= entries[0]?.entryTimestamp || timestamp > endTimestamp) continue;
      const list = candlesByTime.get(timestamp) || [];
      list.push({ symbol, candle });
      candlesByTime.set(timestamp, list);
    }
  }

  const timeline = [...new Set([
    ...candlesByTime.keys(),
    ...entriesByTime.keys()
  ])].sort((a, b) => a - b);

  for (const timestamp of timeline) {
    for (const row of candlesByTime.get(timestamp) || []) {
      simulator.onCandle(row.symbol, row.candle, timestamp);
    }
    for (const trade of entriesByTime.get(timestamp) || []) {
      simulator.openTrade({
        timestamp: trade.entryTimestamp,
        symbol: trade.symbol,
        side: trade.side,
        entry: trade.entry,
        stopLoss: trade.stopLoss,
        takeProfits: (trade.takeProfits || []).map(target => target.price),
        analysis: trade.analysisSnapshot,
        mode: `${mode.key}_${policy}`,
        executionMode: trade.executionMode,
        sizeMultiplier: trade.sizeMultiplier,
        setup: trade.setup,
        reason: trade.reason,
        analysisCandlesMaxTimestamp: trade.analysisCandlesMaxTimestamp,
        managementStrategy: policy === 'legacy' ? null : managementStrategyFor(trade, policy)
      });
    }
  }

  const finalPrices = Object.fromEntries(Object.entries(markets).map(([symbol, candles]) => [
    symbol,
    candles.at(-1)?.close || 0
  ]));
  simulator.closeAllOpen(finalPrices, endTimestamp, 'MARCA_A_MERCADO_NO_FIM');

  return {
    policy,
    summary: summarizeTrades(simulator.closedTrades, simulator.equityCurve, simulator.initialCapital),
    costs: { fees: simulator.totalFees, slippage: simulator.totalSlippageCost },
    trades: simulator.closedTrades,
    bySetup: summarizeByKey(simulator.closedTrades, trade => trade.setup || 'UNKNOWN')
  };
}

function compareTrades(legacy, runner) {
  const runnerByKey = new Map(runner.trades.map(trade => [tradeKey(trade), trade]));
  return legacy.trades.map(trade => {
    const changed = runnerByKey.get(tradeKey(trade));
    return {
      symbol: trade.symbol,
      setup: trade.setup,
      side: trade.side,
      entryTimestamp: trade.entryTimestamp,
      legacyPnl: trade.netPnl,
      runnerPnl: changed?.netPnl || 0,
      deltaPnl: (changed?.netPnl || 0) - trade.netPnl,
      legacyExit: trade.closeReason,
      runnerExit: changed?.closeReason || 'SEM_RESULTADO'
    };
  }).sort((a, b) => b.deltaPnl - a.deltaPnl);
}

function pf(summary) {
  return Number.isFinite(summary.profitFactor) ? summary.profitFactor.toFixed(2) : 'INF';
}

function markdown(result) {
  const lines = [
    '# A/B de Saida com Entradas Fixas - Nexus',
    '',
    `Baseline de entradas: ${result.baseline}`,
    '',
    'Regra: as entradas, lados, stops e TPs iniciais sao exatamente os do replay sem lookahead anterior. So muda a gestao apos a entrada.',
    '',
    '| Modo original | Gestao | Trades identicos | Win Rate | PF | PnL liquido | Capital final |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |'
  ];
  for (const mode of result.modes) {
    for (const policy of [mode.previous, mode.runner]) {
      const s = policy.summary;
      lines.push(`| ${mode.label} | ${policy.policy === 'previous' ? 'Anterior em producao' : 'Proposta nova'} | ${s.trades} | ${s.winRate.toFixed(2)}% | ${pf(s)} | ${s.netPnl.toFixed(4)} | ${s.finalCapital.toFixed(4)} |`);
    }
  }
  lines.push('');
  for (const mode of result.modes) {
    const delta = mode.runner.summary.netPnl - mode.previous.summary.netPnl;
    lines.push(`## ${mode.label}`);
    lines.push('');
    lines.push(`Diferenca do runner sobre a gestao antiga: ${delta >= 0 ? '+' : ''}${delta.toFixed(4)} USDT.`);
    lines.push('');
    lines.push('| Ativo | Setup | Lado | Delta PnL | Saida antiga | Saida runner |');
    lines.push('| --- | --- | --- | ---: | --- | --- |');
    for (const row of mode.comparison.slice(0, 8)) {
      lines.push(`| ${row.symbol} | ${row.setup} | ${row.side} | ${row.deltaPnl.toFixed(4)} | ${row.legacyExit} | ${row.runnerExit} |`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

const args = parseArgs(process.argv.slice(2));
if (!fs.existsSync(args.baseline)) throw new Error(`Baseline nao encontrado: ${args.baseline}`);

const baseline = JSON.parse(fs.readFileSync(args.baseline, 'utf8'));
const markets = loadMarketCandles(baseline);
const output = {
  generatedAt: new Date().toISOString(),
  baseline: path.relative(ROOT, args.baseline).replaceAll('\\', '/'),
  window: baseline.window,
  modes: (baseline.modes || []).map(mode => {
    const legacy = simulateFixedEntries(mode, markets, 'legacy', baseline.window.end);
    const previous = simulateFixedEntries(mode, markets, 'previous', baseline.window.end);
    const runner = simulateFixedEntries(mode, markets, 'runner', baseline.window.end);
    return {
      key: mode.key,
      label: mode.label,
      legacy,
      previous,
      runner,
      comparison: compareTrades(previous, runner)
    };
  })
};

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const jsonPath = path.join(OUTPUT_DIR, `fixed_entry_management_${stamp}.json`);
const mdPath = path.join(OUTPUT_DIR, `fixed_entry_management_${stamp}.md`);
fs.writeFileSync(jsonPath, JSON.stringify(output, null, 2));
fs.writeFileSync(mdPath, markdown(output));

console.log(`[A/B ENTRADAS FIXAS] JSON: ${jsonPath}`);
console.log(`[A/B ENTRADAS FIXAS] Relatorio: ${mdPath}`);
for (const mode of output.modes) {
  const delta = mode.runner.summary.netPnl - mode.previous.summary.netPnl;
  console.log(`[A/B ENTRADAS FIXAS] ${mode.label}: anterior=${mode.previous.summary.netPnl.toFixed(4)} proposta=${mode.runner.summary.netPnl.toFixed(4)} delta=${delta.toFixed(4)}`);
}
