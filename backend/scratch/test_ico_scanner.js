import { icoService } from '../src/services/analysis/icoService.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function run() {
  console.log('🚀 Running ICO Scanner test...');
  try {
    const icos = await icoService.getICOs();
    console.log(`\n✅ Done! Total ICOs found: ${icos.length}`);
    if (icos.length > 0) {
      console.log('Sample ICO project:', JSON.stringify(icos[0], null, 2));
      const cgCoins = icos.filter(item => item.source === 'CoinGecko Trending');
      console.log(`\nCoinGecko Trending projects found: ${cgCoins.length}`);
      cgCoins.forEach(coin => {
        console.log(`- ${coin.name} (${coin.symbol}): Score: ${coin.score}, Verdict: ${coin.verdict}`);
      });
    }
  } catch (err) {
    console.error('❌ Error during ICO scan:', err);
  }
}

run();
