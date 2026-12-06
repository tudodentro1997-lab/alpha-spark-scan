import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const databaseDir = path.resolve(moduleDir, '../../../data/andros-intelligent');
const databasePath = path.join(databaseDir, 'andros-learning.db');
const storageMode = String(process.env.ANDROS_INTELLIGENT_STORAGE || 'sqlite').toLowerCase();
const sqlColumnByField = Object.freeze({
  _id: 'id',
  market: 'market',
  symbol: 'symbol',
  provider: 'provider',
  timeframe: 'timeframe',
  primaryTimeframe: 'primary_timeframe',
  eventType: 'event_type',
  status: 'status',
  type: 'type',
  scopeType: 'scope_type',
  assetClass: 'asset_class',
  indicator: 'indicator',
  role: 'role',
  regime: 'regime',
  expectedDirection: 'expected_direction',
  openTime: 'open_time',
  timestamp: 'timestamp_ms',
  createdAt: 'created_at_ms',
  updatedAt: 'updated_at_ms',
  lastUpdatedAt: 'last_updated_at_ms',
  anchorTime: 'anchor_time_ms',
  generatedAt: 'generated_at_ms'
});

const timestampFields = new Set([
  'openTime', 'timestamp', 'createdAt', 'updatedAt', 'lastUpdatedAt', 'anchorTime', 'generatedAt'
]);

let database = null;

export function isAndrosIntelligentLocalStorageEnabled() {
  return storageMode !== 'mongo';
}

export function getAndrosIntelligentLocalStorageStatus() {
  return {
    mode: isAndrosIntelligentLocalStorageEnabled() ? 'sqlite' : 'mongo',
    databasePath: isAndrosIntelligentLocalStorageEnabled() ? databasePath : null
  };
}

export function closeDatabase() {
  if (database) {
    database.close();
    database = null;
  }
}

function getDatabase() {
  if (database) return database;
  mkdirSync(databaseDir, { recursive: true });
  database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS andros_documents (
      collection_name TEXT NOT NULL,
      id TEXT NOT NULL,
      market TEXT,
      symbol TEXT,
      provider TEXT,
      timeframe TEXT,
      primary_timeframe TEXT,
      event_type TEXT,
      status TEXT,
      type TEXT,
      scope_type TEXT,
      asset_class TEXT,
      indicator TEXT,
      role TEXT,
      regime TEXT,
      expected_direction TEXT,
      open_time INTEGER,
      timestamp_ms INTEGER,
      created_at_ms INTEGER,
      updated_at_ms INTEGER,
      last_updated_at_ms INTEGER,
      anchor_time_ms INTEGER,
      generated_at_ms INTEGER,
      data TEXT NOT NULL,
      PRIMARY KEY (collection_name, id)
    );
    CREATE INDEX IF NOT EXISTS idx_andros_documents_market ON andros_documents(collection_name, market, symbol, timeframe, open_time);
    CREATE INDEX IF NOT EXISTS idx_andros_documents_created ON andros_documents(collection_name, created_at_ms DESC);
    CREATE INDEX IF NOT EXISTS idx_andros_documents_status ON andros_documents(collection_name, status, created_at_ms);
  `);
  return database;
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function applyDefaults(document, defaults = {}) {
  const next = clone(document || {});
  for (const [key, defaultValue] of Object.entries(defaults || {})) {
    if (getPath(next, key) !== undefined) continue;
    const value = typeof defaultValue === 'function' ? defaultValue() : clone(defaultValue);
    setPath(next, key, value);
  }
  return next;
}

function timestamp(value) {
  if (value == null) return null;
  const result = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(result) ? result : null;
}

function getPath(value, pathValue) {
  return String(pathValue).split('.').reduce((current, key) => current == null ? undefined : current[key], value);
}

function setPath(value, pathValue, nextValue) {
  const parts = String(pathValue).split('.');
  let current = value;
  for (const part of parts.slice(0, -1)) {
    if (!current[part] || typeof current[part] !== 'object') current[part] = {};
    current = current[part];
  }
  current[parts.at(-1)] = nextValue;
}

function compare(value, expected) {
  if (value === expected) return true;
  if (value == null || expected == null) return value === expected;
  const expectedTime = timestamp(expected);
  const valueTime = timestamp(value);
  if (expected instanceof Date || value instanceof Date) return expectedTime === valueTime;
  if (typeof value === 'object' || typeof expected === 'object') return JSON.stringify(value) === JSON.stringify(expected);
  return String(value) === String(expected);
}

function numericComparable(value) {
  if (value instanceof Date) return value.getTime();
  const time = timestamp(value);
  if (typeof value === 'string' && Number.isNaN(Number(value)) && Number.isFinite(time)) return time;
  const number = Number(value);
  return Number.isFinite(number) ? number : value;
}

function matchesCondition(value, condition) {
  if (!condition || typeof condition !== 'object' || Array.isArray(condition) || condition instanceof Date) return compare(value, condition);
  const operators = Object.keys(condition).filter(key => key.startsWith('$'));
  if (!operators.length) return compare(value, condition);
  return operators.every(operator => {
    const expected = condition[operator];
    if (operator === '$in') return Array.isArray(expected) && expected.some(item => compare(value, item));
    if (operator === '$nin') return Array.isArray(expected) && !expected.some(item => compare(value, item));
    if (operator === '$exists') return Boolean(value !== undefined) === Boolean(expected);
    if (operator === '$ne') return !compare(value, expected);
    const left = numericComparable(value);
    const right = numericComparable(expected);
    if (operator === '$gt') return left > right;
    if (operator === '$gte') return left >= right;
    if (operator === '$lt') return left < right;
    if (operator === '$lte') return left <= right;
    return false;
  });
}

function matches(document, filter = {}) {
  return Object.entries(filter || {}).every(([key, condition]) => {
    if (key === '$or') return Array.isArray(condition) && condition.some(item => matches(document, item));
    if (key === '$and') return Array.isArray(condition) && condition.every(item => matches(document, item));
    return matchesCondition(getPath(document, key), condition);
  });
}

function columnsFor(document) {
  const read = key => document[key] == null ? null : String(document[key]);
  return {
    market: read('market'),
    symbol: read('symbol'),
    provider: read('provider'),
    timeframe: read('timeframe'),
    primaryTimeframe: read('primaryTimeframe'),
    eventType: read('eventType'),
    status: read('status'),
    type: read('type'),
    scopeType: read('scopeType'),
    assetClass: read('assetClass'),
    indicator: read('indicator'),
    role: read('role'),
    regime: read('regime'),
    expectedDirection: read('expectedDirection'),
    openTime: timestamp(document.openTime),
    timestamp: timestamp(document.timestamp),
    createdAt: timestamp(document.createdAt),
    updatedAt: timestamp(document.updatedAt),
    lastUpdatedAt: timestamp(document.lastUpdatedAt),
    anchorTime: timestamp(document.anchorTime),
    generatedAt: timestamp(document.generatedAt)
  };
}

function hydrate(row) {
  const document = JSON.parse(row.data);
  document._id = document._id || row.id;
  return document;
}

function normalizeSqlValue(field, value) {
  if (timestampFields.has(field)) return timestamp(value);
  return value == null ? value : String(value);
}

function sqlPrefilter(collectionName, filter = {}) {
  const conditions = ['collection_name = ?'];
  const values = [collectionName];
  let fullyTranslated = true;

  for (const [key, value] of Object.entries(filter || {})) {
    const column = sqlColumnByField[key];
    if (!column) {
      fullyTranslated = false;
      continue;
    }
    if (value == null) {
      conditions.push(`${column} IS NULL`);
      continue;
    }
    if (value instanceof Date || typeof value !== 'object') {
      conditions.push(`${column} = ?`);
      values.push(normalizeSqlValue(key, value));
      continue;
    }

    const operators = Object.keys(value);
    if (!operators.length) {
      fullyTranslated = false;
      continue;
    }
    for (const operator of operators) {
      const operand = value[operator];
      if (operator === '$in' && Array.isArray(operand) && operand.length) {
        conditions.push(`${column} IN (${operand.map(() => '?').join(', ')})`);
        values.push(...operand.map(item => normalizeSqlValue(key, item)));
      } else if (['$gte', '$gt', '$lte', '$lt'].includes(operator)) {
        const sqlOperator = { $gte: '>=', $gt: '>', $lte: '<=', $lt: '<' }[operator];
        conditions.push(`${column} ${sqlOperator} ?`);
        values.push(normalizeSqlValue(key, operand));
      } else {
        fullyTranslated = false;
      }
    }
  }
  return { where: conditions.join(' AND '), values, fullyTranslated };
}

function sqlOrderBy(sort = {}) {
  const entries = Object.entries(sort || {});
  if (!entries.length) return { clause: '', fullyTranslated: true };
  if (entries.some(([field]) => !sqlColumnByField[field])) {
    return { clause: '', fullyTranslated: false };
  }
  return {
    clause: ` ORDER BY ${entries.map(([field, direction]) => `${sqlColumnByField[field]} ${Number(direction) >= 0 ? 'ASC' : 'DESC'}`).join(', ')}`,
    fullyTranslated: true
  };
}

function listDocuments(collectionName, filter = {}, options = {}) {
  const db = getDatabase();
  const { where, values, fullyTranslated } = sqlPrefilter(collectionName, filter);
  const order = sqlOrderBy(options.sort);
  const hasLimit = options.limit !== null && options.limit !== undefined;
  const limit = hasLimit ? Number(options.limit) : null;
  const canPushLimit = fullyTranslated && order.fullyTranslated && Number.isFinite(limit);
  const limitClause = canPushLimit ? ' LIMIT ?' : '';
  const queryValues = canPushLimit ? [...values, Math.max(0, limit)] : values;
  return db.prepare(`SELECT id, data FROM andros_documents WHERE ${where}${order.clause}${limitClause}`).all(...queryValues)
    .map(hydrate)
    .filter(document => matches(document, filter));
}

function countDocuments(collectionName, filter = {}) {
  const db = getDatabase();
  const { where, values, fullyTranslated } = sqlPrefilter(collectionName, filter);
  if (!fullyTranslated) return listDocuments(collectionName, filter).length;
  return Number(db.prepare(`SELECT COUNT(*) AS total FROM andros_documents WHERE ${where}`).get(...values)?.total || 0);
}

function writeDocument(collectionName, document) {
  const db = getDatabase();
  const now = new Date();
  const next = clone(document || {});
  next._id = String(next._id || randomUUID());
  next.createdAt = next.createdAt || now;
  next.updatedAt = next.updatedAt || now;
  const columns = columnsFor(next);
  db.prepare(`
    INSERT INTO andros_documents (
      collection_name, id, market, symbol, provider, timeframe, primary_timeframe, event_type,
      status, type, scope_type, asset_class, indicator, role, regime, expected_direction,
      open_time, timestamp_ms, created_at_ms, updated_at_ms, last_updated_at_ms, anchor_time_ms,
      generated_at_ms, data
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(collection_name, id) DO UPDATE SET
      market=excluded.market, symbol=excluded.symbol, provider=excluded.provider,
      timeframe=excluded.timeframe, primary_timeframe=excluded.primary_timeframe,
      event_type=excluded.event_type, status=excluded.status, type=excluded.type,
      scope_type=excluded.scope_type, asset_class=excluded.asset_class, indicator=excluded.indicator,
      role=excluded.role, regime=excluded.regime, expected_direction=excluded.expected_direction,
      open_time=excluded.open_time, timestamp_ms=excluded.timestamp_ms, created_at_ms=excluded.created_at_ms,
      updated_at_ms=excluded.updated_at_ms, last_updated_at_ms=excluded.last_updated_at_ms,
      anchor_time_ms=excluded.anchor_time_ms, generated_at_ms=excluded.generated_at_ms, data=excluded.data
  `).run(
    collectionName, next._id, columns.market, columns.symbol, columns.provider, columns.timeframe,
    columns.primaryTimeframe, columns.eventType, columns.status, columns.type, columns.scopeType,
    columns.assetClass, columns.indicator, columns.role, columns.regime, columns.expectedDirection,
    columns.openTime, columns.timestamp, columns.createdAt, columns.updatedAt, columns.lastUpdatedAt,
    columns.anchorTime, columns.generatedAt, JSON.stringify(next)
  );
  return clone(next);
}

function applyUpdate(document, update = {}, inserting = false) {
  const next = clone(document || {});
  const plain = Object.fromEntries(Object.entries(update).filter(([key]) => !key.startsWith('$')));
  Object.assign(next, plain);
  if (update.$set) Object.entries(update.$set).forEach(([key, value]) => setPath(next, key, value));
  if (inserting && update.$setOnInsert) Object.entries(update.$setOnInsert).forEach(([key, value]) => {
    if (getPath(next, key) === undefined) setPath(next, key, value);
  });
  next.updatedAt = new Date();
  return next;
}

function sortDocuments(documents, sort = {}) {
  const entries = Object.entries(sort || {});
  if (!entries.length) return documents;
  return [...documents].sort((left, right) => {
    for (const [field, direction] of entries) {
      const a = getPath(left, field);
      const b = getPath(right, field);
      if (compare(a, b)) continue;
      return (a > b ? 1 : -1) * (Number(direction) >= 0 ? 1 : -1);
    }
    return 0;
  });
}

class LocalQuery {
  constructor(execute, { first = false } = {}) {
    this.execute = execute;
    this.first = first;
    this.sortSpec = null;
    this.limitValue = null;
    this.isLean = false;
  }
  sort(spec) { this.sortSpec = spec; return this; }
  limit(value) { this.limitValue = Number(value); return this; }
  select() { return this; }
  lean() { this.isLean = true; return this.resolve(); }
  async resolve() {
    const requestedLimit = this.first ? 1 : this.limitValue;
    let value = await this.execute({ sort: this.sortSpec || {}, limit: requestedLimit });
    if (Array.isArray(value)) {
      value = sortDocuments(value, this.sortSpec || {});
      if (Number.isFinite(this.limitValue)) value = value.slice(0, Math.max(0, this.limitValue));
      if (this.first) value = value[0] || null;
    }
    return clone(value);
  }
  then(resolve, reject) { return this.resolve().then(resolve, reject); }
  catch(reject) { return this.resolve().catch(reject); }
}

function expression(value, document) {
  if (typeof value === 'string' && value.startsWith('$')) return getPath(document, value.slice(1));
  if (Array.isArray(value)) return value.map(item => expression(item, document));
  if (!value || typeof value !== 'object') return value;
  if ('$cond' in value) {
    const [condition, yes, no] = value.$cond;
    return expression(condition, document) ? expression(yes, document) : expression(no, document);
  }
  if ('$eq' in value) { const [a, b] = value.$eq; return compare(expression(a, document), expression(b, document)); }
  if ('$gt' in value) { const [a, b] = value.$gt; return expression(a, document) > expression(b, document); }
  if ('$gte' in value) { const [a, b] = value.$gte; return expression(a, document) >= expression(b, document); }
  if ('$lt' in value) { const [a, b] = value.$lt; return expression(a, document) < expression(b, document); }
  if ('$lte' in value) { const [a, b] = value.$lte; return expression(a, document) <= expression(b, document); }
  if ('$and' in value) return value.$and.every(item => Boolean(expression(item, document)));
  if ('$or' in value) return value.$or.some(item => Boolean(expression(item, document)));
  if ('$subtract' in value) { const [a, b] = value.$subtract; return Number(expression(a, document) || 0) - Number(expression(b, document) || 0); }
  if ('$divide' in value) { const [a, b] = value.$divide; const denominator = Number(expression(b, document)); return denominator ? Number(expression(a, document) || 0) / denominator : 0; }
  if ('$size' in value) return Array.isArray(expression(value.$size, document)) ? expression(value.$size, document).length : 0;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expression(item, document)]));
}

function aggregateDocuments(documents, pipeline = []) {
  let rows = documents.map(clone);
  for (const stage of pipeline) {
    if (stage.$match) rows = rows.filter(row => matches(row, stage.$match));
    else if (stage.$sort) rows = sortDocuments(rows, stage.$sort);
    else if (stage.$limit) rows = rows.slice(0, Number(stage.$limit));
    else if (stage.$project) rows = rows.map(row => {
      const next = {};
      for (const [key, spec] of Object.entries(stage.$project)) {
        if (spec === 0) continue;
        next[key] = spec === 1 ? row[key] : expression(spec, row);
      }
      return next;
    });
    else if (stage.$unwind) {
      const field = String(stage.$unwind).replace(/^\$/, '');
      rows = rows.flatMap(row => {
        const values = getPath(row, field);
        return Array.isArray(values) ? values.map(value => { const next = clone(row); setPath(next, field, value); return next; }) : [];
      });
    } else if (stage.$group) {
      const groups = new Map();
      for (const row of rows) {
        const key = expression(stage.$group._id, row);
        const hash = JSON.stringify(key);
        if (!groups.has(hash)) groups.set(hash, { _id: key, __rows: [] });
        groups.get(hash).__rows.push(row);
      }
      rows = [...groups.values()].map(group => {
        const next = { _id: group._id };
        for (const [key, spec] of Object.entries(stage.$group)) {
          if (key === '_id') continue;
          const values = group.__rows.map(row => expression(spec.$sum ?? spec.$avg ?? spec.$min ?? spec.$max ?? spec.$first ?? spec.$addToSet, row));
          if ('$sum' in spec) next[key] = values.reduce((sum, value) => sum + Number(value || 0), 0);
          else if ('$avg' in spec) next[key] = values.length ? values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length : 0;
          else if ('$min' in spec) next[key] = values.reduce((a, b) => a == null || b < a ? b : a, null);
          else if ('$max' in spec) next[key] = values.reduce((a, b) => a == null || b > a ? b : a, null);
          else if ('$first' in spec) next[key] = values[0] ?? null;
          else if ('$addToSet' in spec) next[key] = [...new Map(values.map(value => [JSON.stringify(value), value])).values()];
        }
        return next;
      });
    }
  }
  return rows;
}

export function createAndrosIntelligentLocalModel(collectionName, options = {}) {
  const defaults = options.defaults || {};
  const withDefaults = document => applyDefaults(document, defaults);
  return {
    find(filter = {}) { return new LocalQuery(async query => listDocuments(collectionName, filter, query)); },
    findOne(filter = {}) { return new LocalQuery(async query => listDocuments(collectionName, filter, query), { first: true }); },
    findById(id) { return new LocalQuery(async query => listDocuments(collectionName, { _id: String(id) }, query), { first: true }); },
    create(document) { return Promise.resolve(writeDocument(collectionName, withDefaults(document))); },
    insertMany(documents = []) { return Promise.all(documents.map(doc => Promise.resolve(writeDocument(collectionName, withDefaults(doc))))); },
    countDocuments(filter = {}) { return Promise.resolve(countDocuments(collectionName, filter)); },
    updateOne(filter, update = {}) {
      const current = listDocuments(collectionName, filter, { limit: 1 })[0];
      if (!current) return Promise.resolve({ matchedCount: 0, modifiedCount: 0 });
      writeDocument(collectionName, applyUpdate(current, update));
      return Promise.resolve({ matchedCount: 1, modifiedCount: 1 });
    },
    findOneAndUpdate(filter, update = {}, options = {}) {
      return new LocalQuery(async () => {
        const current = listDocuments(collectionName, filter, { limit: 1 })[0];
        if (!current && !options.upsert) return null;
        const seed = current || Object.fromEntries(Object.entries(filter).filter(([, value]) => value && typeof value !== 'object'));
        const next = applyUpdate(current ? seed : withDefaults(seed), update, !current);
        return writeDocument(collectionName, next);
      });
    },
    bulkWrite(operations = []) {
      return Promise.resolve(operations.reduce((summary, operation) => {
        if (!operation.updateOne) return summary;
        const { filter, update, upsert } = operation.updateOne;
        const current = listDocuments(collectionName, filter, { limit: 1 })[0];
        if (!current && !upsert) return summary;
        const seed = current || Object.fromEntries(Object.entries(filter).filter(([, value]) => value && typeof value !== 'object'));
        writeDocument(collectionName, applyUpdate(current ? seed : withDefaults(seed), update, !current));
        return { ...summary, matchedCount: summary.matchedCount + (current ? 1 : 0), upsertedCount: summary.upsertedCount + (current ? 0 : 1) };
      }, { matchedCount: 0, upsertedCount: 0 }));
    },
    deleteMany(filter = {}) {
      const db = getDatabase();
      if (Object.keys(filter).length === 0) {
        const result = db.prepare('DELETE FROM andros_documents WHERE collection_name = ?').run(collectionName);
        return Promise.resolve({ deletedCount: result.changes });
      }

      const { where, values, fullyTranslated } = sqlPrefilter(collectionName, filter);
      if (!fullyTranslated) {
        const documents = listDocuments(collectionName, filter);
        const statement = db.prepare('DELETE FROM andros_documents WHERE collection_name = ? AND id = ?');
        for (const document of documents) statement.run(collectionName, String(document._id));
        return Promise.resolve({ deletedCount: documents.length });
      }

      const result = db.prepare(`DELETE FROM andros_documents WHERE ${where}`).run(...values);
      return Promise.resolve({ deletedCount: result.changes });
    },
    aggregate(pipeline = []) { return new LocalQuery(async () => aggregateDocuments(listDocuments(collectionName), pipeline)); }
  };
}
