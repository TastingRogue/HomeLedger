import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { nextVersion, closingIssues, updateVersions, zimaTemplate, releaseChanges, releaseNotes } from './release.mjs';

test('release notes prioritize curated text and retain issue credits', () => {
  assert.equal(releaseChanges(' Try **Show in**. ', ['feat: internal details'],
    [{ number: 42, user: { login: 'helper' } }]),
    'Try **Show in**.\n\n### Resolved issues\n\n- #42 — thanks @helper');
});

test('automatic notes group changes, deduplicate and preserve migration instructions', () => {
  const notes = releaseChanges('', [
    'fix(release): verify packaging', 'feat(fx): add rates\n\nRelease-note: Preview your balance.',
    'fix: correct income', 'fix: correct income', 'chore: release v1.2.3',
    'feat!: change format\n\nBREAKING CHANGE: Export before updating.', 'Update translations'
  ]);
  assert.match(notes, /### Breaking changes\n\n- Change format\. Export before updating\./);
  assert.match(notes, /### New features\n\n- Preview your balance\./);
  assert.match(notes, /### Fixes\n\n- Correct income\./);
  assert.equal(notes.match(/Correct income/g).length, 1);
  assert.match(notes, /### Maintenance\n\n- Verify packaging\./);
  assert.doesNotMatch(notes, /release v|feat:|add rates|fix\(release\)/);
});

test('only selected builds have download links and version-pinned instructions', () => {
  const common = { base: '1.12.0', version: '1.13.0-beta.1', repo: 'owner/app' };
  const win = releaseNotes('Intro', { ...common, windows: true });
  assert.ok(win.includes('/releases/download/v1.13.0-beta.1/HomeLedger-1.13.0-beta.1-win-x64.exe'));
  assert.match(win, /unsigned/);
  assert.doesNotMatch(win, /docker pull/);
  const docker = releaseNotes('Intro', { ...common, docker: true });
  assert.ok(docker.includes('docker pull irving1flores/homeledger:1.13.0-beta.1'));
  assert.ok(docker.includes('/compare/v1.12.0...v1.13.0-beta.1'));
  assert.doesNotMatch(docker, /Windows|SHA256SUMS/);
});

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
