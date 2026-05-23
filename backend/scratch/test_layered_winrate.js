import mongoose from 'mongoose';
import { Trade } from '../src/models/Trade.js';
import { AssetDna } from '../src/models/AssetDna.js';
import { config } from '../src/config/env.js';
import { calibrateAssetDna } from '../src/services/analysis/assetDnaProfile.js';

async function run() {
  const symbol = 'LAYER_TEST/USDT';
  console.log(`🚀 Starting verification script for Layered Winrates on symbol ${symbol}...`);

  try {
    // 1. Connect
    await mongoose.connect(config.mongoUri);
    console.log('✅ Connected to MongoDB.');

    // 2. Clean up previous test runs if any
    await Trade.deleteMany({ symbol });
    await AssetDna.deleteOne({ symbol });
    console.log('🧹 Cleaned up old test data.');

    // 3. Seed mock closed trades
    console.log('🌱 Seeding mock trades...');
    const mockTrades = [
      // Reversal Win
      {
        symbol,
        type: 'LONG',
        side: 'buy',
        amount: 1,
        entryPrice: 100,
        status: 'CLOSED',
        pnl: 10,
        closeReason: 'TAKE_PROFIT',
        tradeContext: {
          managementProfile: 'reversal',
          tradeType: 'REVERSAL_LONG'
        }
      },
      // Reversal Loss
      {
        symbol,
        type: 'SHORT',
        side: 'sell',
        amount: 1,
        entryPrice: 100,
        status: 'CLOSED',
        pnl: -5,
        closeReason: 'STOP_LOSS',
        tradeContext: {
          managementProfile: 'reversal',
          tradeType: 'REVERSAL_SHORT'
        }
      },
      // Continuation Win 1
      {
        symbol,
        type: 'LONG',
        side: 'buy',
        amount: 1,
        entryPrice: 100,
        status: 'CLOSED',
        pnl: 20,
        closeReason: 'TAKE_PROFIT',
        tradeContext: {
          managementProfile: 'trend_continuation',
          tradeType: 'LONG_CONTINUATION'
        }
      },
      // Continuation Win 2
      {
        symbol,
        type: 'LONG',
        side: 'buy',
        amount: 1,
        entryPrice: 100,
        status: 'CLOSED',
        pnl: 15,
        closeReason: 'TAKE_PROFIT',
        tradeContext: {
          managementProfile: 'trend_continuation',
          tradeType: 'PULLBACK_LONG'
        }
      },
      // Continuation Loss
      {
        symbol,
        type: 'SHORT',
        side: 'sell',
        amount: 1,
        entryPrice: 100,
        status: 'CLOSED',
        pnl: -10,
        closeReason: 'STOP_LOSS',
        tradeContext: {
          managementProfile: 'trend_continuation',
          tradeType: 'SHORT_CONTINUATION'
        }
      }
    ];

    await Trade.insertMany(mockTrades);
    console.log('✅ Mock trades successfully seeded.');

    // 4. Run calibration
    console.log('⚙️ Running calibrateAssetDna...');
    const dna = await calibrateAssetDna(symbol);
    
    console.log('\n=======================================');
    console.log('📊 VERIFICATION RESULTS: ASSET DNA PROFILE');
    console.log('=======================================');
    console.log(`Symbol:                 ${dna.symbol}`);
    console.log(`Total Trades:           ${dna.totalTrades}`);
    console.log(`Overall Winrate:        ${dna.winrate}% (Expected: 60.00%)`);
    console.log(`Reversal Trades:        ${dna.reversalTrades} (Expected: 2)`);
    console.log(`Reversal Wins:          ${dna.reversalWins} (Expected: 1)`);
    console.log(`Reversal Winrate:       ${dna.reversalWinrate}% (Expected: 50.00%)`);
    console.log(`Continuation Trades:    ${dna.continuationTrades} (Expected: 3)`);
    console.log(`Continuation Wins:      ${dna.continuationWins} (Expected: 2)`);
    console.log(`Continuation Winrate:   ${dna.continuationWinrate}% (Expected: 66.67%)`);
    console.log(`Fakeout Ratio:          ${dna.fakeoutRatio}`);
    console.log(`Average Win:            ${dna.averageWin}%`);
    console.log(`Average Loss:           ${dna.averageLoss}%`);
    console.log('=======================================\n');

    // 5. Assertions
    if (dna.totalTrades !== 5) throw new Error(`Assertion failed: expected 5 total trades, got ${dna.totalTrades}`);
    if (dna.winrate !== 60) throw new Error(`Assertion failed: expected 60% winrate, got ${dna.winrate}`);
    if (dna.reversalTrades !== 2) throw new Error(`Assertion failed: expected 2 reversal trades, got ${dna.reversalTrades}`);
    if (dna.reversalWins !== 1) throw new Error(`Assertion failed: expected 1 reversal win, got ${dna.reversalWins}`);
    if (dna.reversalWinrate !== 50) throw new Error(`Assertion failed: expected 50% reversal winrate, got ${dna.reversalWinrate}`);
    if (dna.continuationTrades !== 3) throw new Error(`Assertion failed: expected 3 continuation trades, got ${dna.continuationTrades}`);
    if (dna.continuationWins !== 2) throw new Error(`Assertion failed: expected 2 continuation wins, got ${dna.continuationWins}`);
    if (dna.continuationWinrate !== 66.67) throw new Error(`Assertion failed: expected 66.67% continuation winrate, got ${dna.continuationWinrate}`);

    console.log('✨ ALL ASSERTIONS PASSED PERFECTLY! ✨');

    // 6. Clean up test data
    await Trade.deleteMany({ symbol });
    await AssetDna.deleteOne({ symbol });
    console.log('🧹 Test data cleaned up successfully.');

  } catch (err) {
    console.error('❌ Verification failed:', err);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.');
    process.exit(0);
  }
}

run();
