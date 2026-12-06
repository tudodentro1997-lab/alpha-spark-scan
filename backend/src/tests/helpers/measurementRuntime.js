import fs from 'node:fs';
import path from 'node:path';
import * as url from 'node:url';
import crypto from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../../../..');
const data = path.join(root, 'backend/data');

export function measurementRuntime(records = [], candles = [], now = 1000000000) {
  const files = new Map([[path.join(data, 'signal_journal.json'), JSON.stringify(records)]]);
  const io = { fetches: 0, audits: 0 };
  const blocked = () => { throw new Error('TEST_EXTERNAL_IO_FORBIDDEN'); };
  const fakeFs = {
    existsSync: name => files.has(name) || name === data,
    readFileSync: name => files.get(name) ?? blocked(),
    writeFileSync: (name, value) => files.set(name, String(value)),
    appendFileSync: (name, value) => files.set(name, (files.get(name) || '') + value),
    mkdirSync() {}
  };
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({ Date: Clock, Buffer, URL, setTimeout: blocked, console });
  const modules = new Map();
  const mocks = {
    fs: { default: fakeFs }, path: { default: path }, url,
    crypto: { createHash: crypto.createHash },
    'node:test': { default: test }, 'node:assert': { default: assert },
    'backend/src/utils/logger.js': { default: { info() {}, warn() {}, error() {} } },
    'backend/src/services/exchange.js': { exchange: { normalizeSymbol: value => value, fetchOHLCV: async () => { io.fetches++; return candles; } } },
    'backend/src/services/stopLossAuditService.js': { persistStopLossAudit: async () => { io.audits++; } },
    'backend/src/services/simulatedNexusAuditService.js': { registerSimulatedTradeFromSignal: blocked },
    'backend/src/services/observability/metrics.js': { androsMetrics: { inc() {}, observe() {} } }
  };
  function load(id) {
    if (modules.has(id)) return modules.get(id);
    let module;
    if (mocks[id]) module = new vm.SyntheticModule(Object.keys(mocks[id]), function () {
      for (const [key, value] of Object.entries(mocks[id])) this.setExport(key, value);
    }, { context, identifier: id });
    else {
      if (!id.startsWith('backend/src/') || !id.endsWith('.js')) throw new Error(`TEST_IMPORT_NOT_ALLOWED:${id}`);
      module = new vm.SourceTextModule(fs.readFileSync(path.join(root, id), 'utf8'), {
        context, identifier: id,
        initializeImportMeta: meta => { meta.url = url.pathToFileURL(path.join(root, id)).href; }
      });
    }
    modules.set(id, module);
    return module;
  }
  return {
    files, io,
    async import(id) {
      const module = load(id);
      await module.link((specifier, parent) => load(specifier.startsWith('.')
        ? path.posix.normalize(path.posix.join(path.posix.dirname(parent.identifier), specifier)) : specifier));
      await module.evaluate();
      return module.namespace;
    }
  };
}
