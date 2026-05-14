import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { Trade } from '../src/models/Trade.js';

async function check() {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('--- DIAGNÓSTICO DE TRADES ABERTOS ---');
    const openTrades = await Trade.find({ status: 'OPEN' });
    
    if (openTrades.length === 0) {
      console.log('Nenhum trade aberto no momento.');
    } else {
      openTrades.forEach(t => {
        console.log(`\nAtivo: ${t.symbol}`);
        console.log(`Direção: ${t.type} | Modo: ${t.mode}`);
        console.log(`Preço Entrada: ${t.entryPrice} | SL: ${t.stopLoss} | TP: ${t.takeProfit}`);
        console.log(`Health Score: ${t.monitor?.healthScore || 'N/A'}`);
        console.log(`Status: ${t.monitor?.state || 'Aguardando primeiro ciclo'}`);
        console.log(`Última Justificativa: ${t.monitor?.summary || 'N/A'}`);
        console.log(`Ações do Monitor: ${t.monitorActionCount || 0}`);
      });
    }
    
    console.log('\n--- ÚLTIMOS TRADES FECHADOS (ÚLTIMAS 2H) ---');
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const closedRecent = await Trade.find({ status: 'CLOSED', closedAt: { $gt: twoHoursAgo } }).sort({ closedAt: -1 });
    
    closedRecent.forEach(t => {
      console.log(`\nAtivo: ${t.symbol} | PnL: ${t.pnl?.toFixed(2)}%`);
      console.log(`Fechado em: ${t.closedAt.toLocaleTimeString()}`);
      console.log(`Motivo: ${t.monitor?.protectionReason || 'TP/SL Padrão'}`);
    });

    process.exit(0);
  } catch (error) {
    console.error('Erro no diagnóstico:', error);
    process.exit(1);
  }
}

check();
