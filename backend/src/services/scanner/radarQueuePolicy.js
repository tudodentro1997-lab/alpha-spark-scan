function timeValue(value) {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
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
