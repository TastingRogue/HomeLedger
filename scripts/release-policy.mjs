import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = path => /^(?:docs\/|.*\.md$|LICENSE$)/i.test(path);
const runtime = path => !docs(path) && !/^(?:\.github\/|scripts\/|packages\/desktop\/)|\.(?:spec|test)\.[cm]?[jt]s$/.test(path);

export function classify(commits, changed) {
  let bump = 'none';
  if (changed.some(path => !docs(path))) {
    for (const { message, files } of commits) {
      if (!files.some(path => !docs(path))) continue;
      // A GitHub merge commit carries the PR title after the blank line.
      const title = message.replace(/^Merge pull request #\d+ from [^\n]+\n\n/, '').split('\n')[0];
      const conventional = /^([\w-]+)(?:\([^)]+\))?(!)?:\s+\S/i.exec(title);
      if (conventional?.[2] || /^BREAKING[ -]CHANGE:\s+\S/m.test(message)) {
        bump = 'major';
        break;
      }
      const kind = conventional?.[1].toLowerCase();
      if (kind === 'feat') bump = 'minor';
      if (kind === 'fix' && bump === 'none') bump = 'patch';
    }
  }
  return { bump, image: changed.some(runtime) };
}

export function inspect(repo, base, before) {
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  git('merge-base', '--is-ancestor', base, 'HEAD');
  const paths = (from, to) => git('diff', '--no-renames', '--name-only', '-z', from, to).split('\0').filter(Boolean);
  const commits = git('rev-list', base + '..HEAD').split('\n').filter(Boolean).map(sha => ({
    message: git('show', '-s', '--format=%B', sha),
    files: paths(sha + '^1', sha),
  }));
  const result = classify(commits, paths(base, 'HEAD'));
  // A docs push may follow a feature during the quiet period. Keep that feature.
  const current = paths(before && !/^0+$/.test(before) ? before : base, 'HEAD');
  return { ...result, image: current.some(runtime) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = 'v' + JSON.parse(readFileSync('package.json', 'utf8')).version;
  const { bump, image } = inspect('.', base, process.env.BEFORE);
  appendFileSync(process.env.GITHUB_OUTPUT, `bump=${bump}\nimage=${image}\n`);
  const decision = bump === 'major'
    ? 'Breaking change detected. Review backup compatibility, then run Create Release manually with Major.'
    : bump === 'none' ? 'No automatic release.' : `Automatic ${bump} release after ten quiet minutes.`;
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Changes since ${base}. ${decision}\n`);
}
