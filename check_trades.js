import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { TradeHistory } from './backend/src/models/TradeHistory.js';
import fs from 'fs';

dotenv.config({ path: './backend/.env' });

async function checkTrades() {
  await mongoose.connect(process.env.MONGO_URI);
  const count = await TradeHistory.countDocuments();
  const allTrades = await TradeHistory.find().sort({ exitTime: -1 }).limit(20);
  
  fs.writeFileSync('trade_check_output.json', JSON.stringify({
    count,
    trades: allTrades
  }, null, 2));
  
  await mongoose.disconnect();
}

checkTrades().catch(err => {
  fs.writeFileSync('trade_check_error.txt', err.stack);
});
