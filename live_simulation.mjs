import axios from 'axios';
import * as analysisService from './backend/src/services/analysis/index.js';
import { exchange } from './backend/src/services/exchange.js';
import fs from 'fs';

/**
 * ═══════════════════════════════════════════════════════
 *   ALPHA SPARK — LIVE PAPER TRADING (v2.1)
 *   Início: R$ 100,00 | Alavancagem: 3x
 * ═══════════════════════════════════════════════════════
 */

let balance = 100.00;
let openTrades = [];
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT'];
const LOG_FILE = 'simulacao_ao_vivo.txt';

// Inicializa o arquivo de log
fs.writeFileSync(LOG_FILE, `=== SIMULAÇÃO AO VIVO ALPHA SPARK (Paper Trading) ===\nInício: ${new Date().toLocaleString()}\nSaldo Inicial: R$ ${balance.toFixed(2)}\n\n`);

async function runLiveStep() {
    console.log(`\n[${new Date().toLocaleTimeString()}] 🔍 Varrendo mercado em tempo real...`);
    
    for (const symbol of SYMBOLS) {
        try {
            // 1. Coletar dados reais da Binance
            const base = symbol.replace('USDT', '');
            const assetObj = { base, source: 'binance', volume24h: 0 };
            
            // Simulamos o fetch de dados reais
            const [k5m, k15m, k1h, k4h, k1d] = await Promise.all([
                fetchKlines(symbol, '5m'),
                fetchKlines(symbol, '15m'),
                fetchKlines(symbol, '1h'),
                fetchKlines(symbol, '4h'),
                fetchKlines(symbol, '1d')
            ]);

            const ticker = k1h[k1h.length - 1];
            const analysisData = {
                ticker: { lastPrice: ticker.close, priceChangePercent: 0 },
                klines5m: k5m, klines15m: k15m, klines1h: k1h, klines4h: k4h, klines1d: k1d,
                derivatives: { fundingRate: 0, openInterest: 0 }
            };

            // 2. Rodar o Motor v2.1
            const analysis = await analysisService.analyzeAsset(symbol, analysisData, 'binance', 'spot', '1h');
            
            if (!analysis) {
                console.log(`   > ${symbol}: Falha na análise.`);
                continue;
            }

            const score = analysis.confidenceScore || 0;
            const signal = analysis.signal || 'Aguardar';

            console.log(`   > ${symbol}: Score ${score} | Sinal: ${signal}`);

            // 3. Lógica de Entrada (Elite: Score >= 80)
            if (score >= 80 && signal !== 'Aguardar' && signal !== 'NO_TRADE' && !openTrades.find(t => t.symbol === symbol)) {
                executeEntry(analysis);
            }

        } catch (err) {
            console.error(`Erro ao analisar ${symbol}:`, err.message);
        }
    }

    // 4. Gerenciar Trades Abertos
    updateOpenTrades();
}

function executeEntry(analysis) {
    const risk = balance * 0.10; // Arrisca 10% do saldo por trade (Simulado)
    const entryPrice = analysis.price;
    const stopLoss = analysis.tradeStrategy.stopLoss;
    const tp1 = analysis.tradeStrategy.takeProfit1;

    const trade = {
        symbol: analysis.symbol,
        side: analysis.signal,
        entryPrice,
        stopLoss,
        tp1,
        amount: risk,
        timestamp: new Date()
    };

    openTrades.push(trade);
    const msg = `🚀 [ENTRADA] ${analysis.signal} em ${analysis.symbol} @ R$ ${entryPrice.toFixed(4)} | Alvo: ${tp1} | SL: ${stopLoss}\n`;
    fs.appendFileSync(LOG_FILE, msg);
    console.log(msg);
}

async function updateOpenTrades() {
    // Em uma simulação de 1 rodada, apenas verificamos o preço atual contra TP/SL
    // Como estamos rodando "agora", vamos apenas manter os trades abertos para a próxima rodada
}

async function fetchKlines(symbol, interval) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=100`;
    const { data } = await axios.get(url);
    return data.map(d => ({
        timestamp: d[0],
        open: parseFloat(d[1]),
        high: parseFloat(d[2]),
        low: parseFloat(d[3]),
        close: parseFloat(d[4]),
        volume: parseFloat(d[5])
    }));
}

// Rodar o loop
console.log("Iniciando Radar Alpha Spark v2.1...");
runLiveStep();
setInterval(runLiveStep, 1000 * 60 * 5); // A cada 5 minutos
