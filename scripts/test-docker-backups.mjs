// Integration check against a built image: node scripts/test-docker-backups.mjs IMAGE [OLD_IMAGE]
// Uses isolated Docker storage; never mounts an existing user's data directory.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const image = process.argv[2];
if (!image) throw new Error('Pass the Docker image to test.');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const id = `homeledger-storage-test-${randomUUID()}`;
const fixture = `import fs from 'node:fs';
  fs.mkdirSync('/data/backups', {recursive:true});
  fs.chownSync('/data',1000,1000); fs.chmodSync('/data',0o755);
  fs.chownSync('/data/backups',0,0); fs.chmodSync('/data/backups',0o755);
  fs.writeFileSync('/data/backups/homeledger-old.db.gz','test snapshot');
  fs.writeFileSync('/data/unrelated.txt','leave ownership unchanged');`;
const verify = `import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib';
  import {getSqlite,closeDatabase} from './packages/backend/dist/db/connection.js';
  import {SnapshotService} from './packages/backend/dist/services/snapshot.service.js';
  assert.equal(process.getuid(),1000);
  assert.equal(fs.statSync('/data/unrelated.txt').uid,0);
  getSqlite().exec('CREATE TABLE IF NOT EXISTS test (id INTEGER); INSERT INTO test VALUES (42)');
  const snap=await SnapshotService.createSnapshot();
  assert.equal(zlib.gunzipSync(fs.readFileSync('/data/backups/'+snap.name)).subarray(0,15).toString(),'SQLite format 3');
  assert.equal(SnapshotService.deleteSnapshots(['homeledger-old.db.gz',snap.name]),2);
  assert.deepEqual(SnapshotService.listSnapshots(),[]);
  closeDatabase(); console.log('snapshot creation, download bytes, deletion and non-root process: PASS');`;
const denied = `import assert from 'node:assert/strict';
  import {getSqlite,closeDatabase} from './packages/backend/dist/db/connection.js';
  import {SnapshotService} from './packages/backend/dist/services/snapshot.service.js';
  getSqlite().exec('CREATE TABLE IF NOT EXISTS test (id INTEGER)');
  await assert.rejects(SnapshotService.createSnapshot(),{code:'SNAPSHOT_STORAGE_ACCESS'});
  assert.throws(()=>SnapshotService.deleteSnapshots(['homeledger-old.db.gz']),{code:'SNAPSHOT_STORAGE_ACCESS'});
  closeDatabase(); console.log('explicit --user: actionable permission errors, no silent ownership changes: PASS');`;
docker('volume', 'create', id);
for (const mount of [id, `/tmp/${id}`]) {
  const run = (target, extra, script) => docker('run', '--rm', '-v', `${mount}:/data`, ...extra, target, 'node', '--input-type=module', '-e', script);
  try {
    run(image, ['--user', '0', '--entrypoint', '/usr/local/bin/docker-entrypoint.sh'], fixture);
    if (process.argv[3]) {
      const reproduce = `import assert from 'node:assert/strict'; import {getSqlite,closeDatabase} from './packages/backend/dist/db/connection.js';
        getSqlite().exec('CREATE TABLE IF NOT EXISTS test(id INTEGER)');
        await assert.rejects(getSqlite().backup('/data/backups/repro.db'),{code:'SQLITE_CANTOPEN'}); closeDatabase(); console.log('original SQLITE_CANTOPEN reproduced: PASS');`;
      console.log(run(process.argv[3], ['--user', '1000:1000'], reproduce));
    }
    console.log(run(image, ['--user', '1000:1000'], denied));
    console.log(run(image, [], verify));
    console.log(`${mount === id ? 'Named volume' : 'Bind mount'}: PASS`);
  } finally {
    // Only this freshly generated fixture is emptied. No existing host mount is used.
    run(image, ['--user', '0', '--entrypoint', '/usr/local/bin/docker-entrypoint.sh'], `import fs from 'node:fs'; for(const name of fs.readdirSync('/data')) fs.rmSync('/data/'+name,{recursive:true,force:true});`);
  }
}
docker('volume', 'rm', id);
