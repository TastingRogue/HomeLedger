import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const page = resolve('docs/index.html');
const html = readFileSync(page, 'utf8');
const missing = [];
for (const [, value] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (/^(?:[a-z]+:|\/\/|#)/i.test(value)) continue;
  const path = resolve(dirname(page), value.split(/[?#]/)[0]);
  if (!existsSync(path)) missing.push(value);
}
for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
  if (!html.includes(`id="${id}"`)) missing.push('#' + id);
}
for (const [, view] of html.matchAll(/data-view="([^"]+)"/g)) {
  if (!existsSync(resolve(dirname(page), 'screenshots', view + '.jpg'))) missing.push(view);
}
if (missing.length) throw new Error(`Missing Pages resources: ${missing.join(', ')}`);
console.log('Pages links and images verified.');
