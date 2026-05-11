
import { BacktestEngineReal } from './src/services/simulation/BacktestEngineReal.js';
import logger from './src/utils/logger.js';
import fs from 'fs';

async function runAudit() {
  const assets = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
  const results = [];

  console.log("\n🚀 INICIANDO AUDITORIA TÉCNICA - MOTOR BEBEL (ANÁLISE + EXECUÇÃO)");
  console.log("📅 Período: 01/01/2024 - 11/05/2025");
  console.log("🛡️ Gestão: 1% Risco | Max 3 Trades | 0.05% Slippage\n");

  for (const asset of assets) {
    const engine = new BacktestEngineReal({ initialBalance: 200 });
    
    try {
        const result = await engine.run(asset, '2024-01-01', '2025-05-11');
        results.push(result);
        
        console.log(`\n✅ Ativo: ${asset}`);
        console.log(`   Trades: ${result.summary.totalTrades}`);
        console.log(`   Win Rate: ${result.summary.winRate.toFixed(1)}%`);
        console.log(`   PF: ${result.summary.profitFactor.toFixed(2)}`);
        console.log(`   Net %: ${result.summary.netProfitPct.toFixed(2)}%`);
    } catch (err) {
        console.error(`❌ Erro na auditoria de ${asset}:`, err);
    }
  }

  const finalPath = './audit_report_bebel_final.json';
  fs.writeFileSync(finalPath, JSON.stringify(results, null, 2));
  
  console.log("\n" + "=".repeat(60));
  console.log("🏁 AUDITORIA FINALIZADA");
  console.log(`📄 Relatório detalhado salvo em: ${finalPath}`);
  console.log("=".repeat(60) + "\n");
}

runAudit().catch(console.error);
