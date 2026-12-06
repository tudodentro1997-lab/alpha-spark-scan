import { z } from 'zod';

const finite = z.number().finite();
export const nautilusResultSchema = z.object({
  resultVersion: z.literal('andros-nautilus-result-v1'),
  signalId: z.string().min(1), runId: z.string().min(1), mode: z.enum(['BACKTEST', 'SHADOW']),
  status: z.enum(['COMPLETED', 'REJECTED', 'ERROR']),
  submittedAt: z.string().datetime({ offset: true }), filledAt: z.string().datetime({ offset: true }).nullable(), closedAt: z.string().datetime({ offset: true }).nullable(),
  requestedEntry: finite, averageFillPrice: finite, filledQuantity: finite.nonnegative(), fees: finite.nonnegative(), slippage: finite.nonnegative(),
  exitPrice: finite, exitReason: z.enum(['TP1', 'TP2', 'TP3', 'STOP', 'BREAKEVEN', 'EXPIRED', 'CANCELLED']).nullable(),
  grossPnl: finite, netPnl: finite, pnlPct: finite, pnlR: finite, mfe: finite, mae: finite,
  ambiguousIntrabar: z.boolean(), events: z.array(z.record(z.string(), z.unknown())),
  dataHash: z.string().regex(/^[a-f0-9]{64}$/i), engineVersion: z.string().min(1)
}).strict();

export function adaptNautilusResult(payload) {
  return nautilusResultSchema.parse(payload);
}
