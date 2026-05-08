import mongoose from 'mongoose';
import { TradeHistory } from '../src/models/TradeHistory.js';
import dotenv from 'dotenv';
dotenv.config();

async function debug() {
  await mongoose.connect(process.env.MONGO_URI);
  const trades = await TradeHistory.find({}).sort({ exitTime: -1 }).limit(10);
  console.log('Total trades in history:', await TradeHistory.countDocuments());
  trades.forEach(t => {
    console.log(`ID: ${t.tradeId}, BotTradeId: ${t.botTradeId}, Symbol: ${t.symbol}, PnL: ${t.pnl}, Status: ${t.status}`);
  });
  process.exit(0);
}
debug();
