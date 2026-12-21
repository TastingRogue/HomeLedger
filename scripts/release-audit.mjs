import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReport } from './check-dependencies.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));

function npm(cwd, args) {
  const result = spawnSync('npm', args, {
    cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, npm_config_force: 'false' },
  });
  if (result.error) throw result.error;
  // npm also exits 1 for a successful partial repair. Only a fresh audit can approve it.
  if (![0, 1].includes(result.status)) throw Error(result.stderr || 'npm audit failed');
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw Error(result.stderr || 'Invalid npm audit response');
  }
  if (report.error) throw Error(report.error.summary || 'npm audit failed');
  return report;
}

function findings(dir, root, production, run) {
  const report = run(dir, ['audit', '--json', '--package-lock-only', ...(production ? ['--omit=dev'] : [])]);
  const total = report.metadata?.vulnerabilities?.total;
  if (report.error || !Number.isInteger(total) || !report.vulnerabilities ||
      total !== Object.keys(report.vulnerabilities).length) {
    throw Error('Incomplete npm audit response');
  }
  if (root && !production && total) {
    try {
      checkReport(report, read(join(dir, 'package-lock.json')));
      return [];
    } catch {
      // Any finding outside the reviewed build-only exception requires remediation.
    }
  }
  return Object.keys(report.vulnerabilities);
}

export function auditRelease({ windows, run = npm }) {
  const targets = ['package-lock.json'];
  if (windows) targets.push('packages/desktop/package-lock.json', 'packages/desktop/runtime-lock.json');
  const repairs = new Map();
  for (const lock of targets) {
    const root = lock === 'package-lock.json';
    const runtime = lock.endsWith('runtime-lock.json');
    const dir = mkdtempSync(join(tmpdir(), 'homeledger-audit-'));
    try {
      const pkg = read(runtime ? 'packages/desktop/runtime-package.json' : join(dirname(lock), 'package.json'));
      if (runtime) pkg.version = read('package.json').version;
      writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
      for (const workspace of pkg.workspaces ?? []) {
        mkdirSync(join(dir, workspace), { recursive: true });
        copyFileSync(join(workspace, 'package.json'), join(dir, workspace, 'package.json'));
      }
      if (!root && !runtime) copyFileSync('packages/desktop/.npmrc', join(dir, '.npmrc'));
      const staged = join(dir, 'package-lock.json');
      copyFileSync(lock, staged);
      const audit = () => {
        const issues = findings(dir, root, runtime, run);
        return root && !issues.length ? findings(dir, true, true, run) : issues;
      };
      const before = audit();
      if (!before.length) {
        console.log(lock + ' passed');
        continue;
      }
      console.log(lock + ' attempting compatible fixes for ' + before.join(', '));
      run(dir, ['audit', 'fix', '--package-lock-only', '--ignore-scripts', '--json',
        ...(runtime ? ['--omit=dev'] : [])]);
      const remaining = audit();
      if (remaining.length) throw Error(lock + ' requires manual review: ' + remaining.join(', '));
      const updated = readFileSync(staged, 'utf8');
      if (updated === readFileSync(lock, 'utf8')) throw Error(lock + ' did not change after repair');
      repairs.set(lock, updated);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Only the lockfiles enter the shared candidate. No separate bot push or release loop.
  for (const [lock, contents] of repairs) {
    writeFileSync(lock, contents);
    console.log('Repaired and verified ' + lock);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- Repaired and verified ' + lock + '\n');
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  auditRelease({ windows: process.env.WINDOWS !== 'false' });
}
