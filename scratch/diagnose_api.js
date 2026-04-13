import fetch from 'node-fetch';

async function diagnose() {
  const symbol = 'SOL';
  const url = `http://localhost:3001/api/market/analyze/${symbol}`;
  
  console.log(`🔍 Diagnosticando análise para: ${symbol}`);
  console.log(`🔗 URL: ${url}`);

  try {
    const response = await fetch(url);
    const data = await response.json();
    
    if (!response.ok) {
      console.error("❌ ERRO NA API:", data);
      return;
    }

    console.log("✅ ANÁLISE BEM SUCEDIDA!");
    console.log("Score:", data.confidenceScore);
    console.log("Direção:", data.signalDirection);
    console.log("Preço:", data.currentPrice);
    console.log("Indicadores:", Object.keys(data));
  } catch (error) {
    console.error("❌ FALHA DE CONEXÃO OU CRASH:", error.message);
  }
}

diagnose();
