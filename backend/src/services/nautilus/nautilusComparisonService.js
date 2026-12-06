export const NAUTILUS_REASON_CODES = Object.freeze(['ENTRY_FILL_MISMATCH','PARTIAL_FILL_MISMATCH','FEE_MISMATCH','SLIPPAGE_MISMATCH','EXIT_ORDER_MISMATCH','INTRABAR_AMBIGUITY','PRECISION_MISMATCH','DATASET_MISMATCH','TIMESTAMP_MISMATCH','LOOKAHEAD_DETECTED','RESULT_MATCH']);

export function compareAndrosNautilus(andros = {}, nautilus = {}, tolerance = 1e-8) {
  const reasons = [];
  const differs = (a, b) => Math.abs(Number(a || 0) - Number(b || 0)) > tolerance;
  if (andros.dataHash && nautilus.dataHash && andros.dataHash !== nautilus.dataHash) reasons.push('DATASET_MISMATCH');
  if (differs(andros.averageFillPrice ?? andros.entryFill, nautilus.averageFillPrice)) reasons.push('ENTRY_FILL_MISMATCH');
  if (differs(andros.fees, nautilus.fees)) reasons.push('FEE_MISMATCH');
  if (differs(andros.slippage, nautilus.slippage)) reasons.push('SLIPPAGE_MISMATCH');
  if (andros.exitReason && nautilus.exitReason && andros.exitReason !== nautilus.exitReason) reasons.push('EXIT_ORDER_MISMATCH');
  if (nautilus.ambiguousIntrabar) reasons.push('INTRABAR_AMBIGUITY');
  return { reasonCodes: reasons.length ? [...new Set(reasons)] : ['RESULT_MATCH'], pnlDifference: Number(nautilus.netPnl || 0) - Number(andros.netPnl || 0) };
}
