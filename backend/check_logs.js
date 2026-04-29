import mongoose from 'mongoose';
import { BotLog } from './src/models/BotLog.js';
import { connectDB } from './src/config/db.js';
import * as dotenv from 'dotenv';

dotenv.config();

async function checkLogs() {
  await connectDB();
  console.log('Connected to DB');
  const logs = await BotLog.find().sort({ timestamp: -1 }).limit(10);
  console.log('Recent Logs:', JSON.stringify(logs, null, 2));
  process.exit(0);
}

checkLogs();
