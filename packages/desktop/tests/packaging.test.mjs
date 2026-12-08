import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('desktop shell cannot package the repository through a local dependency', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  for (const value of Object.values(manifest.dependencies ?? {})) {
    assert.doesNotMatch(value, /^(file:|link:|workspace:)/, 'Use the isolated runtime for application code');
  }
  for (const [name, entry] of Object.entries(lock.packages)) {
    assert.ok(!name.startsWith('../'), `Dependency escapes the desktop package: ${name}`);
    assert.ok(!entry.link, `Desktop dependency links outside its packaged tree: ${name}`);
  }
});
