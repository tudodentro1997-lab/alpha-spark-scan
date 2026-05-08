import mongoose from 'mongoose';
import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.join(__dirname, '../../.env') });

import { Settings } from '../src/models/Settings.js';
import { Trade } from '../src/models/Trade.js';

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to DB');
  
  const botStatus = await Settings.findOne({ key: 'bot_active' });
  console.log('Bot Active:', botStatus ? botStatus.value : 'Not set');

  const riskConfig = await Settings.findOne({ key: 'risk_config' });
  console.log('Risk Config:', riskConfig ? riskConfig.value : 'Not set');

  const openTrades = await Trade.find({ status: 'OPEN' });
  console.log('Open Trades:', openTrades.length);

  process.exit(0);
}
run();
