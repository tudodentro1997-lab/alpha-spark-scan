import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), 'backend/data/andros-intelligent/andros-learning.db');
const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=MARK_LEGACY_UNRESOLVED');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 10000;');

const before = db.prepare(`
  SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN status IS NULL THEN 1 ELSE 0 END) AS missingStatus,
    SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved,
    SUM(CASE WHEN status = 'inconclusive' THEN 1 ELSE 0 END) AS inconclusive,
    SUM(CASE WHEN status = 'legacy_unresolved' THEN 1 ELSE 0 END) AS legacyUnresolved
  FROM andros_documents WHERE collection_name = 'observations'
`).get();

const result = {
  mode: apply ? 'apply' : 'dry-run',
  database: dbPath,
  before,
  action: 'Missing-status observations are preserved as legacy_unresolved. No outcome is invented.'
};

if (apply) {
  if (!confirmed) {
    db.close();
    throw new Error('CONFIRMATION_REQUIRED: use --apply --confirm=MARK_LEGACY_UNRESOLVED after stopping the backend and backing up the database.');
  }
  db.exec('BEGIN IMMEDIATE;');
  try {
    const update = db.prepare(`
      UPDATE andros_documents
      SET status = 'legacy_unresolved',
          updated_at_ms = ?,
          data = json_set(
            json_set(
              json_set(data, '$.status', 'legacy_unresolved'),
              '$.schemaVersion', 'ANDROS_OBSERVATION_LEGACY_V1'
            ),
            '$.legacyReason', 'SQLITE_SCHEMA_DEFAULT_WAS_NOT_APPLIED'
          )
      WHERE collection_name = 'observations' AND status IS NULL
    `).run(Date.now());
    db.exec('COMMIT;');
    result.updated = Number(update.changes || 0);
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

result.after = db.prepare(`
  SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN status IS NULL THEN 1 ELSE 0 END) AS missingStatus,
    SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open,
    SUM(CASE WHEN status = 'legacy_unresolved' THEN 1 ELSE 0 END) AS legacyUnresolved
  FROM andros_documents WHERE collection_name = 'observations'
`).get();

console.log(JSON.stringify(result, null, 2));
db.close();
