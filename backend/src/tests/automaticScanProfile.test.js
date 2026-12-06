import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GLOBAL_AUTOSCAN_LIMIT,
  GLOBAL_AUTOSCAN_PROFILE,
} from '../services/scanner/automaticScanProfile.js';

describe('automaticScanProfile', () => {
  it('usa descoberta global com o limite compartilhado', () => {
    assert.equal(GLOBAL_AUTOSCAN_PROFILE.scanScope, 'fast_discovery');
    assert.equal(GLOBAL_AUTOSCAN_PROFILE.fastDiscovery, true);
    assert.equal(GLOBAL_AUTOSCAN_PROFILE.respectFocus, false);
    assert.equal(GLOBAL_AUTOSCAN_PROFILE.fastDiscoveryLimit, GLOBAL_AUTOSCAN_LIMIT);
    assert.equal(GLOBAL_AUTOSCAN_PROFILE.autoscan5mMode, 'operational');
    assert.ok(GLOBAL_AUTOSCAN_LIMIT >= 10);
    assert.ok(GLOBAL_AUTOSCAN_LIMIT <= 120);
  });
});
