import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import mongoose from 'mongoose';
import { once } from 'node:events';
import { out } from './prepare.mjs';
export async function disposableMongo() {
  const server = net.createServer(); server.listen(0,'127.0.0.1'); await once(server,'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve));
  const dbName = `andros-security-audit-20261025-${process.pid}`;
  const dbpath = path.join(out, 'mongo-data', dbName); fs.mkdirSync(dbpath, { recursive: true });
  const child = spawn(path.join(out,'mongo-bin/mongod.exe'), ['--dbpath', dbpath, '--bind_ip', '127.0.0.1', '--port', String(port),
    '--wiredTigerCacheSizeGB', '.25', '--maxConns', '50', '--setParameter', 'diagnosticDataCollectionEnabled=false'], { windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  const log = fs.createWriteStream(path.join(out, `${dbName}.log`)); child.stdout.pipe(log); child.stderr.pipe(log);
  const uri = `mongodb://127.0.0.1:${port}/${dbName}`;
  const watchdog = setTimeout(() => child.kill(), 180_000);
  let connection;
  try {
    for (let i = 0; i < 80; i++) {
      if (child.exitCode != null) throw new Error(`DISPOSABLE_MONGO_EXIT_${child.exitCode}`);
      try { connection = await mongoose.createConnection(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 400, maxPoolSize: 12 }).asPromise(); break; }
      catch { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    if (!connection) throw new Error('DISPOSABLE_MONGO_NOT_READY');
    if (!connection.name.startsWith('andros-security-audit-20261025-') || connection.host !== '127.0.0.1') throw new Error('UNSAFE_AUDIT_DATABASE');
    return { connection, uri, dbName, async close() { await connection.close(); child.kill(); await once(child,'exit'); clearTimeout(watchdog); log.end(); } };
  } catch (error) { child.kill(); clearTimeout(watchdog); log.end(); throw error; }
}
