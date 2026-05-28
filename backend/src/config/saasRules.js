export const PLAN_LIMITS = {
  FREE: {
    monthlyCredits: 25,
    maxCoins: 3,
    historyLimit: 3,
    autoExecution: false,
    nexusAssistido: false,
    nexusCompleto: false
  },
  PLUS: {
    monthlyCredits: 100,
    maxCoins: 10,
    historyLimit: 20,
    autoExecution: false,
    nexusAssistido: false,
    nexusCompleto: false
  },
  PRO: {
    monthlyCredits: 300,
    maxCoins: 30,
    historyLimit: 100,
    autoExecution: false,
    nexusAssistido: true,
    nexusCompleto: false
  },
  ULTRA: {
    monthlyCredits: 1500,
    maxCoins: 999, // Ilimitado na prática, ou 100+
    historyLimit: 9999,
    autoExecution: true,
    nexusAssistido: true,
    nexusCompleto: true
  }
};

export const FEATURE_COSTS = {
  'analise_simples': 5,
  'analise_completa': 15,
  'scan_simples': 20,
  'scan_completo': 50,
  'backtest_basico': 100,
  'backtest_avancado': 300,
  'relatorio_premium': 50
};
