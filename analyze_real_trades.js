import fs from 'fs';
import readline from 'readline';

const logFile = './backend/logs/combined.log';

async function parseRealTrades() {
  if (!fs.existsSync(logFile)) {
    console.log("No combined.log found.");
    return;
  }

  const rl = readline.createInterface({
    input: fs.createReadStream(logFile),
    crlfDelay: Infinity
  });

  // Map to store current active trades by symbol and type (manual vs Nexus)
  const activeTrades = {
    Nexus: {},
    manual: {}
  };

  // List of all completed real trades
  const completedTrades = [];

  // Regexes to match creation and aggregation logs
  // Line 1: [TRADE LOGGER] Histórico base criado para ALGO/USDT:USDT (BotTrade: 6a060a682e4072941adb236b) | PnL: $0.3132 | Tipo: TP
  // Line 2: [TRADE LOGGER] Historico manual criado para TRUST/USDT:USDT (Trade: 6a12c9c3b2612f6dfbda23f1) | PnL: $15.3103 | Tipo: TP
  const createRegex = /\[TRADE LOGGER\] (Histórico base criado|Historico manual criado|Historico Nexus criado) para ([^\s]+) \((BotTrade|Trade): ([a-f0-9]+)\) \| PnL: \$([0-9\.-]+) \| Tipo: ([A-Z]+)/;
  
  // Line 3: [TRADE LOGGER] Agregacao de parcial manual para TRUST/USDT:USDT | PnL Acumulado: $16.8176 | Qtd Total: 6515
  const aggregateRegex = /\[TRADE LOGGER\] Agregacao de parcial (manual|Nexus) para ([^\s]+) \| PnL Acumulado: \$([0-9\.-]+)/;

  for await (const line of rl) {
    // 1. Check for creation log
    const createMatch = line.match(createRegex);
    if (createMatch) {
      const isManual = createMatch[1].includes('manual');
      const source = isManual ? 'manual' : 'Nexus';
      const symbol = createMatch[2].replace(/:USDT$/, ''); // clean symbol
      const tradeId = createMatch[4];
      const pnl = parseFloat(createMatch[5]);
      const exitType = createMatch[6];
      
      // If there's an existing active trade for this symbol & source, close it first
      if (activeTrades[source][symbol]) {
        completedTrades.push(activeTrades[source][symbol]);
      }

      // Initialize the new trade
      activeTrades[source][symbol] = {
        tradeId,
        symbol,
        source,
        pnl,
        exitType,
        timestamp: line.match(/"timestamp":"([^"]+)"/)?.[1] || new Date().toISOString()
      };
      continue;
    }

    // 2. Check for aggregation log
    const aggMatch = line.match(aggregateRegex);
    if (aggMatch) {
      const source = aggMatch[1]; // 'manual' or 'Nexus'
      const symbol = aggMatch[2].replace(/:USDT$/, '');
      const pnl = parseFloat(aggMatch[3]);

      if (activeTrades[source][symbol]) {
        // Update the PnL to the latest accumulated PnL
        activeTrades[source][symbol].pnl = pnl;
      } else {
        // Fallback: if no active trade in memory, create a dummy one
        activeTrades[source][symbol] = {
          tradeId: 'unknown-' + symbol,
          symbol,
          source,
          pnl,
          exitType: 'TP_PARTIAL',
          timestamp: line.match(/"timestamp":"([^"]+)"/)?.[1] || new Date().toISOString()
        };
      }
      continue;
    }
  }

  // Push all remaining active trades to completed
  for (const source of ['Nexus', 'manual']) {
    for (const symbol in activeTrades[source]) {
      completedTrades.push(activeTrades[source][symbol]);
    }
  }

  console.log(`Reconstructed ${completedTrades.length} real executed trades from log.`);

  // Analyze metrics
  function analyzeList(list) {
    const wins = list.filter(t => t.pnl > 0);
    const losses = list.filter(t => t.pnl < 0);
    const total = list.length;
    if (total === 0) return { total: 0, wins: 0, losses: 0, wr: 0, net: 0, pf: 0 };
    
    const wr = (wins.length / total) * 100;
    const grossWin = wins.reduce((sum, t) => sum + t.pnl, 0);
    const grossLoss = losses.reduce((sum, t) => sum + Math.abs(t.pnl), 0);
    const net = grossWin - grossLoss;
    const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
    const avgWin = wins.length > 0 ? grossWin / wins.length : 0;
    const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;
    const payoff = avgLoss > 0 ? avgWin / avgLoss : 0;

    return { total, wins: wins.length, losses: losses.length, wr, net, pf, avgWin, avgLoss, payoff };
  }

  const globalM = analyzeList(completedTrades);
  const nexusM = analyzeList(completedTrades.filter(t => t.source === 'Nexus'));
  const manualM = analyzeList(completedTrades.filter(t => t.source === 'manual'));

  console.log("\n--- REAL EXECUTED TRADES PERFORMANCE ---");
  console.log(`GLOBAL TRADES: ${globalM.total} | Wins: ${globalM.wins} | Losses: ${globalM.losses} | WR: ${globalM.wr.toFixed(1)}% | Net: $${globalM.net.toFixed(2)} | PF: ${globalM.pf.toFixed(2)}`);
  console.log(`Average Win: $${globalM.avgWin.toFixed(2)} | Average Loss: $${globalM.avgLoss.toFixed(2)} | Payoff: ${globalM.payoff.toFixed(2)}x`);

  console.log(`\nNEXUS AUTO TRADES: ${nexusM.total} | Wins: ${nexusM.wins} | Losses: ${nexusM.losses} | WR: ${nexusM.wr.toFixed(1)}% | Net: $${nexusM.net.toFixed(2)} | PF: ${nexusM.pf.toFixed(2)}`);
  console.log(`Average Win: $${nexusM.avgWin.toFixed(2)} | Average Loss: $${nexusM.avgLoss.toFixed(2)} | Payoff: ${nexusM.payoff.toFixed(2)}x`);

  console.log(`\nMANUAL EXECUTED TRADES: ${manualM.total} | Wins: ${manualM.wins} | Losses: ${manualM.losses} | WR: ${manualM.wr.toFixed(1)}% | Net: $${manualM.net.toFixed(2)} | PF: ${manualM.pf.toFixed(2)}`);
  console.log(`Average Win: $${manualM.avgWin.toFixed(2)} | Average Loss: $${manualM.avgLoss.toFixed(2)} | Payoff: ${manualM.payoff.toFixed(2)}x`);

  // Breakdown by Asset
  console.log("\n--- REAL PERFORMANCE BY ASSET ---");
  const byAsset = {};
  completedTrades.forEach(t => {
    if (!byAsset[t.symbol]) byAsset[t.symbol] = [];
    byAsset[t.symbol].push(t);
  });

  Object.entries(byAsset).forEach(([symbol, list]) => {
    const m = analyzeList(list);
    console.log(`Asset: ${symbol.padEnd(12)} | Total: ${m.total.toString().padStart(3)} | WR: ${m.wr.toFixed(1)}% | Net: $${m.net.toFixed(2).padStart(7)} | PF: ${m.pf.toFixed(2)}`);
  });

  // Save parsed database
  fs.writeFileSync('real_trades_parsed.json', JSON.stringify(completedTrades, null, 2));
}

parseRealTrades().catch(console.error);
