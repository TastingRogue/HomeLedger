import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { build, out, root } from './pages/build.mjs';
import { locales } from './pages/locales.mjs';

const verification = process.env.GOOGLE_SITE_VERIFICATION;
const expected = await build(verification);
const read = (path) => readFileSync(join(out, path), 'utf8');
const xml = new JSDOM(read('sitemap.xml'), { contentType: 'text/xml' }).window.document;
const urls = [...xml.querySelectorAll('urlset > url > loc')].map((el) => el.textContent);
assert.deepEqual(urls, expected);
assert.equal(new Set(urls).size, urls.length);
const pages = new Map(
  urls.map((url) => [
    url,
    new JSDOM(read(url.slice(root.length) + 'index.html'), { url }).window.document,
  ]),
);
const titles = new Set();
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const release = 'https://github.com/TastingRogue/HomeLedger/releases/tag/v' + version;
const index = read('llms.txt');
assert.ok(index.includes(release));
const indexed = new Set([...index.matchAll(/\]\((https:\/\/[^)]+)\)/g)].map(m => m[1]));
for (const link of indexed) if (link.startsWith(root)) assert.ok(pages.has(link), link);
for (const locale of Object.values(locales)) assert.ok(indexed.has(root + locale.prefix + 'docs/'));
const graph = new Map();
for (const [url, doc] of pages) {
  const links = new Set();
  graph.set(url, links);
  const one = (selector) => {
    const found = doc.querySelectorAll(selector);
    assert.equal(found.length, 1, url + ' ' + selector);
    return found[0];
  };
  one('h1');
  assert.ok(doc.title && !titles.has(doc.title), url + ' duplicate or missing title');
  titles.add(doc.title);
  assert.ok(one('meta[name="description"]').content.length > 30, url);
  assert.equal(one('link[rel="canonical"]').href, url);
  assert.equal(one('meta[property="og:url"]').content, url);
  assert.equal(one('meta[name="robots"]').content, 'index, follow');
  const lang = doc.documentElement.lang;
  assert.ok(locales[lang]);
  assert.ok(!/\b(undefined|null)\b/.test(doc.body.textContent), url);
  const { intlTag } = JSON.parse(readFileSync('locales/' + lang + '.json', 'utf8')).meta;
  assert.equal(one('meta[property="og:locale"]').content, intlTag.replaceAll('-', '_'));
  assert.equal(one('.languages a[aria-current="page"]').href, url);
  assert.equal(doc.querySelectorAll('.languages a').length, Object.keys(locales).length);
  const slug = url.slice(root.length + locales[lang].prefix.length);
  for (const [code, locale] of Object.entries({ ...locales, 'x-default': locales.en })) {
    const alt = one('link[hreflang="' + code + '"]').href;
    assert.equal(alt, root + locale.prefix + slug);
    assert.ok(pages.has(alt), alt);
    if (code !== 'x-default') {
      const link = one('.languages a[hreflang="' + code + '"]');
      assert.equal(link.href, alt);
      assert.equal(link.textContent, locale.name);
    }
  }
  const schema = JSON.parse(one('script[type="application/ld+json"]').textContent);
  assert.equal(schema.url, url);
  assert.equal(schema.inLanguage, lang);
  const assets = [one('meta[property="og:image"]').content];
  if (slug && lang === 'en') assert.ok(indexed.has(url), url);
  if (slug) assert.equal(schema.about['@id'], root + '#software');
  if (slug === 'multi-currency/') {
    const codes = one('.currencies').textContent.match(/\b[A-Z]{3}\b/g);
    assert.ok(codes.includes('EUR') && codes.includes('GBP'));
    assert.equal(new Set(codes).size, codes.length);
    assert.ok(index.includes(codes.join(', ')));
  }
  if (!slug) {
    assert.equal(schema['@type'], 'SoftwareApplication');
    assert.equal(schema['@id'], root + '#software');
    assert.equal(schema.softwareVersion, version);
    assert.equal(schema.releaseNotes, release);
    assert.ok([...doc.links].some(a => a.href === release));
    assert.ok([...doc.querySelectorAll('#faq a')].some(a => a.href === url + 'multi-currency/'));
    assets.push(schema.image, schema.screenshot);
    assert.equal(schema.video.contentUrl, one('#tour video').src);
    assets.push(schema.video.thumbnailUrl);
    for (const btn of doc.querySelectorAll('[data-view]'))
      assets.push(root + 'screenshots/' + btn.dataset.view + '.jpg');
    if (verification && url === root)
      assert.equal(one('meta[name="google-site-verification"]').content, verification);
  }
  for (const img of doc.images) {
    assert.ok(img.hasAttribute('alt'), img.src);
    for (const item of img.srcset.split(',').filter(Boolean))
      assets.push(item.trim().split(/\s/)[0]);
  }
  for (const el of doc.querySelectorAll('[src],[href],[poster]')) {
    for (const key of ['src', 'href', 'poster'])
      if (el.hasAttribute(key)) assets.push(el.getAttribute(key));
    if (el.matches('a[href]')) links.add(el.href.split('#')[0]);
  }
  for (const value of assets) {
    const target = new URL(value, url);
    if (target.origin !== new URL(root).origin) continue;
    const hash = target.hash;
    target.hash = '';
    assert.ok(target.href.startsWith(root), target.href);
    if (pages.has(target.href)) {
      if (hash)
        assert.ok(
          pages.get(target.href).getElementById(decodeURIComponent(hash.slice(1))),
          url + ' ' + value,
        );
    } else {
      assert.ok(
        !target.href.endsWith('/') && existsSync(join(out, target.href.slice(root.length))),
        url + ' ' + value,
      );
    }
  }
}
const seen = new Set([root]);
for (const url of seen) for (const link of graph.get(url)) if (pages.has(link)) seen.add(link);
assert.deepEqual(seen, new Set(urls), 'Unreachable pages');
console.log(
  'Verified ' +
    urls.length +
    ' pages, sitemap, metadata, language alternates, internal links and assets.',
);
