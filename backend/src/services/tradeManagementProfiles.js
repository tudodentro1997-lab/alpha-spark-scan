export function buildFast5mManagementStrategy(base = {}) {
  return {
    ...base,
    tp1_weight: 0.80,
    tp2_weight: 0.15,
    tp3_weight: 0.05,
    partialAtR: 0.55,
    breakevenAtR: 0.35,
    maxHoldMinutes: 45,
    protectProfitEarly: true
  };
}
