import mongoose from 'mongoose';
import { Settings } from './src/models/Settings.js';
import { config } from './src/config/env.js';

async function check() {
  try {
    await mongoose.connect(config.mongodbUri);
    console.log('--- DATABASE STATUS ---');
    const keys = ['scan_interval', 'bot_active', 'scan_config', 'risk_per_trade', 'risk_config'];
    for (const key of keys) {
      const setting = await Settings.findOne({ key });
      console.log(`${key}:`, setting ? JSON.stringify(setting, null, 2) : 'Not found');
    }
    console.log('-----------------------');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

check();
