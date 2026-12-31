import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditRelease } from './release-audit.mjs';

const clean = { metadata: { vulnerabilities: { total: 0 } }, vulnerabilities: {} };
const vulnerable = {
  metadata: { vulnerabilities: { total: 1 } },
  vulnerabilities: { example: { severity: 'moderate' } },
};

function fixture(t) {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'release-fixture-'));
  const summary = process.env.GITHUB_STEP_SUMMARY;
  process.env.GITHUB_STEP_SUMMARY = join(dir, 'summary');
  process.chdir(dir);
  t.after(() => {
    process.chdir(cwd);
    if (summary === undefined) delete process.env.GITHUB_STEP_SUMMARY;
    else process.env.GITHUB_STEP_SUMMARY = summary;
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync('packages/desktop', { recursive: true });
  writeFileSync('packages/desktop/.npmrc', 'omit=peer');
  for (const [prefix, name] of [['', 'app'], ['packages/desktop/', 'tools'], ['packages/desktop/runtime-', 'runtime']]) {
    writeFileSync(prefix + 'package.json', JSON.stringify({ name, version: '1.0.0' }));
    writeFileSync(prefix + (name === 'runtime' ? 'lock.json' : 'package-lock.json'), '{}');
  }
}

test('repairs all three locks, rechecks production and continues with a clean second run', t => {
  fixture(t);
  const fixed = [];
  const verified = [];
  function run(dir, args) {
    const name = JSON.parse(readFileSync(join(dir, 'package.json'))).name;
    const lock = join(dir, 'package-lock.json');
    if (args.includes('fix')) {
      assert.ok(args.includes('--ignore-scripts') && args.includes('--package-lock-only'));
      assert.ok(!args.includes('--force'));
      fixed.push(name);
      writeFileSync(lock, '{"repaired":true}');
      return;
    }
    if (!JSON.parse(readFileSync(lock)).repaired) return vulnerable;
    verified.push(name + (args.includes('--omit=dev') ? '-prod' : ''));
    return clean;
  }
  auditRelease({ windows: true, run });
  assert.deepEqual(verified, ['app', 'app-prod', 'tools', 'runtime-prod']);
  auditRelease({ windows: true, run });
  assert.deepEqual(fixed, ['app', 'tools', 'runtime']);
  assert.equal(readFileSync('packages/desktop/runtime-lock.json', 'utf8'), '{"repaired":true}');
});

test('a remaining finding prevents partial repairs from entering the candidate', t => {
  fixture(t);
  const run = (dir, args) => {
    const lock = join(dir, 'package-lock.json');
    if (args.includes('fix')) writeFileSync(lock, '{"repaired":true}');
    return JSON.parse(readFileSync(lock)).repaired && !readFileSync(join(dir, 'package.json'), 'utf8').includes('tools')
      ? clean : vulnerable;
  };
  assert.throws(() => auditRelease({ windows: true, run }), /manual review: example/);
  assert.equal(readFileSync('package-lock.json', 'utf8'), '{}');
});

test('Docker-only releases skip desktop checks and reject incomplete responses', t => {
  fixture(t);
  const calls = [];
  auditRelease({ windows: false, run: (_, args) => { calls.push(args); return clean; } });
  assert.equal(calls.length, 2);
  assert.ok(calls[1].includes('--omit=dev'));
  assert.throws(() => auditRelease({ windows: false, run: () => ({ error: 'offline' }) }), /Incomplete/);
});

test('a blocked glob override advances one major only after a clean re-audit', t => {
  fixture(t);
  const pkg = { name: 'app', version: '1.0.0', overrides: { glob: '^14.0.2', other: '1.0.0' } };
  const lock = version => JSON.stringify({ packages: { 'node_modules/glob': { version } } });
  writeFileSync('package.json', JSON.stringify(pkg));
  writeFileSync('package-lock.json', lock('14.0.7'));
  const finding = { ...vulnerable, vulnerabilities: { glob: { severity: 'moderate' } } };
  let blocked = true;
  function run(dir, args) {
    const file = join(dir, 'package-lock.json');
    if (args.includes('fix')) {
      assert.ok(args.includes('--ignore-scripts') && !args.includes('--force'));
      const staged = JSON.parse(readFileSync(join(dir, 'package.json')));
      if (staged.overrides.glob === '^15.0.0') writeFileSync(file, lock('15.0.20'));
      return;
    }
    return !blocked && readFileSync(file, 'utf8') === lock('15.0.20') ? clean : finding;
  }
  assert.throws(() => auditRelease({ windows: false, run }), /manual review/);
  assert.equal(readFileSync('package.json', 'utf8'), JSON.stringify(pkg));
  assert.equal(readFileSync('package-lock.json', 'utf8'), lock('14.0.7'));
  blocked = false;
  auditRelease({ windows: false, run });
  assert.deepEqual(JSON.parse(readFileSync('package.json')).overrides, { glob: '^15.0.0', other: '1.0.0' });
  assert.equal(readFileSync('package-lock.json', 'utf8'), lock('15.0.20'));
});
