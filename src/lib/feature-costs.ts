export const FEATURE_COSTS = {
  manualAnalysis: 10,
  fundamentalAnalysis: 15,
  screenshotSignal: 15,
  globalScan: 20,
  fundamentalHoldScan: 25,
  icoScan: 30,
  unlockAutoSignalOverview: 20,
  unlockNexusRadarOverview: 30,
  unlockPatternHunter: 20,
  // Chaves em snake_case para compatibilidade direta com o backend
  analise_simples: 10,
  analise_fundamental: 15,
  sinal_print: 15,
  scan_simples: 20,
  scan_fundamental: 25,
  scan_icos: 30,
  unlock_auto_signal: 20,
  unlock_nexus_premovement: 30,
} as const;

export type FeatureCostKey = keyof typeof FEATURE_COSTS;
