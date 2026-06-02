import { icoService } from '../src/services/analysis/icoService.js';

// Simulador dos resultados de classificação da engine
function simulateClassification(item) {
  // Chamamos o método interno scoreAndSort do icoService passivamente
  const resultList = icoService.scoreAndSort([item]);
  return resultList.length > 0 ? resultList[0] : null;
}

// Bateria de Testes
const testCases = [
  {
    name: "Caso 1: Contrato Legítimo (NXP)",
    input: {
      id: "test-legitimate",
      name: "Nexus Protocol",
      symbol: "NXP",
      category: "DeFi / L2",
      blockchain: "Ethereum",
      status: "PRÉ-ICO",
      description: "Protocolo inovador de liquidez cross-chain focada em escalabilidade L2.",
      source: "DexScreener Latest",
      links: {
        website: "https://nexusprotocol.io",
        twitter: "https://x.com/nexus_proto",
        telegram: "https://t.me/nexus",
        whitepaper: "https://docs.nexusprotocol.io",
        cryptototem: "https://cryptototem.com"
      },
      security: {
        audited: true,
        auditorList: ["Certik"],
        contractAvailable: true,
        anomaliesFound: [],
        rugPullRisk: "BAIXO",
        goPlusData: {
          isHoneypot: false,
          buyTax: 0,
          sellTax: 0,
          cannotSellAll: false,
          isOpenSource: true,
          ownershipRenounced: true,
          hasMint: false,
          isScam: false
        }
      },
      metrics: {
        fundamentals: 9,
        tokenomics: 8,
        team: 8,
        engagement: 7,
        securityAndAudit: 9
      },
      risks: []
    },
    expectedVerdict: "ENTRAR FORTE"
  },
  {
    name: "Caso 2: Contrato Suspeito (MDI)",
    input: {
      id: "test-suspicious",
      name: "MoonDoge Inu",
      symbol: "MDI",
      category: "Meme",
      blockchain: "BSC",
      status: "ICO ATIVO",
      description: "Meme coin hiper-deflacionária. Promete 1000x.",
      source: "DexScreener Latest",
      links: {
        website: "http://moondoge.net",
        twitter: "https://x.com/moondoge",
        telegram: "https://t.me/moondoge",
        whitepaper: null, // Falta Whitepaper
        cryptototem: "https://cryptototem.com"
      },
      security: {
        audited: false,
        auditorList: [],
        contractAvailable: true,
        anomaliesFound: ["Código não verificado"],
        rugPullRisk: "MÉDIO",
        goPlusData: {
          isHoneypot: false,
          buyTax: 0.05,
          sellTax: 0.12, // Taxa de venda alta (>10%)
          cannotSellAll: false,
          isOpenSource: false, // Código fechado
          ownershipRenounced: false, // Dono ativo
          hasMint: true, // Mint ativo
          isScam: true // Classificado como Scam devido à taxa alta
        }
      },
      metrics: {
        fundamentals: 2,
        tokenomics: 3,
        team: 1,
        engagement: 8,
        securityAndAudit: 1
      },
      risks: ["Taxas abusivas", "Desenvolvedores com controle total"]
    },
    expectedVerdict: "RISCO CRÍTICO"
  },
  {
    name: "Caso 3: Contrato Falso (PEPEAI)",
    input: {
      id: "test-fake",
      name: "Pepe Inu AI",
      symbol: "PEPEAI",
      category: "Meme",
      blockchain: "Ethereum",
      status: "ICO ATIVO",
      description: "Pepe finds artificial intelligence.",
      source: "CoinGecko Trending",
      links: {
        website: "https://pepeai.xyz",
        twitter: "https://x.com/pepeai",
        telegram: "https://t.me/pepeai",
        whitepaper: null, // Faltam links cruciais
        cryptototem: null
      },
      security: {
        audited: false,
        auditorList: [],
        contractAvailable: false, // Contrato indisponível
        anomaliesFound: [],
        rugPullRisk: "ALTO",
        goPlusData: null // Não conseguiu obter dados on-chain
      },
      metrics: {
        fundamentals: 1,
        tokenomics: 2,
        team: 1,
        engagement: 10,
        securityAndAudit: 1
      },
      risks: []
    },
    expectedVerdict: "ALTO RISCO" // por conta de isScamSuspicion ou score baixo
  }
];

function runTests() {
  console.log("=== INICIANDO BATERIA DE TESTES DE CLASSIFICAÇÃO ===");
  testCases.forEach((tc) => {
    console.log(`\nTesting: ${tc.name}`);
    const res = simulateClassification(tc.input);
    console.log(`- Verdict Esperado: ${tc.expectedVerdict}`);
    if (!res) {
      console.log(`- Verdict Obtido: ALTO RISCO (DESCARTADO DO SCOREBOARD)`);
      const passed = tc.expectedVerdict === "ALTO RISCO";
      console.log(`- Acertou? ${passed ? "SIM ✅" : "NÃO ❌"}`);
    } else {
      console.log(`- Verdict Obtido: ${res.verdict}`);
      console.log(`- Score Calculado: ${res.score}/10`);
      console.log(`- Links Ausentes: [${res.missingLinks.join(', ')}]`);
      console.log(`- Risco de Rugpull: ${res.security.rugPullRisk}`);
      const passed = res.verdict === tc.expectedVerdict;
      console.log(`- Acertou? ${passed ? "SIM ✅" : "NÃO ❌"}`);
    }
  });
  console.log("\n=== FIM DOS TESTES ===");
}

runTests();
