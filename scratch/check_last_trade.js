import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Trade } from '../backend/src/models/Trade.js';

dotenv.config();

async function checkTrades() {
  try {
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGO_URI not found in .env');
    
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log('Connected to MongoDB');
    
    const trades = await Trade.find().sort({ timestamp: -1 }).limit(10);
    if (trades.length > 0) {
      console.log('--- LAST 10 TRADES ---');
      trades.forEach(t => {
        console.log(`[${t.timestamp.toISOString()}] ${t.symbol} | ${t.type} | SL: ${t.stopLoss} | TP: ${t.takeProfit} | Status: ${t.status}`);
      });
    } else {
      console.log('No trades found in DB.');
    }
    
    await mongoose.disconnect();
  } catch (err) {
    console.error('Error:', err.message);
  }
}

checkTrades();
