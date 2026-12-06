import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { root, out } from './prepare.mjs';

export async function replicaMongo() {
  fs.mkdirSync(out, { recursive: true });
  const listener = net.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening');
  const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
  const name = `andros-security-finance-test-${process.pid}`;
  const dbpath = path.join(out, 'mongo-data', name); fs.mkdirSync(dbpath, { recursive: true });
  const child = spawn(path.join(root, 'audit_results/security_prelaunch_2026_10_25/mongo-bin/mongod.exe'),
    ['--dbpath', dbpath, '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', 'androsAudit', '--oplogSize', '64', '--wiredTigerCacheSizeGB', '.25',
      '--networkMessageCompressors', 'disabled', '--setParameter', 'diagnosticDataCollectionEnabled=false'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = fs.createWriteStream(path.join(out, `${name}.log`)); child.stdout.pipe(log); child.stderr.pipe(log);
  const watchdog = setTimeout(() => child.kill(), 240000);
  let connection;
  async function stop() {
    if (connection) await connection.close();
    if (child.exitCode === null) { const done = once(child, 'exit'); child.kill(); await done; }
    clearTimeout(watchdog); log.end();
  }
  try {
    const uri = `mongodb://127.0.0.1:${port}/${name}?directConnection=true`;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error('TEST_MONGO_EXIT');
      try { connection = await mongoose.createConnection(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 400 }).asPromise(); break; }
      catch { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    if (!connection || connection.host !== '127.0.0.1' || !connection.name.startsWith('andros-security-finance-test-')) throw new Error('UNSAFE_TEST_MONGO');
    await connection.db.admin().command({ replSetInitiate: { _id: 'androsAudit', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
    let primary = false;
    for (let i = 0; i < 120; i++) {
      if ((await connection.db.admin().command({ hello: 1 })).isWritablePrimary) { primary = true; break; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!primary) throw new Error('TEST_PRIMARY_NOT_READY');
    return { connection, uri, async close() { await stop(); } };
  } catch (error) { await stop(); throw error; }
}
