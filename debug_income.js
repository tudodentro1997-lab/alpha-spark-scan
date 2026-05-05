import dotenv from 'dotenv';
dotenv.config({ path: './backend/.env' });

import mongoose from 'mongoose';
import { exchange } from './backend/src/services/exchange.js';

async function debugIncome() {
  await mongoose.connect(process.env.MONGO_URI);
  
  // Re-refresh clients now that ENV is loaded
  exchange.refreshClients();
  await exchange.initExchange();
  
  const client = exchange.binanceFutures;
  console.log('Buscando income events...');
  
  try {
    const res = await client.fapiPrivateGetIncome({ incomeType: 'REALIZED_PNL', limit: 10 });
    console.log(`Encontrados ${res.length} eventos.`);
    console.log(JSON.stringify(res, null, 2));
  } catch (e) {
    console.error('Erro ao buscar income:', e.message);
  }
  
  await mongoose.disconnect();
}

debugIncome().catch(console.error);
