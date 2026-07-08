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
} as const;

export type FeatureCostKey = keyof typeof FEATURE_COSTS;
