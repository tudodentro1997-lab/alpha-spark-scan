import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BufferFetcher,
  generateUrls,
  processData,
  formatOutput,
} from 'dukascopy-node';

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const from = arg('from');
const to = arg('to');
const output = arg('output');
const batchSize = Number(arg('batch-size', '16'));
const timeoutMs = Number(arg('timeout-ms', '25000'));
const attempts = Number(arg('attempts', '3'));

if (!from || !to || !output) {
  throw new Error('Usage: node download_xau.mjs --from YYYY-MM-DD --to YYYY-MM-DD --output file.csv');
}

const urls = generateUrls({
  instrument: 'xauusd',
  timeframe: 'm5',
  priceType: 'bid',
  startDate: new Date(`${from}T00:00:00Z`),
  endDate: new Date(`${to}T00:00:00Z`),
});

console.log(`Generated ${urls.length} Dukascopy source URLs for ${from}..${to}`);

let successful = 0;
let empty = 0;
let failed = 0;
const failures = [];

async function fetchWithTimeout(url) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'user-agent': 'AndrosExternalResearch/1.0' },
      });
      if (response.status === 404) {
        empty += 1;
        return Buffer.alloc(0);
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (!body.length) {
        empty += 1;
        return body;
      }
      successful += 1;
      return body;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 500));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  failed += 1;
  failures.push({ url, error: String(lastError?.message || lastError) });
  return Buffer.alloc(0);
}

const fetcher = new BufferFetcher({
  batchSize,
  pauseBetweenBatchesMs: 50,
  fetcherFn: fetchWithTimeout,
  retryCount: 0,
  retryOnEmpty: false,
  failAfterRetryCount: false,
  onBatchFetch: async (_batch, isLastBatch) => {
    if (isLastBatch || (successful + empty + failed) % 100 === 0) {
      console.log({ successful, empty, failed });
    }
  },
});

const bufferObjects = await fetcher.fetch(urls);
if (!bufferObjects.length) {
  throw new Error(`No XAU data downloaded. Failures: ${JSON.stringify(failures.slice(0, 5))}`);
}

const processedData = processData({
  instrument: 'xauusd',
  requestedTimeframe: 'm5',
  bufferObjects,
  priceType: 'bid',
  volumes: true,
  volumeUnits: 'units',
  ignoreFlats: true,
});

if (!processedData.length) {
  throw new Error('Downloaded buffers produced no M5 candles');
}

const csv = formatOutput({
  processedData,
  timeframe: 'm5',
  format: 'csv',
});

await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, csv, 'utf8');
await fs.writeFile(
  `${output}.metadata.json`,
  JSON.stringify({ from, to, urls: urls.length, successful, empty, failed, candles: processedData.length, failures }, null, 2),
  'utf8',
);

console.log(`Saved ${processedData.length} XAU M5 candles to ${output}`);
if (failed > Math.max(10, urls.length * 0.03)) {
  throw new Error(`Too many failed source files: ${failed}/${urls.length}`);
}
