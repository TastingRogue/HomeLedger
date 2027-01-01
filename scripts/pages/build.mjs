import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { readPacks } from '../locales.mjs';
import sharp from 'sharp';
import { locales } from './locales.mjs';
import { guides } from './content.mjs';
import { comparisons } from './comparisons.mjs';
import { questions } from './questions.mjs';

export const root = 'https://tastingrogue.github.io/HomeLedger/';
export const out = 'dist/pages/HomeLedger';
const repo = 'https://github.com/TastingRogue/HomeLedger';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const release = repo + '/releases/tag/v' + version;
const appId = root + '#software';
const currencySource = readFileSync('packages/backend/src/config/currency.ts', 'utf8');
const currencyCodes = currencySource.match(/export const SUPPORTED_CURRENCIES = \[([^\]]+)\]/)?.[1].match(/\b[A-Z]{3}\b/g);
if (!currencyCodes?.length) throw Error('Expected a list of supported currency codes');
const dockerHub = 'https://hub.docker.com/r/irving1flores/homeledger';
const files = repo + '/blob/main/docs/';
const topics = { ...guides, ...comparisons };
const routes = ['', 'docs', ...Object.keys(topics)];
const entries = Object.entries(locales);
const packs = readPacks('locales');
const appLocales = new Map(packs.map(({ meta }) => [meta.code, meta.intlTag]));
if (entries.length !== appLocales.size || entries.some(([code]) => !appLocales.has(code)))
  throw Error('Update scripts/pages translations to match locales/*.json');
for (const [slug, topic] of Object.entries(topics)) {
  for (const [code, t] of entries) {
    const copy = topic[code];
    if (
      !copy ||
      copy.length !== topic.en.length ||
      copy.some((line) => !line.trim()) ||
      !t.captions[topic.image]
    )
      throw Error('Incomplete page translation: ' + code + '/' + slug);
  }
}
const home = readFileSync('docs/index.html', 'utf8');
const escape = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const pathFor = (locale, route) => locale.prefix + (route ? route + '/' : '');
const anchor = (url, label) => `<a href="${escape(url)}">${escape(label)}</a>`;

function assistantIndex() {
  const link = (url, title) => `- [${title}](${url})`;
  return [
    '# HomeLedger by TastingRogue',
    '> Free, open-source personal finance software for self-hosting with Docker or Home Assistant. A Windows desktop preview is also available.',
    'Account currencies: ' + currencyCodes.join(', ') + '.',
    [link(root, 'Official website'), link(repo, 'Source code and MIT license'),
      link(release, 'Release v' + version), link(dockerHub, 'Docker image'),
      link(files + 'USER_MANUAL.md', 'User manual')].join('\n'),
    '## Guides and comparisons',
    Object.entries(topics).map(([slug, topic]) =>
      link(root + pathFor(locales.en, slug), topic.en[1]) + ' — ' + topic.en[2]).join('\n'),
    '## Localized documentation',
    entries.map(([, t]) => link(root + pathFor(t, 'docs'), t.name)).join('\n'),
  ].join('\n\n') + '\n';
}

async function makeImages() {
  const images = new Map();
  const source = new JSDOM(home).window.document;
  const names = new Set(
    [...source.querySelectorAll('img[src^="screenshots/"]')].map((img) => img.src),
  );
  for (const item of Object.values(topics)) names.add('screenshots/' + item.image + '.jpg');
  for (const name of names) {
    const img = sharp(join('docs', name));
    const { width, height } = await img.metadata();
    const sizes = [];
    for (const w of [480, 800, 1280].filter((w) => w < width)) {
      const file = name.replace('.jpg', '-' + w + '.webp');
      await img.clone().resize({ width: w }).webp({ quality: 86 }).toFile(join(out, file));
      sizes.push([file, w]);
    }
    images.set(name, { width, height, sizes });
  }
  return images;
}

function render(lang, t, route, images, verification) {
  const doc = new JSDOM(home).window.document;
  const url = root + pathFor(t, route);
  const up = '../'.repeat(pathFor(t, route).split('/').length - 1) || './';
  const local = (slug) => up + pathFor(t, slug);
  const topic = topics[route];
  const ui = packs.find((pack) => pack.meta.code === lang).ui;
  const manual = files + (lang === 'es' ? 'USER_MANUAL.es.md' : 'USER_MANUAL.md');
  const englishInstructions = topic?.file ? lang !== 'en' : lang !== 'es' && lang !== 'en';
  const guideLink = (slug) => anchor(local(slug), topics[slug][lang][0]);
  const links = (list) => `<div class="guide-links">${list.map(guideLink).join('')}</div>`;
  const directory = `<section id="guides"><h2>${anchor(local('docs'), t.explore)}</h2>
    ${links(Object.keys(guides))}<h3>${t.compare}</h3>${links(Object.keys(comparisons))}</section>`;
  const language = entries
    .map(
      ([code, l]) =>
        `<a lang="${code}" hreflang="${code}" ${code === lang ? 'aria-current="page"' : ''} href="${up + pathFor(l, route)}">${l.name}</a>`,
    )
    .join('');
  const support = `<div class="support-links">${anchor('https://github.com/sponsors/TastingRogue', '♡ ' + t.sponsor)}${anchor('https://buymeacoffee.com/TastingRogue', t.coffee)}</div>`;
  doc.documentElement.lang = lang;
  const nav = doc.querySelector('.mast');
  nav.setAttribute('aria-label', t.nav);
  nav.innerHTML = `<a class="wordmark" href="${local('')}"><img src="${up}homeledger.png" alt="" width="40" height="40"> HomeLedger</a>
    ${guideLink('features')}${anchor(local('') + '#quick-start', t.install)}${anchor(local('docs'), t.docs)}
    <a class="star" href="${repo}">☆ ${t.star}</a>
    <details class="languages"><summary aria-label="${t.language} · ${t.name}">${lang.toUpperCase()}</summary><div>${language}</div></details>`;
  let title = doc.title,
    description = doc.querySelector('meta[name="description"]').content;
  const opening = doc.querySelector('.opening');
  const main = doc.querySelector('main');
  const video = doc.querySelector('video');
  video.src = up + 'tour.mp4';
  video.poster = up + 'screenshots/dashboard-cyberpunk-800.webp';
  video.setAttribute('aria-label', t.video);
  doc.querySelector('link[rel="icon"]').href = up + 'homeledger.png';
  doc.querySelector('link[rel="stylesheet"]').href = up + 'site.css';
  doc.querySelector('script[defer]').src = up + 'site.js';
  if (route || lang !== 'en') {
    doc.querySelector('footer').innerHTML = [
      anchor(local(''), 'HomeLedger'),
      anchor(repo, 'GitHub'),
      anchor(manual, t.manual),
      anchor('https://github.com/sponsors/TastingRogue', t.sponsor),
    ].join(' · ');
  }
  if (route) {
    opening.remove();
    doc.querySelector('script[defer]').remove();
    const [, heading, summary, ...steps] = topic?.[lang] || [null, t.docs, t.intro];
    title = heading.includes('HomeLedger') ? heading : heading + ' | HomeLedger';
    if (route === 'budgeting') title = t.budgetTitle + ' | HomeLedger';
    description = summary;
    const intro = `<header class="intro"><p>${anchor(local(''), 'HomeLedger')} / ${topic ? anchor(local('docs'), t.docs) : t.docs}</p>
      <h1>${escape(heading)}</h1><p>${escape(summary)}</p></header>`;
    if (!topic) {
      const chapters = [
        ...readFileSync('docs/' + manual.split('/').at(-1), 'utf8').matchAll(
          /^(\d+)\. \[.+?\]\(#(.+?)\)/gm,
        ),
      ];
      const chapterLinks = [1, 3, 4, 15, 20, 22].map((n, i) =>
        anchor(manual + '#' + chapters.find((c) => Number(c[1]) === n)[2], t.chapters[i]),
      );
      main.innerHTML =
        intro +
        directory +
        `<section><h2>${anchor(manual, t.manual)}</h2><div class="guide-links">${chapterLinks.join('')}</div>${support}</section>`;
    } else {
      const caption = t.captions[topic.image];
      const image = up + 'screenshots/' + topic.image + '.jpg';
      const instructions = topic.file
        ? files + topic.file
        : manual + '#' + topic.manual[lang === 'es' ? 1 : 0];
      const command = route === 'docker' ? doc.querySelector('#panel-docker pre').outerHTML : '';
      const settings = route === 'multi-currency'
        ? '<p><strong>' + ['settings.title', 'fx.title', 'fx.accountRates'].map(key => escape(ui[key])).join(' → ') + '</strong></p>'
        : '';
      const currencyList = settings
        ? `<p class="currencies"><strong>${escape(ui['settings.currency'])} (${currencyCodes.length})</strong><br>${currencyCodes.join(' · ')}</p>`
        : '';
      main.innerHTML =
        intro +
        `<section class="tutorial"><div><h2>${topic.source ? t.compare : t.steps}</h2>
        ${steps.map((step, i) => `<p>${escape(step)}</p>${route === 'zimaos' && i === 0 ? '<pre><code>' + root + 'zimaos-store/</code></pre>' : i === 0 ? settings : i === 1 ? command : ''}`).join('')}
        ${currencyList}
        <div class="actions">${route === 'windows' ? `<a class="btn btn-primary" href="${repo}/releases">${t.release}</a>` : ''}
        ${anchor(instructions, t.more + (englishInstructions ? ' (EN)' : ''))}
        ${topic.source ? anchor(topic.source, t.source + ' · ' + topic[lang][0]) : ''}</div>${support}</div>
        <figure><a href="${image}"><img src="${image}" alt="${caption}"></a><figcaption>${caption} · ${t.example}</figcaption></figure></section>` +
        directory;
    }
  } else {
    const shot = doc.querySelector('#shot');
    shot.dataset.alt = t.alt;
    shot.alt = 'HomeLedger · ' + t.alt;
    shot.src = doc.querySelector('#full').href = up + 'screenshots/dashboard.jpg';
    if (lang === 'en') {
      main.querySelector('[data-language-count]').textContent = entries.length + ' languages';
      for (const el of main.querySelectorAll('[data-locale-codes]'))
        el.textContent = Object.keys(locales).join('|');
      main.querySelector('#features').insertAdjacentHTML('afterend', directory);
    } else {
      title = t.title;
      description = t.lead;
      opening.firstElementChild.innerHTML = `<h1>${t.heading}</h1><p>${t.lead}</p><div class="actions"><a class="btn btn-primary" href="${local('docker')}">${t.setup}</a><a class="btn btn-secondary" href="#tour">${t.tour}</a></div><p class="small">${guideLink('windows')}</p>${support}`;
      main.innerHTML = `<section id="quick-start"><h2>${t.start}</h2><p class="section-sub">${t.privacy}</p>${links(['docker', 'home-assistant', 'windows', 'zimaos'])}</section>
      <section id="tour"><h2>${t.tour}</h2><p class="section-sub">${t.video}</p>${video.outerHTML}</section>${directory}
      <section id="features"><h2>${t.gallery}</h2><div class="gallery">${[
        'features',
        'budgeting',
        'receipt-scanner',
      ]
        .map((slug) => {
          const [label, , intro] = topics[slug][lang],
            img = up + 'screenshots/' + topics[slug].image + '.jpg';
          return `<figure><a href="${img}"><img src="${img}" loading="lazy" alt="${label}"></a><figcaption>${guideLink(slug)} · ${intro}</figcaption></figure>`;
        })
        .join('')}</div></section>
      <section class="faq" id="faq"><h2>${t.faq}</h2>${t.answers.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>`;
    }
  }

  if (!route) {
    const [, question, answer] = guides['multi-currency'][lang];
    const [ai, compare] = questions[lang];
    const faq = [
      [question, escape(answer) + ' ' + guideLink('multi-currency')],
      [ai, escape(guides.mcp[lang][2]) + ' ' + guideLink('mcp')],
      [compare, Object.keys(comparisons).map(slug =>
        anchor(local(slug), comparisons[slug][lang][1])).join(' · ')],
    ];
    for (const [q, body] of faq) {
      doc.querySelector('#faq').insertAdjacentHTML('beforeend',
        `<details><summary>${escape(q)}</summary><p>${body}</p></details>`);
    }
    doc.querySelector('footer').insertAdjacentHTML('beforeend',
      `<p>${anchor(release, 'HomeLedger v' + version)} · ${anchor(dockerHub, 'Docker Hub')} · ${anchor(up + 'llms.txt', 'llms.txt')}</p>`);
    const list = doc.createElement('p');
    list.className = 'site-languages';
    list.setAttribute('aria-label', t.language);
    list.innerHTML = language;
    doc.querySelector('footer').prepend(list);
  }

  for (const img of doc.images) {
    const key = img.getAttribute('src').replace(/^(?:\.\.?\/)+/, '');
    if (!images.has(key)) continue;
    const { sizes, width, height } = images.get(key);
    img.width = width;
    img.height = height;
    img.decoding = 'async';
    if (!img.hasAttribute('loading')) img.setAttribute('fetchpriority', 'high');
    img.srcset = sizes
      .map(([file, w]) => up + file + ' ' + w + 'w')
      .concat(img.getAttribute('src') + ' ' + width + 'w')
      .join(', ');
    img.sizes = img.closest('.gallery')
      ? '(max-width: 1240px) 96vw, 1200px'
      : '(max-width: 900px) 96vw, (max-width: 1240px) 55vw, 700px';
  }
  doc.title = title;
  doc.querySelector('link[rel="canonical"]').href = url;
  const meta = (name, content) => {
    const attr = name.startsWith('og:') ? 'property' : 'name';
    const tag = doc.head.querySelector(`meta[${attr}="${name}"]`) || doc.createElement('meta');
    tag.setAttribute(attr, name);
    tag.content = content;
    doc.head.append(tag);
  };
  meta('description', description);
  meta('og:url', url);
  meta('og:locale', appLocales.get(lang).replaceAll('-', '_'));
  if (verification && !route && lang === 'en') meta('google-site-verification', verification);
  const preview = root + (topic ? 'screenshots/' + topic.image + '.jpg' : 'social-preview.png');
  for (const key of ['og', 'twitter']) {
    meta(key + ':title', title);
    meta(key + ':description', description);
    meta(key + ':image', preview);
  }
  for (const [code, l] of [...entries, ['x-default', locales.en]]) {
    doc.head.insertAdjacentHTML(
      'beforeend',
      `<link rel="alternate" hreflang="${code}" href="${root + pathFor(l, route)}">`,
    );
  }
  const schema = doc.querySelector('script[type="application/ld+json"]');
  const app = {
    ...JSON.parse(schema.textContent),
    url: root + pathFor(t, ''),
    '@id': appId,
    sameAs: [repo, dockerHub],
    author: { '@type': 'Person', name: 'TastingRogue', url: 'https://github.com/TastingRogue' },
    softwareVersion: version,
    releaseNotes: release,
    isAccessibleForFree: true,
    image: root + 'homeledger.png',
    screenshot: root + 'screenshots/dashboard.jpg',
    featureList: Object.values(guides).map(guide => guide[lang][0]),
    inLanguage: lang,
  };
  schema.textContent = JSON.stringify(
    route
      ? {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          about: { '@type': 'SoftwareApplication', '@id': appId, name: 'HomeLedger', url: root },
          name: title,
          url,
          inLanguage: lang,
          description,
          breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: ['', ...(topic ? ['docs'] : []), route].map((slug, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: slug === 'docs' ? t.docs : slug ? topic[lang][0] : 'HomeLedger',
              item: root + pathFor(t, slug),
            })),
          },
        }
      : {
          ...app,
          description,
          video: {
            '@type': 'VideoObject',
            name: t.tour + ' · HomeLedger',
            description: t.video,
            thumbnailUrl: root + 'screenshots/dashboard-cyberpunk.jpg',
            contentUrl: root + 'tour.mp4',
            duration: 'PT21.6S',
            uploadDate: '2026-12-21T02:24:24-06:00',
          },
        },
  );
  const folder = join(out, pathFor(t, route));
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'index.html'), '<!DOCTYPE html>\n' + doc.documentElement.outerHTML);
  doc.defaultView.close();
  return url;
}

export async function build(verification = '') {
  if (verification && !/^[\w-]+$/.test(verification))
    throw Error('Expected the Google verification code only');
  mkdirSync(out, { recursive: true });
  for (const asset of [
    '.nojekyll',
    'homeledger.png',
    'social-preview.png',
    'site.css',
    'site.js',
    'tour.mp4',
    'screenshots',
  ]) {
    cpSync(join('docs', asset), join(out, asset), { recursive: true });
  }
  const images = await makeImages();
  writeFileSync(join(out, 'llms.txt'), assistantIndex());
  const urls = entries.flatMap(([lang, t]) =>
    routes.map((route) => render(lang, t, route, images, verification)),
  );
  writeFileSync(
    join(out, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => '  <url><loc>' + url + '</loc></url>').join('\n')}
</urlset>\n`,
  );
  return urls;
}
