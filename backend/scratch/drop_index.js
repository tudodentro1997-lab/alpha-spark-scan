import mongoose from 'mongoose';
import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.join(__dirname, '../../.env') });

import { TradeHistory } from '../src/models/TradeHistory.js';

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to DB');
  try {
    await TradeHistory.collection.dropIndex('tradeId_1');
    console.log('Index tradeId_1 dropped successfully!');
  } catch (err) {
    if (err.code === 27) {
      console.log('Index does not exist. No action needed.');
    } else {
      console.error('Error dropping index:', err.message);
    }
  }
  process.exit(0);
}
run();
