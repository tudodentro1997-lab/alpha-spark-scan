import { connectDB } from './src/config/db.js';
import { Settings } from './src/models/Settings.js';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

async function check() {
  try {
    await connectDB();
    const interval = await Settings.findOne({ key: 'scan_interval' });
    const botActive = await Settings.findOne({ key: 'bot_active' });
    const scanConfig = await Settings.findOne({ key: 'scan_config' });
    
    console.log('--- DATABASE STATUS ---');
    console.log('scan_interval:', interval);
    console.log('bot_active:', botActive);
    console.log('scan_config:', JSON.stringify(scanConfig, null, 2));
    console.log('-----------------------');
    
    await mongoose.connection.close();
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

check();
