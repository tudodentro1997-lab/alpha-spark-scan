import type { CryptoAsset } from './crypto-data';
import { useEffect, useState } from 'react';

const timeframeMs: Record<string, number> = {
  '1m': 60000, '3m': 180000, '5m': 300000, '15m': 900000, '30m': 1800000,
  '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000
};

function freshnessDeadline(asset: Partial<CryptoAsset> | null | undefined): number | null {
  const quality = asset?.inputDataQuality;
  if (!Array.isArray(quality?.requiredTimeframes) || quality.requiredTimeframes.length === 0) return null;
  const deadlines = quality.requiredTimeframes.map(tf => {
    const close = quality.timeframes?.[tf]?.lastClosedAt;
    return typeof close === 'number' && Number.isFinite(close) && timeframeMs[tf]
      ? close + timeframeMs[tf] + 60000 : null;
  });
  return deadlines.every((value): value is number => value !== null) ? Math.min(...deadlines) : null;
}

// This is technical presentation eligibility, never permission to place an order.
export function hasCentralEntryEligibility(asset: Partial<CryptoAsset> | null | undefined, now = Date.now()): boolean {
  if (!asset) return false;
  const decision = asset.finalExecutionDecision;
  const direction = String(asset.rawSignal || '').toUpperCase();
  const deadline = freshnessDeadline(asset);
  const noFutureCandles = asset.inputDataQuality?.requiredTimeframes?.every(tf => {
    const close = asset.inputDataQuality?.timeframes?.[tf]?.lastClosedAt;
    return typeof close === 'number' && Number.isFinite(close) && close <= now;
  }) === true;
  return (direction === 'LONG' || direction === 'SHORT') &&
    decision?.authority === 'final_execution_decision' && decision.status === 'ENTRY_RELEASED' &&
    decision.direction === direction && decision.isExecutable === true && decision.fullAuthorized === true &&
    asset.isExecutable === true && asset.blockedByGuard !== true &&
    asset.dataQualityGate?.executionAllowed === true && deadline !== null && Number.isFinite(now) && now <= deadline && noFutureCandles &&
    (!Array.isArray(asset.executionBlockers) || asset.executionBlockers.length === 0) &&
    asset.tradePlan?.planExecutionApproved === true &&
    (!asset.manualEntryVerdict || asset.manualEntryVerdict.entryNow === true);
}

export function useCentralEntryEligibility(asset: Partial<CryptoAsset> | null | undefined): boolean {
  const [, refresh] = useState(0);
  const deadline = freshnessDeadline(asset);
  useEffect(() => {
    const delay = deadline === null ? -1 : deadline - Date.now() + 1;
    const timer = delay > 0 && delay <= 2147483647 ? window.setTimeout(() => refresh(value => value + 1), delay) : null;
    const recheck = () => refresh(value => value + 1);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => { if (timer !== null) window.clearTimeout(timer); window.removeEventListener('focus', recheck); document.removeEventListener('visibilitychange', recheck); };
  }, [deadline]);
  return hasCentralEntryEligibility(asset);
}
