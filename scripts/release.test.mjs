import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { nextVersion, closingIssues, updateVersions, zimaTemplate } from './release.mjs';

test('stable increments, beta numbering, and duplicate protection', () => {
  for (const [kind, version] of [['patch','1.7.1'], ['minor','1.8.0'], ['major','2.0.0']]) {
    assert.equal(nextVersion('1.7.0', kind, false, []), version);
    assert.throws(() => nextVersion('1.7.0', kind, false, ['v' + version]));
  }
  assert.equal(nextVersion('1.7.0', 'minor', true, ['v1.8.0-beta.9','v1.8.0-beta.10','v1.7.1-beta.20']), '1.8.0-beta.11');
  assert.throws(() => nextVersion('1.7.0', 'other', false, []));
});

test('ignore incidental mentions and deduplicate closing references', () => {
  assert.deepEqual(closingIssues('Fixes #42\nCloses #43\nResolved #44\nfix #42\nSee #9'), [42,43,44]);
});

test('candidate updates the runtime and workspace locks without changing dependencies', () => {
  const root = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), 'homeledger-release-'));
  const read = file => JSON.parse(readFileSync(file, 'utf8'));
  const base = read('package.json').version;
  const target = nextVersion(base, 'minor', true, []);
  const deps = read('package-lock.json').packages['node_modules/esquery'];
  try {
    for (const file of ['package.json','package-lock.json','ha-addon/config.yaml','ha-addon/Dockerfile',
      'packages/desktop/package-lock.json','packages/desktop/runtime-lock.json',
      ...['backend','frontend','shared','desktop'].map(dir => 'packages/' + dir + '/package.json')]) {
      mkdirSync(dirname(join(temp,file)), { recursive: true });
      copyFileSync(file, join(temp,file));
    }
    process.chdir(temp);
    updateVersions(base, target);
    assert.equal(read('packages/desktop/runtime-lock.json').packages['packages/backend'].version, target);
    assert.equal(read('package-lock.json').packages['packages/frontend'].version, target);
    assert.deepEqual(read('package-lock.json').packages['node_modules/esquery'], deps);
    assert.ok(readFileSync('ha-addon/config.yaml','utf8').includes('version: "' + target + '"'));
    assert.throws(() => updateVersions(base, target));
  } finally {
    process.chdir(root);
    rmSync(temp, { recursive: true, force: true });
  }
});

test('ZimaOS follows only stable Docker releases', () => {
  const template = readFileSync('docs/compose.zimaos.yaml', 'utf8');
  assert.equal(zimaTemplate(template, '2.0.0-beta.1', true), template);
  assert.equal(zimaTemplate(template, '2.0.0', false), template);
  assert.ok(zimaTemplate(template, '2.0.0', true).includes('image: irving1flores/homeledger:2.0.0'));
  assert.throws(() => zimaTemplate('', '2.0.0', true));
});
