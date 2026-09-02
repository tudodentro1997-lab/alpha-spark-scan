export const PLAN_LIMITS = {
  FREE: {
    monthlyCredits: 20,
    dailyCredits: 20,
    maxCoins: 3,
    historyLimit: 3,
    autoExecution: false,
    nexusAssistido: false,
    nexusCompleto: false,
    marketIntelligence: false
  },
  PLUS: {
    monthlyCredits: 260,
    dailyCredits: 52,
    maxCoins: 10,
    historyLimit: 20,
    autoExecution: false,
    nexusAssistido: false,
    nexusCompleto: false,
    marketIntelligence: true
  },
  PRO: {
    monthlyCredits: 780,
    dailyCredits: 78,
    maxCoins: 30,
    historyLimit: 100,
    autoExecution: false,
    nexusAssistido: true,
    nexusCompleto: false,
    marketIntelligence: true
  },
  ULTRA: {
    monthlyCredits: 1950,
    dailyCredits: 65,
    maxCoins: 999, // Ilimitado na prática, ou 100+
    historyLimit: 9999,
    autoExecution: true,
    nexusAssistido: true,
    nexusCompleto: true,
    marketIntelligence: true
  }
};

export const FEATURE_COSTS = {
  'analise_simples': 10,
  'analise_fundamental': 15,
  'sinal_print': 15,
  'analise_completa': 15,
  'scan_simples': 20,
  'scan_fundamental': 25,
  'scan_completo': 50,
  'scan_icos': 30,
  'backtest_basico': 100,
  'backtest_avancado': 300,
  'relatorio_premium': 50,
  'auto_signals_hourly': 5,
  'alpha_radar_hourly': 5,
  'unlock_signal': 10,
  'unlock_auto_signals': 20,
  'unlock_nexus_radar': 30,
  'unlock_pattern_hunter': 20,
  'unlock_auto_signal': 20,
  'unlock_nexus_premovement': 30
};
