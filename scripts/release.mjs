import { inspect } from './release-policy.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const git = (...args) => run('git', ...args);
const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
const api = path => JSON.parse(run('gh', 'api', 'repos/{owner}/{repo}/' + path));

export function nextVersion(base, type, beta, tags) {
  const index = ['major', 'minor', 'patch'].indexOf(type);
  if (index < 0 || !/^\d+\.\d+\.\d+$/.test(base)) throw Error('Invalid release settings');
  const target = base.split('.').map((v, i) => i > index ? 0 : Number(v) + Number(i === index)).join('.');
  if (tags.includes('v' + target)) throw Error('Version already exists');
  if (!beta) return target;
  const prefix = 'v' + target + '-beta.';
  const numbers = tags.filter(t => t.startsWith(prefix)).map(t => Number(t.slice(prefix.length))).filter(Number.isInteger);
  return target + '-beta.' + (Math.max(0, ...numbers) + 1);
}

export function closingIssues(log) {
  return [...new Set(Array.from(log.matchAll(/\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)\s+#(\d+)\b/gi), m => Number(m[1])))];
}

export function zimaTemplate(template, version, docker) {
  if (!docker || version.includes('-')) return template;
  const image = /image: irving1flores\/homeledger:\d+\.\d+\.\d+(?=\s)/;
  if (!image.test(template)) throw Error('Missing stable ZimaOS image');
  return template.replace(image, 'image: irving1flores/homeledger:' + version);
}

export function updateVersions(base, version) {
  const update = obj => {
    if (obj.version !== base) throw Error('Inconsistent package versions');
    obj.version = version;
  };
  const workspaces = ['packages/backend', 'packages/frontend', 'packages/shared'];
  for (const dir of ['', ...workspaces, 'packages/desktop']) {
    const path = (dir ? dir + '/' : '') + 'package.json';
    const pkg = json(path);
    update(pkg);
    save(path, pkg);
  }
  for (const path of ['package-lock.json', 'packages/desktop/package-lock.json', 'packages/desktop/runtime-lock.json']) {
    const lock = json(path);
    update(lock);
    update(lock.packages['']);
    for (const dir of workspaces) if (lock.packages[dir]) update(lock.packages[dir]);
    save(path, lock);
  }
  const ha = read('ha-addon/config.yaml');
  if (!ha.includes('version: "' + base + '"')) throw Error('Unexpected Home Assistant version');
  writeFileSync('ha-addon/config.yaml', ha.replace(/^version: .+$/m, 'version: "' + version + '"'));
  const docker = read('ha-addon/Dockerfile');
  writeFileSync('ha-addon/Dockerfile', docker.replace(/io.hass.version="[^"]+"/, 'io.hass.version="' + version + '"'));
}

function plan() {
  const base = json('package.json').version;
  const beta = process.env.BETA === 'true';
  const { bump } = inspect('.', 'v' + base);
  if (bump === 'major' && process.env.BUMP !== 'major') {
    throw Error('Breaking changes require a manual Major release.');
  }
  if (process.env.GITHUB_EVENT_NAME === 'push' && bump !== process.env.BUMP) {
    throw Error('Release type does not match the changes on main.');
  }
  const version = nextVersion(base, process.env.BUMP, beta, git('tag').split('\n'));
  const tag = 'v' + version;
  const range = 'v' + base + '..HEAD';
  const log = git('log', range, '--format=%B');
  if (!log) throw Error('No changes since the previous release');
  const issues = closingIssues(log).map(id => api('issues/' + id)).filter(i => !i.pull_request && i.state === 'closed' && i.state_reason === 'completed');
  const changelog = read('CHANGELOG.md');
  const section = changelog.match(/^## \[Unreleased\]\s*([\s\S]*?)(?=^## \[)/m);
  if (!section) throw Error('Missing Unreleased section');
  const highlights = section[1].trim() || git('log', range, '--no-merges', '--format=- %s (%h)');
  const details = issues.map(i => '- #' + i.number + ' — thanks @' + i.user.login).join('\n');
  const changes = highlights + (details ? '\n\n### Resolved issues\n\n' + details : '');
  updateVersions(base, version);
  const compose = 'docs/compose.zimaos.yaml';
  writeFileSync(compose, zimaTemplate(read(compose), version, process.env.DOCKER === 'true'));
  writeFileSync('CHANGELOG.md', changelog.replace(section[0], () =>
    '## [Unreleased]\n\n## [' + version + '] - ' + new Date().toISOString().slice(0,10) + '\n\n' + changes + '\n\n'));
  mkdirSync('release-plan', { recursive: true });
  const notes = [changes];
  if (process.env.WINDOWS === 'true') notes.push('**Windows x64** — Download `HomeLedger-' + version + '-win-x64.exe`. The installer is unsigned. SHA256SUMS.txt and native source materials are included.');
  if (process.env.DOCKER === 'true') notes.push('**Docker** — `docker pull irving1flores/homeledger:' + version + '` (linux/amd64 and linux/arm64).');
  notes.push('[Full comparison](https://github.com/' + process.env.GITHUB_REPOSITORY + '/compare/v' + base + '...' + tag + ')');
  writeFileSync('release-plan/notes.md', notes.join('\n\n'));
  save('release-plan/issues.json', issues.map(i => i.number));
  writeFileSync('release-plan/version.patch', execFileSync('git', ['diff', '--binary', 'HEAD']));
  appendFileSync(process.env.GITHUB_OUTPUT, 'version=' + version + '\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## ' + tag + '\n\n' + notes.join('\n\n'));
}

function notify() {
  const tag = 'v' + process.env.VERSION;
  const release = api('releases/tags/' + tag);
  if (release.draft || release.prerelease) throw Error('Expected published stable release');
  for (const id of json('release-plan/issues.json')) {
    if (!Number.isSafeInteger(id)) throw Error('Invalid issue number');
    const issue = api('issues/' + id);
    if (issue.state !== 'closed' || issue.state_reason !== 'completed' || issue.pull_request) continue;
    const marker = '<!-- homeledger-release:' + tag + ' -->';
    const comments = run('gh', 'api', '--paginate', 'repos/{owner}/{repo}/issues/' + id + '/comments', '--jq', '.[].body');
    if (!comments.includes(marker)) run('gh', 'issue', 'comment', String(id), '--body',
      'This change is now available in [HomeLedger ' + tag + '](' + release.html_url + '). Thanks for helping improve HomeLedger! Please let us know how it works for you.\n\n' + marker);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'plan') plan();
  else if (process.argv[2] === 'notify') notify();
  else throw Error('Expected plan or notify');
}
