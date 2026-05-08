import mongoose from 'mongoose';
import { Trade } from '../src/models/Trade.js';
import dotenv from 'dotenv';
dotenv.config();

async function check() {
  await mongoose.connect(process.env.MONGO_URI);
  const trades = await Trade.find({ symbol: 'DOGS/USDT:USDT' });
  console.log('Trades found for DOGS:', trades.length);
  trades.forEach(t => console.log(t));
  process.exit(0);
}
check();
