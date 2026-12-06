import { summarizeInputDataQuality } from '../analysis/marketDataContract.js';

export function createInputDiagnosticRecorder({ capacity = 256, maxPerMinute = 20, repeatMs = 300000 } = {}) {
  const records = [], last = new Map();
  let minute = null, emitted = 0;
  return {
    record(quality, { stage = 'DECISION', observedAt = Date.now(), blockers = [], sink = null } = {}) {
      const row = summarizeInputDataQuality(quality, { stage, observedAt, blockers });
      records.push(row);
      if (records.length > capacity) records.shift();
      const key = [row.exchange, row.marketType, row.symbol, row.stage].join(':');
      const signature = JSON.stringify(row.blockers);
      const previous = last.get(key);
      const window = Math.floor(observedAt / 60000);
      if (minute !== window) { minute = window; emitted = 0; }
      const shouldEmit = emitted < maxPerMinute && (!previous || previous.signature !== signature || observedAt - previous.at >= repeatMs);
      if (shouldEmit) {
        last.set(key, { signature, at: observedAt });
        if (last.size > capacity) last.delete(last.keys().next().value);
        emitted++;
        if (sink) { try { sink(row); } catch { /* Telemetry must not grant or interrupt a decision. */ } }
      }
      return row;
    },
    recent: () => structuredClone(records),
    clear() { records.length = 0; last.clear(); minute = null; emitted = 0; }
  };
}

export const signalInputDiagnostics = createInputDiagnosticRecorder();
