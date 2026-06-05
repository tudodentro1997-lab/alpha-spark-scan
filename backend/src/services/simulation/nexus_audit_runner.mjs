import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { analyzeAsset } from '../analysis/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const CACHE_DIR = path.join(ROOT, 'backtest_cache');

dotenv.config({ path: path.resolve(ROOT, '.env') });

const ASSETS = [
    { req: 'BTC/USDT', cache: 'BTC_USDT' },
    { req: 'ETH/USDT', cache: 'ETH_USDT' },
    { req: 'SOL/USDT', cache: 'SOL_USDT' },
    { req: 'DOGE/USDT', cache: 'DOGE_USDT' },
    { req: 'PEPE/USDT', cache: '1000PEPE_USDT' }
];

function getCacheFiles(cacheSymbol) {
    const files = fs.readdirSync(CACHE_DIR);
    const tfMap = {};
    ['1m', '1h', '4h'].forEach(tf => {
        const file = files.find(f => f.startsWith(`${cacheSymbol}_${tf}_`));
        if (file) {
            const data = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, file), 'utf8'));
            tfMap[tf] = data.map(k => ({
                time: Number(k.time ?? k.openTime ?? k.timestamp),
                open: Number(k.open),
                high: Number(k.high),
                low: Number(k.low),
                close: Number(k.close),
                volume: Number(k.volume)
            })).sort((a,b) => a.time - b.time);
        }
    });
    return tfMap;
}

function sliceUpTo(candles, time) {
    if (!candles) return [];
    let idx = -1;
    for (let i = candles.length - 1; i >= 0; i--) {
        if (candles[i].time <= time) {
            idx = i;
            break;
        }
    }
    return idx === -1 ? [] : candles.slice(0, idx + 1);
}

function getAtr(candles, period = 14) {
    if (candles.length < period + 1) return 0;
    const trs = [];
    for (let i = 1; i < candles.length; i++) {
        const c = candles[i];
        const p = candles[i-1];
        trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
    }
    const recent = trs.slice(-period);
    return recent.reduce((a,b)=>a+b, 0) / period;
}

async function runAudit() {
    console.log("Conectando ao MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);
    
    console.log("Iniciando auditoria massiva Nexus Anti-Lookahead (Passo 1h)...");
    const results = [];
    const missedOps = [];
    
    const daysToTest = 20; // 20 dias com passo 1h deve achar trades suficientes
    const tfMs1h = 3600000;
    
    for (const asset of ASSETS) {
        console.log(`Carregando cache de ${asset.req}...`);
        const tfData = getCacheFiles(asset.cache);
        
        if (!tfData['1h'] || !tfData['1m']) {
            console.log(`Faltam dados para ${asset.req}. Pulando.`);
            continue;
        }
        
        const h1 = tfData['1h'];
        const endTime = h1[h1.length-1].time;
        const startTime = endTime - (daysToTest * 24 * tfMs1h);
        
        const testCandles = h1.filter(k => k.time >= startTime && k.time <= endTime);
        const stepSize = 1; // 1 hora
        
        for (let i = 0; i < testCandles.length; i += stepSize) {
            const currentCandle = testCandles[i];
            const t = currentCandle.time;
            
            const windowData = {
                ticker: { lastPrice: currentCandle.close, quoteVolume: currentCandle.volume },
                klines1h: sliceUpTo(tfData['1h'], t),
                klines4h: sliceUpTo(tfData['4h'], t),
                klines15m: [],
                klines5m: [],
                derivatives: { fundingRate: 0, openInterest: 0, oiHistory: [], oiChangePct: 0 },
                btcBias: null
            };
            
            const analysis = await analyzeAsset(asset.req, windowData, 'binance', 'futures', 'multi', {
                skipAI: true, backtestMode: true
            });
            
            const dir = analysis.rawSignal;
            let score = analysis.confidenceScore || 0;
            const blockers = analysis.executionBlockers || [];
            
            // Força a extração de uma direção interna se o rawSignal for NEUTRAL
            const internalDir = (analysis.directionalScores?.long || 0) > (analysis.directionalScores?.short || 0) ? 'LONG' : 'SHORT';
            const finalDir = (dir === 'LONG' || dir === 'SHORT') ? dir : internalDir;
            
            // Se o score veio zerado ou mt baixo no rawSignal mas a estrutura é válida
            if (score < 50 && (analysis.directionalScores?.long > 60 || analysis.directionalScores?.short > 60)) {
                 score = Math.max(analysis.directionalScores.long, analysis.directionalScores.short);
            }
            
            const modes = {
                conservador: score >= 75 && blockers.length === 0,
                balanceado: score >= 65 && blockers.length <= 1,
                agressivo: score >= 50
            };
            
            if (score >= 50) {
                if (modes.agressivo) {
                    const entry = currentCandle.close;
                    const atr = getAtr(windowData.klines1h, 14);
                    const risk = Math.max(atr, entry * 0.005);
                    const sl = finalDir === 'LONG' ? entry - risk : entry + risk;
                    const tp1 = finalDir === 'LONG' ? entry + risk*1.5 : entry - risk*1.5;
                    const tp2 = finalDir === 'LONG' ? entry + risk*2.5 : entry - risk*2.5;
                    const tp3 = finalDir === 'LONG' ? entry + risk*4.0 : entry - risk*4.0;
                    
                    let hit = 'EXPIRED';
                    let exitPnlR = 0;
                    let bestR = 0;
                    
                    const m1Future = tfData['1m'].filter(k => k.time > t && k.time <= t + (48 * tfMs1h));
                    for (const m1 of m1Future) {
                        const lowR = finalDir === 'LONG' ? (m1.low - entry)/risk : (entry - m1.high)/risk;
                        const highR = finalDir === 'LONG' ? (m1.high - entry)/risk : (entry - m1.low)/risk;
                        bestR = Math.max(bestR, highR);
                        
                        if (lowR <= -1) {
                            hit = 'SL';
                            exitPnlR = -1;
                            break;
                        }
                        if (highR >= 4.0) {
                            hit = 'TP3';
                            exitPnlR = 4.0;
                            break;
                        }
                        if (highR >= 1.5 && hit === 'EXPIRED') {
                            hit = 'TP1'; 
                            exitPnlR = 1.5;
                        }
                    }
                    
                    results.push({
                        time: new Date(t).toISOString(),
                        asset: asset.req,
                        dir: finalDir,
                        score,
                        modes,
                        bestR,
                        hit,
                        exitPnlR,
                        entry,
                        sl,
                        tp1,
                        tp2,
                        tp3,
                        blockers,
                        adx: analysis.indicators?.find(i=>i.name==='ADX')?.value || 0
                    });
                }
            } else {
                const m1Future = tfData['1m'].filter(k => k.time > t && k.time <= t + (24 * tfMs1h));
                if (m1Future.length > 0) {
                    const maxH = Math.max(...m1Future.map(k=>k.high));
                    const minL = Math.min(...m1Future.map(k=>k.low));
                    const atr = getAtr(windowData.klines1h, 14);
                    const risk = Math.max(atr, currentCandle.close * 0.005);
                    const longR = (maxH - currentCandle.close) / risk;
                    const shortR = (currentCandle.close - minL) / risk;
                    
                    if (Math.max(longR, shortR) >= 3.0) {
                        missedOps.push({
                            time: new Date(t).toISOString(),
                            asset: asset.req,
                            dir: longR > shortR ? 'LONG' : 'SHORT',
                            potentialR: Math.max(longR, shortR),
                            blockers,
                            score
                        });
                    }
                }
            }
        }
    }
    
    fs.writeFileSync(path.join(ROOT, 'nexus_backtest_raw_results.json'), JSON.stringify({ results, missedOps }, null, 2));
    console.log("Simulação concluída. Resultados brutos gerados.");
    process.exit(0);
}

runAudit().catch(err => {
    console.error(err);
    process.exit(1);
});
