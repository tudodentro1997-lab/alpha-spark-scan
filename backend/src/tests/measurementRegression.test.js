import { measurementRuntime } from './helpers/measurementRuntime.js';

// Run the existing service tests without exchange, Mongo, timers or disk writes.
await measurementRuntime().import('backend/src/tests/periodicEvaluator.test.js');
await measurementRuntime().import('backend/src/tests/signalJournal.test.js');
