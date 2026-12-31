import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Run in the unprivileged CI job. Never run dependency install hooks here.
const desktop = 'packages/desktop/';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const serve = `
  import assert from 'node:assert/strict';
  import Fastify from 'fastify';
  import files from '@fastify/static';
  import { resolve } from 'node:path';
  const app = Fastify();
  try {
    app.register(files, { root: resolve('packages/shared'), wildcard: false });
    const response = await app.inject('/package.json');
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().name, '@homeledger/shared');
  } finally { await app.close(); }
`;
const pack = `
  import assert from 'node:assert/strict';
  import { createPackage, listPackage } from '@electron/asar';
  await createPackage('packages/shared', 'sample.asar');
  assert.ok(listPackage('sample.asar').some(file => file.endsWith('/package.json') || file.endsWith('\\\\package.json')));
`;
function check(cwd, code) {
  execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd, stdio: 'inherit' });
}

check('.', serve);
for (const runtime of [false, true]) {
  const lock = desktop + (runtime ? 'runtime-lock.json' : 'package-lock.json');
  const before = JSON.parse(execFileSync('git', ['show', 'HEAD:' + lock], { maxBuffer: 16 * 1024 * 1024 }));
  const modules = data => Object.entries(data.packages).filter(([path]) => path.startsWith('node_modules/'));
  if (JSON.stringify(modules(before)) === JSON.stringify(modules(read(lock)))) continue;
  const dir = mkdtempSync(join(tmpdir(), 'homeledger-smoke-'));
  try {
    const pkg = read(desktop + (runtime ? 'runtime-package.json' : 'package.json'));
    if (runtime) pkg.version = read('package.json').version;
    else copyFileSync(desktop + '.npmrc', join(dir, '.npmrc'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
    copyFileSync(lock, join(dir, 'package-lock.json'));
    for (const workspace of ['packages/shared', 'packages/backend']) {
      mkdirSync(join(dir, workspace), { recursive: true });
      copyFileSync(workspace + '/package.json', join(dir, workspace, 'package.json'));
    }
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', ...(runtime ? ['--omit=dev'] : [])],
      { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
    check(dir, runtime ? serve : pack);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
