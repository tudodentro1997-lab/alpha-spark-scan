import 'dotenv/config';
import { exchange } from './backend/src/services/exchange.js';

async function test() {
  await exchange.initExchange();
  const client = exchange.binanceFutures;
  try {
    const income = await client.fapiPrivateGetIncome({ incomeType: 'REALIZED_PNL', limit: 10 });
    console.log(income);
  } catch (e) {
    console.error(e.message);
  }
  process.exit(0);
}
test();
