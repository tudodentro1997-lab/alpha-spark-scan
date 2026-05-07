import mongoose from 'mongoose';
import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.join(__dirname, '../../.env') });

import { TradeHistory } from '../src/models/TradeHistory.js';
import { Trade } from '../src/models/Trade.js';

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to DB');
  const res = await TradeHistory.deleteMany({});
  console.log('Deleted TradeHistory:', res);
  process.exit(0);
}
run();
