import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, inspect } from './release-policy.mjs';

const code = ['packages/backend/src/server.ts'];
const change = (message, files = code) => ({ message, files });

test('release policy uses the highest qualifying increment', () => {
  for (const type of ['docs', 'ci', 'test', 'chore', 'refactor']) {
    assert.equal(classify([change(type + ': maintenance')], code).bump, 'none');
  }
  assert.equal(classify([change('fix(api): restore')], code).bump, 'patch');
  assert.equal(classify([change('feat: restore'), change('fix: follow up')], code).bump, 'minor');
  for (const title of ['feat!: new API', 'fix(db)!: migrate', 'chore: migration\n\nBREAKING CHANGE: schema']) {
    assert.equal(classify([change(title), change('feat: unrelated')], code).bump, 'major');
  }
  assert.equal(classify([change('Merge pull request #12 from owner/work\n\nfeat(ui): new view')], code).bump, 'minor');
  assert.equal(classify([change('chore: release v1.7.1')], []).bump, 'none');
});

test('documentation alone does not publish, even with a misleading title', () => {
  const docs = ['README.md', 'docs/index.html'];
  assert.deepEqual(classify([change('feat: manual', docs)], docs), { bump: 'none', image: false });
  assert.equal(classify([change('feat: manual', docs), change('fix: code')], [...code, ...docs]).bump, 'patch');
  assert.equal(classify([], ['.github/workflows/main.yml', 'scripts/release.mjs']).image, false);
  assert.equal(classify([], ['Dockerfile']).image, true);
});

test('real git history includes merged fixes, a later docs push and a stable reset', () => {
  const repo = mkdtempSync(join(tmpdir(), 'homeledger-history-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
  const commit = (file, title) => {
    writeFileSync(join(repo, file), title);
    git('add', file);
    git('commit', '-m', title);
  };
  try {
    git('init', '-b', 'main');
    git('config', 'user.name', 'Release test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    commit('app.js', 'feat: previous version');
    git('tag', 'v1.0.0');
    git('switch', '-c', 'topic');
    commit('app.js', 'fix(core): repair');
    git('switch', 'main');
    git('merge', '--no-ff', 'topic', '-m', 'Merge pull request #9 from owner/topic');
    assert.equal(inspect(repo, 'v1.0.0', 'HEAD^').bump, 'patch');
    commit('README.md', 'docs: instructions');
    assert.deepEqual(inspect(repo, 'v1.0.0', 'HEAD^'), { bump: 'patch', image: false });
    commit('new.js', 'feat: new feature');
    assert.equal(inspect(repo, 'v1.0.0', 'HEAD^').bump, 'minor');
    git('tag', 'v1.1.0');
    assert.equal(inspect(repo, 'v1.1.0', 'HEAD^').bump, 'none');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
