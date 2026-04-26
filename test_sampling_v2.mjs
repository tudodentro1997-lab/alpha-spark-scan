import fetch from 'node-fetch';
import * as indicators  from './backend/src/services/analysis/indicators.js';
import * as smartMoney  from './backend/src/services/analysis/smartMoney.js';
import { detectReversal } from './backend/src/services/analysis/reversalDetector.js';
import { getMultiTFReversalConfluence } from './backend/src/services/analysis/multiTFConfluence.js';
import { institutionalConfluence } from './backend/src/services/analysis/institutionalConfluence.js';
import { institutionalShortConfluence } from './backend/src/services/analysis/institutionalShortConfluence.js';

async function runTest() {
  console.log("🚀 Iniciando Teste de Amostragem Alpha Spark v2...");
  const symbol = 'BTCUSDT';
  const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1h&limit=1000`;
  const res = await fetch(url);
  const data = await res.json();
  const klines = data.map(d => ({
    open: parseFloat(d[1]), high: parseFloat(d[2]), low: parseFloat(d[3]), close: parseFloat(d[4]), volume: parseFloat(d[5])
  }));

  let matches = 0;
  let wins = 0;

  for (let i = 200; i < klines.length - 24; i++) {
    const closed = klines.slice(0, i);
    const last = closed[closed.length - 1];
    
    // Resample 4h
    const closed4h = [];
    for(let j=0; j<closed.length; j+=4) {
      const slice = closed.slice(j, j+4);
      if(slice.length < 4) continue;
      closed4h.push({
        open: slice[0].open, 
        high: Math.max(...slice.map(s => s.high)),
        low: Math.min(...slice.map(s => s.low)),
        close: slice[slice.length-1].close,
        volume: slice.reduce((a,b) => a+b.volume, 0)
      });
    }

    const adxData = indicators.calcADX(closed);
    const stage2 = smartMoney.detectLiquidity(closed) || { stopHuntDetected: false };
    const stage3 = smartMoney.detectSmartMoneyZones(closed) || { orderBlocks: [], fairValueGaps: [] };
    const stage4 = { derivativesScore: 0 };
    const stage5 = { dominantPattern: null };
    const stage6 = { score: 0 };

    const stages = {
        stage1: smartMoney.detectStructure(closed, '1h'),
        stage1_4h: smartMoney.detectStructure(closed4h, '4h'),
        stage2, stage3, stage4, stage5, stage6,
        adx: adxData
    };

    const score = smartMoney.calculateFinalScore(stages, closed, { stage1_4h: stages.stage1_4h }, indicators.calcMACD(closed.map(k=>k.close)), null);
    
    if (score >= 6.0) {
        matches++;
        // Simular trade
        const ai = smartMoney.getAiSignal(closed, null, null, null, score, stages, '1h', null);
        if (ai.signal !== 'NO_TRADE') {
            console.log(`[MATCH] Index: ${i} | Score: ${score} | Signal: ${ai.signal}`);
            console.log(`      > Entry: ${ai.entry.toFixed(2)} | SL: ${ai.stopLoss.toFixed(2)} | TP1: ${ai.takeProfit1.toFixed(2)}`);
            
            const future = klines.slice(i, i + 24);
            let result = "NOT_FILLED";
            let filled = false;

            for (const f of future) {
                // Check if filled (pullback hit)
                if (!filled) {
                    if (ai.signal === 'LONG' && f.low <= ai.entry) filled = true;
                    if (ai.signal === 'SHORT' && f.high >= ai.entry) filled = true;
                }

                if (filled) {
                    if (ai.signal === 'LONG') {
                        if (f.high >= ai.takeProfit1) { result = "WIN"; break; }
                        if (f.low <= ai.stopLoss) { result = "STOP_LOSS"; break; }
                    } else {
                        if (f.low <= ai.takeProfit1) { result = "WIN"; break; }
                        if (f.high >= ai.stopLoss) { result = "STOP_LOSS"; break; }
                    }
                    result = "EXPIRED";
                }
            }
            console.log(`      > Result: ${result}`);
            if (result === "WIN") wins++;
        }
    }
  }

  console.log(`\n📊 Resumo do Teste:`);
  console.log(`Total de velas analisadas: ${klines.length - 200}`);
  console.log(`Sinais encontrados: ${matches}`);
  console.log(`Vitórias (TP1): ${wins}`);
  console.log(`Winrate: ${matches > 0 ? (wins/matches*100).toFixed(1) : 0}%`);
}

runTest();
