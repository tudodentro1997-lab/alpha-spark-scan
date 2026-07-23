// Compatibility entrypoint. The V2 runner adds closed 60-day multi-timeframe warmup
// and a removable open-candle stub before invoking the official engine.
await import('./runAdvancedPatternRecognitionAuditV2.mjs');
