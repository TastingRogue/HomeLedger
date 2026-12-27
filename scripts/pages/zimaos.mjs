import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readPacks } from '../locales.mjs';
import { guides } from './content.mjs';

const source = 'dist/zima-source';
const app = source + '/Apps/HomeLedger';
const template = readFileSync('docs/compose.zimaos.yaml', 'utf8');
const version = template.match(/image: irving1flores\/homeledger:(\d+\.\d+\.\d+)\s/)?.[1];
assert.ok(version, 'Expected a stable Docker tag');
const description = {};
const before_install = {};
for (const { meta } of readPacks('locales')) {
  const locale = meta.intlTag.replaceAll('-', '_');
  description[locale] = guides.zimaos[meta.code][2];
  before_install[locale] = guides.zimaos[meta.code][4];
}

if (process.argv.includes('--check')) {
  const dir = 'dist/pages/HomeLedger/zimaos-store';
  const json = (path) => JSON.parse(readFileSync(dir + path, 'utf8'));
  const index = json('/index.json');
  assert.equal(index.version, 2);
  assert.equal(index.base_url, 'https://tastingrogue.github.io/HomeLedger/zimaos-store');
  assert.equal(index.apps.length, 1);
  const item = index.apps[0];
  assert.equal(item.id, 'io.github.tastingrogue.homeledger');
  assert.equal(item.title, 'HomeLedger');
  assert.equal(item.version, version);
  assert.deepEqual(item.architectures.sort(), ['amd64', 'arm64']);
  assert.deepEqual(readFileSync(dir + item.icon), readFileSync('docs/homeledger.png'));
  assert.ok(readFileSync(dir + json(item.meta_url).screenshot_link[0]).length);
  for (const locale of Object.keys(description)) {
    const path =
      locale === 'en_US' ? item.meta_url : item.meta_url.replace('.json', '.' + locale + '.json');
    assert.equal(json(path).tips.before_install, before_install[locale]);
  }
  for (const suffix of ['', '.amd64', '.arm64']) {
    const path = item.compose_url.replace('.yml', suffix + '.yml');
    const file = readFileSync(dir + path, 'utf8');
    assert.ok(file.includes('image: irving1flores/homeledger:' + version));
    assert.ok(file.includes(index.base_url + item.icon));
    assert.ok(file.includes('homeledger-data:/data') && file.includes('JWT_SECRET: ""'));
  }
  console.log('Verified ZimaOS catalog for HomeLedger ' + version);
} else {
  mkdirSync(app, { recursive: true });
  copyFileSync('docs/homeledger.png', app + '/icon.png');
  copyFileSync('docs/screenshots/dashboard.jpg', app + '/dashboard.jpg');
  writeFileSync(source + '/supported-languages.json', JSON.stringify(Object.keys(description)));
  writeFileSync(
    source + '/store-config.json',
    JSON.stringify({
      version: 2,
      store_id: 'io.github.tastingrogue.store',
      name: { en_US: 'HomeLedger' },
      maintainer: 'TastingRogue',
      description,
    }),
  );

  // Store editors need a literal input. An empty secret prevents production startup.
  const compose = template
    .replace(/  icon: https:.*homeledger.png/, '  icon: icon.png')
    .replace(/JWT_SECRET: "\$\{JWT_SECRET:.*\}"/, 'JWT_SECRET: ""');
  assert.ok(compose.includes('JWT_SECRET: ""') && compose.includes('icon: icon.png'));
  const metadata = {
    version,
    description,
    tagline: description,
    tips: { before_install },
    screenshot_link: ['dashboard.jpg'],
  };
  writeFileSync(
    app + '/docker-compose.yml',
    compose.trimEnd() +
      '\n' +
      Object.entries(metadata)
        .map(([key, value]) => '  ' + key + ': ' + JSON.stringify(value) + '\n')
        .join(''),
  );
}
