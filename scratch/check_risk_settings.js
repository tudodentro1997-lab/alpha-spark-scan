import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const MONGO_URI = process.env.MONGO_URI;

async function check() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected!');

    const Settings = mongoose.model('Settings', new mongoose.Schema({ key: String, value: mongoose.Schema.Types.Mixed }));
    
    const riskConfig = await Settings.findOne({ key: 'risk_config' });
    const riskPerTrade = await Settings.findOne({ key: 'risk_per_trade' });
    const tradingMode = await Settings.findOne({ key: 'trading_mode' });

    console.log('\n--- RISK SETTINGS ---');
    console.log('risk_config:', JSON.stringify(riskConfig?.value, null, 2));
    console.log('risk_per_trade:', riskPerTrade?.value);
    console.log('trading_mode:', tradingMode?.value);

    await mongoose.disconnect();
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

check();
