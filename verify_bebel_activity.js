import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const MONGO_URI = process.env.MONGO_URI;

async function verify() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected!');

    // Check Settings
    const Settings = mongoose.model('Settings', new mongoose.Schema({ key: String, value: mongoose.Schema.Types.Mixed }));
    const botActive = await Settings.findOne({ key: 'bot_active' });
    const scanInterval = await Settings.findOne({ key: 'scan_interval' });
    
    console.log('\n--- CONFIGURAÇÃO ---');
    console.log('Bebel Ativa (bot_active):', botActive?.value);
    console.log('Intervalo de Varredura (min):', scanInterval?.value);

    // Check BotLogs
    const BotLog = mongoose.model('BotLog', new mongoose.Schema({ type: String, message: String, timestamp: Date }, { collection: 'botlogs' }));
    const lastLogs = await BotLog.find().sort({ timestamp: -1 }).limit(10);
    
    console.log('\n--- ÚLTIMOS LOGS DA BEBEL ---');
    if (lastLogs.length === 0) {
      console.log('Nenhum log encontrado.');
    } else {
      lastLogs.forEach(log => {
        console.log(`[${log.timestamp.toISOString()}] ${log.type}: ${log.message}`);
      });
    }

    // Check Trades
    const Trade = mongoose.model('Trade', new mongoose.Schema({ symbol: String, status: String, createdAt: Date }, { collection: 'trades' }));
    const lastTrades = await Trade.find().sort({ createdAt: -1 }).limit(5);

    console.log('\n--- ÚLTIMOS TRADES ---');
    if (lastTrades.length === 0) {
      console.log('Nenhum trade encontrado.');
    } else {
      lastTrades.forEach(t => {
        console.log(`[${t.createdAt?.toISOString() || 'N/A'}] ${t.symbol}: ${t.status}`);
      });
    }

    // Check Assets (Sinais do Scanner)
    const Asset = mongoose.model('Asset', new mongoose.Schema({ symbol: String, updatedAt: Date }, { collection: 'assets' }));
    const lastAssets = await Asset.find().sort({ updatedAt: -1 }).limit(5);

    console.log('\n--- ÚLTIMOS SINAIS DO SCANNER ---');
    if (lastAssets.length === 0) {
      console.log('Nenhum sinal encontrado.');
    } else {
      lastAssets.forEach(a => {
        console.log(`[${a.updatedAt?.toISOString() || 'N/A'}] ${a.symbol}`);
      });
    }

    await mongoose.disconnect();
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

verify();
