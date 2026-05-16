import fs from 'fs';

// 1. Read audit_current_quick.json
const data = JSON.parse(fs.readFileSync('audit_current_quick.json', 'utf8'));

for (const asset of data) {
  const s = asset.summary;
  console.log(`\n=== ${asset.symbol} ===`);
  console.log(`Trades: ${s.totalTrades} | WinRate: ${(s.winRate*100).toFixed(1)}% | PF: ${s.profitFactor} | Net: ${s.netProfitPct.toFixed(1)}% | DD: ${s.maxDrawdown.toFixed(1)}%`);
  console.log(`Signals: ${s.auditedSignals} | Accepted: ${s.acceptedSignals} | Rejected: ${s.rejectedSignals}`);
  console.log(`Rejection reasons:`, JSON.stringify(s.rejectedByReason));
  console.log(`Score buckets:`, JSON.stringify(s.scoreBuckets));
  console.log(`Max consec losses: ${s.maxConsecutiveLosses} | Avg duration: ${s.avgDuration}`);
  
  // Trade breakdown
  if (asset.trades && asset.trades.length > 0) {
    let wins = 0, losses = 0, totalWin = 0, totalLoss = 0;
    let longW = 0, longL = 0, shortW = 0, shortL = 0;
    let longPnl = 0, shortPnl = 0;
    const durations = [];
    const pnls = [];
    const scoreResults = {};
    const reasonResults = {};
    
    for (const t of asset.trades) {
      const pnl = t.pnl || t.profit || 0;
      pnls.push(pnl);
      if (pnl > 0) { wins++; totalWin += pnl; }
      else { losses++; totalLoss += Math.abs(pnl); }
      
      if (t.direction === 'LONG' || t.signal === 'LONG') {
        if (pnl > 0) longW++; else longL++;
        longPnl += pnl;
      } else {
        if (pnl > 0) shortW++; else shortL++;
        shortPnl += pnl;
      }
      
      if (t.duration) durations.push(t.duration);
      
      // Score bucket analysis
      const score = t.score || t.confidenceScore || 0;
      const bucket = score >= 90 ? '90+' : score >= 80 ? '80-89' : score >= 70 ? '70-79' : '<70';
      if (!scoreResults[bucket]) scoreResults[bucket] = { wins: 0, losses: 0, pnl: 0 };
      if (pnl > 0) scoreResults[bucket].wins++;
      else scoreResults[bucket].losses++;
      scoreResults[bucket].pnl += pnl;
      
      // Exit reason
      const reason = t.exitReason || t.reason || 'unknown';
      if (!reasonResults[reason]) reasonResults[reason] = { count: 0, pnl: 0 };
      reasonResults[reason].count++;
      reasonResults[reason].pnl += pnl;
    }
    
    const avgWin = wins > 0 ? totalWin / wins : 0;
    const avgLoss = losses > 0 ? totalLoss / losses : 0;
    const expectancy = wins > 0 || losses > 0 ? (avgWin * (wins/(wins+losses))) - (avgLoss * (losses/(wins+losses))) : 0;
    const rrAvg = avgLoss > 0 ? avgWin / avgLoss : 0;
    
    console.log(`\n  LONG: W=${longW} L=${longL} PnL=$${longPnl.toFixed(2)}`);
    console.log(`  SHORT: W=${shortW} L=${shortL} PnL=$${shortPnl.toFixed(2)}`);
    console.log(`  Avg Win: $${avgWin.toFixed(2)} | Avg Loss: $${avgLoss.toFixed(2)} | RR: ${rrAvg.toFixed(2)}`);
    console.log(`  Expectancy: $${expectancy.toFixed(4)} per trade`);
    console.log(`  Score Buckets:`, JSON.stringify(scoreResults));
    console.log(`  Exit Reasons:`, JSON.stringify(reasonResults));
  }
  
  // Audit log analysis (rejected signals)
  if (asset.auditLogs && asset.auditLogs.length > 0) {
    const rejReasons = {};
    const scoreDistribution = {};
    let longSignals = 0, shortSignals = 0, noTrade = 0;
    
    for (const log of asset.auditLogs) {
      if (log.signal === 'LONG') longSignals++;
      else if (log.signal === 'SHORT') shortSignals++;
      else noTrade++;
      
      const score = log.score || 0;
      const bucket = score >= 90 ? '90+' : score >= 85 ? '85-89' : score >= 80 ? '80-84' : score >= 70 ? '70-79' : score >= 60 ? '60-69' : '<60';
      if (!scoreDistribution[bucket]) scoreDistribution[bucket] = 0;
      scoreDistribution[bucket]++;
      
      if (log.rejected && log.rejectReason) {
        if (!rejReasons[log.rejectReason]) rejReasons[log.rejectReason] = 0;
        rejReasons[log.rejectReason]++;
      }
    }
    
    console.log(`\n  Signal Distribution: LONG=${longSignals} SHORT=${shortSignals} NO_TRADE=${noTrade}`);
    console.log(`  Score Distribution:`, JSON.stringify(scoreDistribution));
  }
}

// 2. Read individual backtest reports
console.log('\n\n========== INDIVIDUAL BACKTEST REPORTS ==========');
const reports = fs.readdirSync('.').filter(f => f.startsWith('backtest_report_') && f.endsWith('.md'));
for (const r of reports) {
  const content = fs.readFileSync(r, 'utf8');
  const symbol = r.replace('backtest_report_', '').replace('.md', '').toUpperCase();
  
  // Extract metrics from markdown table
  const finalBalance = content.match(/Final Balance.*?\$([0-9.,-]+)/);
  const netProfit = content.match(/Net Profit.*?\$([-0-9.,]+)/);
  const totalTrades = content.match(/Total Trades.*?(\d+)/);
  const winRate = content.match(/Win Rate.*?([\d.]+)%/);
  const pf = content.match(/Profit Factor.*?([\d.]+)/);
  const dd = content.match(/Max Drawdown.*?([\d.]+)%/);
  
  // Count SL vs TP exits from trade log
  const slCount = (content.match(/\| SL \|/g) || []).length;
  const tpCount = (content.match(/\| TP \|/g) || []).length;
  
  // Count LONG vs SHORT
  const longCount = (content.match(/\| LONG \|/g) || []).length;
  const shortCount = (content.match(/\| SHORT \|/g) || []).length;
  
  console.log(`\n${symbol}: Balance=$${finalBalance?.[1]||'?'} | Net=${netProfit?.[1]||'?'} | Trades=${totalTrades?.[1]||'?'} | WR=${winRate?.[1]||'?'}% | PF=${pf?.[1]||'?'} | DD=${dd?.[1]||'?'}%`);
  console.log(`  Exits: SL=${slCount} TP=${tpCount} | Direction: LONG=${longCount} SHORT=${shortCount}`);
}

// 3. Read relatorio_auditoria_final.txt for sniper results
console.log('\n\n========== SNIPER AUDIT ==========');
const sniper = fs.readFileSync('relatorio_auditoria_final.txt', 'utf8');
const sniperLines = sniper.split('\n').filter(l => l.includes('|') && !l.includes('---') && !l.includes('Data'));
let sWins = 0, sLosses = 0, sExpired = 0, sNotFilled = 0;
let sLongW = 0, sLongL = 0, sShortW = 0, sShortL = 0;
let sTotalPnl = 0;
const sScoreResults = {};

for (const line of sniperLines) {
  const parts = line.split('|').map(p => p.trim());
  if (parts.length < 6) continue;
  const dir = parts[2];
  const score = parseFloat(parts[3]) || 0;
  const result = parts[4];
  const pnl = parseFloat(parts[5].replace('R$ ', '')) || 0;
  
  const bucket = score >= 10 ? '10' : score >= 9 ? '9-9.9' : score >= 8 ? '8-8.9' : score >= 7 ? '7-7.9' : '<7';
  if (!sScoreResults[bucket]) sScoreResults[bucket] = { wins: 0, losses: 0, pnl: 0 };
  
  if (result === 'WIN') {
    sWins++;
    sScoreResults[bucket].wins++;
    if (dir === 'LONG') sLongW++; else sShortW++;
  } else if (result === 'LOSS') {
    sLosses++;
    sScoreResults[bucket].losses++;
    if (dir === 'LONG') sLongL++; else sShortL++;
  } else if (result === 'EXPIRED') sExpired++;
  else if (result === 'NOT_FILLED') sNotFilled++;
  
  sScoreResults[bucket].pnl += pnl;
  sTotalPnl += pnl;
}

console.log(`Total: W=${sWins} L=${sLosses} Expired=${sExpired} NotFilled=${sNotFilled}`);
console.log(`WinRate: ${(sWins/(sWins+sLosses)*100).toFixed(1)}%`);
console.log(`LONG: W=${sLongW} L=${sLongL} | SHORT: W=${sShortW} L=${sShortL}`);
console.log(`Total PnL: R$ ${sTotalPnl.toFixed(2)}`);
console.log(`Score Results:`, JSON.stringify(sScoreResults));
