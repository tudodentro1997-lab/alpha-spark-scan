import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getPlayBillingProduct } from '../services/playBillingCatalog.js';

const expected = [
  'nexus_credits_100', 'nexus_credits_300', 'nexus_credits_500', 'nexus_credits_1500',
  'nexus_plus_monthly', 'nexus_pro_monthly',
].sort();

test('Android, web client and server agree on the allowed Play product IDs', async () => {
  for (const id of expected) assert.ok(getPlayBillingProduct(id), `missing server product ${id}`);
  const sources = [
    '../../../src/lib/billing.ts',
    '../../../src/lib/play-billing-catalog.ts',
    '../../../android/app/src/main/java/com/alphaspark/scan/PlayBillingCatalogPlugin.java',
  ];
  for (const source of sources) {
    const text = await readFile(new URL(source, import.meta.url), 'utf8');
    const ids = [...new Set([...text.matchAll(/["'](nexus_(?:credits_\d+|(?:plus|pro)_monthly))["']/g)].map(match => match[1]))].sort();
    assert.deepEqual(ids, expected, `product IDs differ in ${source}`);
  }
});
