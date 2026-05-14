import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { Settings } from '../src/models/Settings.js';

async function checkSettings() {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('--- CONFIGURAÇÕES DE RISCO ATUAIS ---');
    const riskConfig = await Settings.findOne({ key: 'risk_config' });
    console.log(JSON.stringify(riskConfig?.value, null, 2));
    
    console.log('\n--- STATUS DE ATIVAÇÃO ---');
    const botStatus = await Settings.findOne({ key: 'bot_active' });
    console.log(`Bot Ativo: ${botStatus?.value}`);
    
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

checkSettings();
