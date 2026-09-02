import mongoose from 'mongoose';
import { exchange } from './exchange.js';
import { cvdStreamService } from './cvdStreamService.js';
import { riskGuard } from './riskGuard.js';
import { schedulerService } from './schedulerService.js';
import { getScannerStatus } from './scanner/scannerV2.js';

const bootedAt = Date.now();

function marketCount(client) {
  return Object.keys(client?.markets || {}).length;
}

function component(name, ready, details = {}, critical = true) {
  return {
    name,
    ready: Boolean(ready),
    critical,
    status: ready ? 'READY' : (critical ? 'NOT_READY' : 'DEGRADED'),
    details
  };
}

function safeRead(readFn, fallback) {
  try {
    return readFn();
  } catch (error) {
    return { ...fallback, error: error.message };
  }
}

export function getSystemReadiness() {
  const dbState = mongoose.connection.readyState;
  const dbReady = dbState === 1;
  const exchangeCounts = {
    binanceSpot: marketCount(exchange.binanceSpot),
    binanceFutures: marketCount(exchange.binanceFutures),
    bybitSpot: marketCount(exchange.bybitSpot),
    bybitFutures: marketCount(exchange.bybitFutures)
  };
  const futuresReady = exchangeCounts.binanceFutures > 0;
  const spotReady = exchangeCounts.binanceSpot > 0;
  const cvd = safeRead(() => cvdStreamService.getStatus(), { connected: false, state: 'UNKNOWN' });
  const risk = safeRead(() => riskGuard.getOperationalStatus(), { ready: false });
  const scheduler = safeRead(() => schedulerService.getStatus(), { initialized: false });
  const scanner = safeRead(() => getScannerStatus(), { running: false, lastSignals: 0 });

  const components = [
    component('mongodb', dbReady, {
      readyState: dbState,
      host: mongoose.connection.host || null,
      name: mongoose.connection.name || null
    }),
    component('binance_markets', exchange.marketsLoaded && futuresReady, {
      marketsLoaded: exchange.marketsLoaded,
      counts: exchangeCounts,
      spotReady,
      futuresReady
    }),
    component('risk_guard', risk.ready, risk),
    component('scheduler', scheduler.initialized, scheduler),
    component('scanner', true, scanner, false),
    component('cvd_ws', cvd.connected, cvd, false)
  ];

  const criticalComponents = components.filter(item => item.critical);
  const ready = criticalComponents.every(item => item.ready);

  return {
    version: 'system-readiness-v1',
    ready,
    status: ready ? 'READY' : 'BOOTING_OR_DEGRADED',
    generatedAt: Date.now(),
    bootedAt,
    uptimeSec: Math.round((Date.now() - bootedAt) / 1000),
    components,
    summary: {
      criticalReady: criticalComponents.filter(item => item.ready).length,
      criticalTotal: criticalComponents.length,
      degradedOptional: components.filter(item => !item.critical && !item.ready).map(item => item.name)
    }
  };
}
