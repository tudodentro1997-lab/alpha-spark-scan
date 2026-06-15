import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canBypassScannerCooldown,
  shouldPublishScannerSetup
} from '../services/scanner/scannerQualityPolicy.js';

test('scanner publishes approved setup stages but keeps WATCHING as radar-only', () => {
  assert.equal(shouldPublishScannerSetup({ signalStage: 'WATCHING', rawSignal: 'LONG' }), false);
  assert.equal(shouldPublishScannerSetup({ signalStage: 'SETUP', rawSignal: 'LONG' }), true);
  assert.equal(shouldPublishScannerSetup({ signalStage: 'EXECUTABLE', rawSignal: 'SHORT' }), true);
  assert.equal(shouldPublishScannerSetup({ signalStage: 'EXECUTABLE', rawSignal: 'NO_TRADE' }), false);
});

test('scanner never bypasses cooldown just because a full scan was requested', () => {
  assert.equal(canBypassScannerCooldown(), false);
});
