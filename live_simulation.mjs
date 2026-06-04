import axios from 'axios';
import * as analysisService from './backend/src/services/analysis/index.js';
import { exchange } from './backend/src/services/exchange.js';
import { telegramService } from './backend/src/services/telegramService.js';
import fs from 'fs';

const sendTelegramMessage = (text) => telegramService.sendMessage(text, 'Markdown');

/**
 * ═══════════════════════════════════════════════════════
 *   ALPHA SPARK — LIVE PAPER TRADING (v2.1)
 *   Início: R$ 100,00 | Alavancagem: 3x
 * ═══════════════════════════════════════════════════════
 */

let balance = 100.00;
let totalProfit = 0;
let openTrades = [];
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'AVAXUSDT'];
const LOG_FILE = 'simulacao_ao_vivo.txt';
const TELEMETRY_FILE = 'telemetria_ao_vivo.json';

let telemetry = {
  startedAt: new Date().toISOString(),
  initialBalance: 100.00,
  currentBalance: 100.00,
  totalTrades: 0,
  wins: 0,
  losses: 0,
  winRate: 0,
  totalPnL: 0,
  maxDrawdown: 0,
  peakBalance: 100.00,
  closedTrades: []
};

// Inicializa o arquivo de log e telemetria
fs.writeFileSync(LOG_FILE, `=== SIMULAÇÃO AO VIVO ALPHA SPARK (Paper Trading) ===\nInício: ${new Date().toLocaleString()}\nSaldo Inicial: R$ ${balance.toFixed(2)}\n\n`);
fs.writeFileSync(TELEMETRY_FILE, JSON.stringify(telemetry, null, 2));

async function runLiveStep() {
    console.log(`\n[${new Date().toLocaleTimeString()}] 🔍 Varrendo mercado em tempo real...`);
    const currentPrices = {};
    
    for (const symbol of SYMBOLS) {
        try {
            // 1. Coletar dados reais da Binance
            const base = symbol.replace('USDT', '');
            
            // Simulamos o fetch de dados reais
            const [k5m, k15m, k1h, k4h, k1d] = await Promise.all([
                fetchKlines(symbol, '5m'),
                fetchKlines(symbol, '15m'),
                fetchKlines(symbol, '1h'),
                fetchKlines(symbol, '4h'),
                fetchKlines(symbol, '1d')
            ]);

            const ticker = k1h[k1h.length - 1];
            currentPrices[symbol] = ticker.close;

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
    updateOpenTrades(currentPrices);
}

async function executeEntry(analysis) {
    const risk = balance * 0.10; // Arrisca 10% do saldo por trade (Simulado)
    const entryPrice = analysis.price || 0;
    const stopLoss = analysis.tradeStrategy?.stopLoss || (entryPrice * 0.95);
    const tp1 = analysis.tradeStrategy?.takeProfit || (entryPrice * 1.05);

    const trade = {
        symbol: (analysis.symbol || 'UNKNOWN').replace('USDT', '') + 'USDT',
        side: analysis.signal || 'Long',
        entryPrice,
        stopLoss,
        tp1,
        amount: risk,
        timestamp: new Date()
    };

    openTrades.push(trade);
    const msg = `🚀 [ENTRADA] ${trade.side} em ${trade.symbol} @ R$ ${entryPrice.toFixed(4)} | Alvo: ${trade.tp1.toFixed(4)} | SL: ${trade.stopLoss.toFixed(4)}\n`;
    fs.appendFileSync(LOG_FILE, msg);
    console.log(msg);

    // Telegram
    await sendTelegramMessage(`🚀 *Alpha Spark: Nova Entrada*\n\n💰 *${trade.symbol}* — ${trade.side}\n📊 Entrada: \`$${entryPrice.toFixed(4)}\`\n🎯 Alvo: \`$${trade.tp1.toFixed(4)}\`\n🛑 SL: \`$${trade.stopLoss.toFixed(4)}\``);
}

async function updateOpenTrades(currentPrices) {
    for (let i = openTrades.length - 1; i >= 0; i--) {
        const trade = openTrades[i];
        const currentPrice = currentPrices[trade.symbol];
        
        if (!currentPrice) continue;

        let partialClosed = false;
        let closed = false;
        let pnl = 0;
        let reason = '';

        if (trade.side === 'Long' || trade.side === 'BUY') {
            // Check for TP1 (Partial)
            if (currentPrice >= trade.tp1 && !trade.isBreakEven) {
                partialClosed = true;
                pnl = (trade.tp1 - trade.entryPrice) / trade.entryPrice * (trade.amount / 2);
                trade.amount /= 2; // Keep half
                trade.stopLoss = trade.entryPrice; // Move SL to Entry
                trade.isBreakEven = true;
                reason = 'TP1 Atingido (Parcial 50% + Break Even)';
            } 
            // Check for Full Exit (Final SL or already at BE)
            else if (currentPrice <= trade.stopLoss) {
                closed = true;
                pnl = (trade.stopLoss - trade.entryPrice) / trade.entryPrice * trade.amount;
                reason = trade.isBreakEven ? 'Stop Loss no Zero (BE) Atingido' : 'Stop Loss Atingido';
            }
        } else if (trade.side === 'Short' || trade.side === 'SELL') {
            // Check for TP1 (Partial)
            if (currentPrice <= trade.tp1 && !trade.isBreakEven) {
                partialClosed = true;
                pnl = (trade.entryPrice - trade.tp1) / trade.entryPrice * (trade.amount / 2);
                trade.amount /= 2;
                trade.stopLoss = trade.entryPrice;
                trade.isBreakEven = true;
                reason = 'TP1 Atingido (Short Parcial 50% + Break Even)';
            } 
            else if (currentPrice >= trade.stopLoss) {
                closed = true;
                pnl = (trade.entryPrice - trade.stopLoss) / trade.entryPrice * trade.amount;
                reason = trade.isBreakEven ? 'Stop Loss no Zero (BE) Atingido' : 'Stop Loss Atingido';
            }
        }

        if (partialClosed || closed) {
            balance += pnl;
            totalProfit += pnl;
            const msg = `🏁 [${partialClosed ? 'PARCIAL' : 'SAIDA'}] ${trade.symbol} @ R$ ${currentPrice.toFixed(4)} | PNL: R$ ${pnl.toFixed(2)} | Motivo: ${reason}\n💰 [SALDO] R$ ${balance.toFixed(2)} | Lucro Total: R$ ${totalProfit.toFixed(2)}\n`;
            fs.appendFileSync(LOG_FILE, msg);
            console.log(msg);

            // Update telemetry
            telemetry.currentBalance = balance;
            telemetry.totalPnL = totalProfit;
            if (closed) {
                telemetry.totalTrades += 1;
                if (pnl >= 0) {
                    telemetry.wins += 1;
                } else {
                    telemetry.losses += 1;
                }
                telemetry.winRate = (telemetry.wins / telemetry.totalTrades) * 100;
                telemetry.closedTrades.push({
                    symbol: trade.symbol,
                    side: trade.side,
                    entryPrice: trade.entryPrice,
                    exitPrice: currentPrice,
                    pnl,
                    reason,
                    timestamp: new Date().toISOString()
                });
            }
            if (balance > telemetry.peakBalance) {
                telemetry.peakBalance = balance;
            }
            const drawdown = ((telemetry.peakBalance - balance) / telemetry.peakBalance) * 100;
            if (drawdown > telemetry.maxDrawdown) {
                telemetry.maxDrawdown = drawdown;
            }
            fs.writeFileSync(TELEMETRY_FILE, JSON.stringify(telemetry, null, 2));

            // Telegram
            const emoji = pnl >= 0 ? "✅" : "❌";
            await sendTelegramMessage(`${emoji} *Alpha Spark: ${partialClosed ? 'Saída Parcial' : 'Trade Encerrado'}*\n\n💰 *${trade.symbol}* — ${trade.side}\n📊 Preço: \`$${currentPrice.toFixed(4)}\`\n📈 P&L: *R$ ${pnl.toFixed(2)}*\n📉 Motivo: ${reason}\n\n💵 *Saldo Atual: R$ ${balance.toFixed(2)}*`);

            if (closed) openTrades.splice(i, 1);
        }
    }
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
sendTelegramMessage(`📡 *Alpha Spark Bot Online*\n\nIniciando monitoramento de mercado...\nSaldo: R$ ${balance.toFixed(2)}\nAtivos: ${SYMBOLS.join(', ')}`);
runLiveStep();
setInterval(runLiveStep, 1000 * 60 * 5); // A cada 5 minutos


