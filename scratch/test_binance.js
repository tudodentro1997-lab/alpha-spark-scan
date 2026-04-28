import dotenv from 'dotenv';
import ccxt from 'ccxt';
import path from 'path';

// Load env from backend directory
dotenv.config({ path: path.resolve('./backend/.env') });

async function testBinance() {
  console.log("🔄 Verificando conexão e chaves da Binance...");
  
  const apiKey = process.env.BINANCE_API_KEY;
  const secret = process.env.BINANCE_API_SECRET;

  if (!apiKey || !secret) {
    console.error("❌ ERRO: BINANCE_API_KEY ou BINANCE_API_SECRET não encontradas no arquivo backend/.env");
    return;
  }

  try {
    const exchange = new ccxt.binance({
      apiKey: apiKey,
      secret: secret,
      enableRateLimit: true,
      options: { defaultType: 'future' }
    });

    console.log("✅ Chaves encontradas. Tentando buscar saldo de Futuros (USDT-M)...");
    
    const balance = await exchange.fetchBalance({ type: 'future' });
    const usdtBalance = balance.total.USDT || 0;
    
    console.log(`✅ Conexão BEM SUCEDIDA!`);
    console.log(`💰 Saldo Disponível em Futuros: $${usdtBalance.toFixed(2)} USDT`);
    console.log(`🚦 Modo Atual do Robô: ${process.env.TRADING_MODE === 'REAL' ? '🔥 REAL (Cuidado!)' : '🛡️ SIMULAÇÃO'}`);
    
  } catch (error) {
    console.error(`❌ FALHA NA CONEXÃO OU CHAVES INVÁLIDAS:`);
    console.error(error.message);
    if (error.message.includes('Invalid API-key')) {
      console.log("👉 DICA: Verifique se você copiou a chave correta e se habilitou 'Futures Trading' nas restrições da API na Binance.");
    }
  }
}

testBinance();
