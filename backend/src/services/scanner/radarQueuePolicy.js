function timeValue(value) {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function positiveNumber(...values) {
  for (const value of values) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function hasActionableRadarThesis(entry = {}) {
  const plan = entry.executionPlan || entry.data?.executionPlan || {};
  const levels = plan.levels || {};
  const direction = String(plan.direction || entry.signal || '').toUpperCase();
  const entryPrice = positiveNumber(
    levels.entry,
    levels.entryPrice,
    plan.entry,
    plan.entryPrice,
    plan.plannedEntry
  );
  const stopLoss = positiveNumber(
    levels.stopLoss,
    levels.stop,
    levels.invalidation,
    plan.stopLoss,
    plan.invalidationPrice,
    entry.invalidation
  );
  const takeProfit = positiveNumber(
    levels.takeProfit1,
    levels.tp1,
    plan.takeProfit1,
    plan.takeProfit,
    plan.targets?.[0]?.price
  );
  const keyLevel = positiveNumber(entry.keyLevel, levels.keyLevel, plan.confirmationPlan?.triggerPrice);
  const invalidation = positiveNumber(entry.invalidation, levels.invalidation, plan.invalidationPlan?.invalidationPrice);
  const confirmationThesis = keyLevel !== null && invalidation !== null && keyLevel !== invalidation;
  const operationalGeometry = direction === 'LONG'
    ? entryPrice !== null && stopLoss !== null && takeProfit !== null && stopLoss < entryPrice && takeProfit > entryPrice
    : direction === 'SHORT'
      ? entryPrice !== null && stopLoss !== null && takeProfit !== null && stopLoss > entryPrice && takeProfit < entryPrice
      : false;
  return confirmationThesis || operationalGeometry;
}

export function isStaleUnqualifiedRadarEntry(entry = {}, now = Date.now(), staleAfterMs = 90 * 60 * 1000) {
  const mode = String(entry.executionMode || entry.executionPlan?.executionMode || 'WATCH').toUpperCase();
  const state = String(entry.watcherState || entry.executionPlan?.state || 'WATCHING').toUpperCase();
  const qualityStage = String(entry.qualityStage || entry.opportunityQuality?.stage || '').toUpperCase();
  const qualityScore = Number(entry.qualityScore || entry.opportunityQuality?.score || 0);
  const createdAt = timeValue(entry.createdAt);
  const ageMs = createdAt > 0 ? now - createdAt : 0;
  const passiveState = ['WATCHING', 'WAIT_SCORE_RECOVERY'].includes(state);
  const passiveQuality = !qualityStage || qualityStage === 'OBSERVAR' || qualityScore <= 0;

  return mode === 'WATCH' &&
    passiveState &&
    passiveQuality &&
    !hasActionableRadarThesis(entry) &&
    ageMs >= staleAfterMs;
}

export function selectWatcherQueue(candidates = [], maxSlots = 0, policy = {}) {
  const limit = Math.max(0, Number(maxSlots) || 0);
  if (limit === 0) return [];

  const isPriority = policy.isPriority || (() => false);
  const isWaitPullback = policy.isWaitPullback || (() => false);
  const priorityScore = policy.priorityScore || (() => 0);
  const qualityScore = policy.qualityScore || (() => 0);
  const priority = candidates
    .filter(entry => isPriority(entry) && !isWaitPullback(entry))
    .sort((a, b) => priorityScore(b) - priorityScore(a));
  const waitingPullbacks = candidates
    .filter(isWaitPullback)
    .sort((a, b) => {
      const ageDelta = timeValue(a.lastCheckedAt || a.updatedAt) - timeValue(b.lastCheckedAt || b.updatedAt);
      return ageDelta || qualityScore(b) - qualityScore(a);
    });
  const regular = candidates
    .filter(entry => !isPriority(entry) && !isWaitPullback(entry))
    .sort((a, b) => qualityScore(b) - qualityScore(a));

  const waitQuota = waitingPullbacks.length === 0
    ? 0
    : limit >= 4
      ? Math.max(1, Math.floor(limit * 0.2))
      : priority.length === 0 ? 1 : 0;
  const priorityBudget = Math.max(0, limit - waitQuota);
  const selected = [];
  const seen = new Set();
  const add = entry => {
    const id = String(entry?._id || entry?.symbol || '');
    if (!id || seen.has(id) || selected.length >= limit) return;
    seen.add(id);
    selected.push(entry);
  };

  priority.slice(0, priorityBudget).forEach(add);
  waitingPullbacks.slice(0, waitQuota).forEach(add);
  priority.slice(priorityBudget).forEach(add);
  regular.forEach(add);
  waitingPullbacks.slice(waitQuota).forEach(add);
  return selected;
}
