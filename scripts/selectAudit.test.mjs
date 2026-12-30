import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const selector = fileURLToPath(new URL('./selectAudit.mjs', import.meta.url));

function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'audit-selection-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      '/usr/bin/git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args],
      { cwd, encoding: 'utf8', stdio: 'pipe' },
    );
  const commit = () => {
    git('add', '.');
    git('commit', '-qm', 'test: select audit policy');
  };
  const change = (...files) => {
    for (const file of files) {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), 'fixture\n', { flag: 'a' });
    }
    commit();
  };
  const run = (...args) => {
    const result = spawnSync(process.execPath, [selector, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, PATH: '/nonexistent' },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const select = (...revisions) => run('pull_request', ...revisions);
  git('init', '-q', '-b', 'main');
  change('package.json', 'package-lock.json', 'src/app.ts');
  return { git, commit, change, run, select };
}

test('code, docs and workflow changes report findings without blocking', (t) => {
  const { change, select } = repository(t);
  for (const files of [
    ['src/app.ts'],
    ['README.md', 'docs/MAESTRO.md'],
    ['.github/workflows/pr-validation.yml', 'src/package.json.ts', 'src/package.ts'],
  ]) {
    change(...files);
    assert.equal(select('HEAD^', 'HEAD'), 'blocking=false\n', files.join());
  }
});

test('any npm file change blocks, alone, nested or mixed with code', (t) => {
  const { change, select } = repository(t);
  for (const files of [
    ['package.json'],
    ['package-lock.json'],
    ['.npmrc'],
    ['npm-shrinkwrap.json'],
    ['tools/example/package.json'],
    ['src/app.ts', 'package-lock.json'],
  ]) {
    change(...files);
    assert.equal(select('HEAD^', 'HEAD'), 'blocking=true\n', files.join());
  }
});

test('renaming an npm file in either direction and deleting one block', (t) => {
  const { git, commit, select } = repository(t);
  for (const args of [
    ['mv', 'package-lock.json', 'old-lock.txt'],
    ['mv', 'old-lock.txt', 'package-lock.json'],
    ['rm', '-q', 'package-lock.json'],
  ]) {
    git(...args);
    commit();
    assert.equal(select('HEAD^', 'HEAD'), 'blocking=true\n', args.join(' '));
  }
});

test('an npm change in an earlier commit of the pull request blocks', (t) => {
  const { change, select } = repository(t);
  change('.npmrc');
  change('src/app.ts');
  assert.equal(select('HEAD^^', 'HEAD'), 'blocking=true\n');
});

test('npm changes made only on main do not block the pull request', (t) => {
  const { git, change, select } = repository(t);
  git('switch', '-qc', 'ticket');
  change('src/app.ts');
  git('switch', '-q', 'main');
  change('package-lock.json');
  assert.equal(select('main', 'ticket'), 'blocking=false\n');
  git('switch', '-q', 'ticket');
  git('merge', '-q', '--no-ff', 'main', '-m', 'chore(sync): incorporate current main');
  assert.equal(select('main', 'ticket'), 'blocking=false\n');
});

test('missing, unknown, unrelated or empty comparisons block', (t) => {
  const { git, change, select } = repository(t);
  change('src/app.ts');
  git('switch', '-q', '--orphan', 'unrelated');
  change('src/app.ts');
  for (const revisions of [
    [],
    ['', ''],
    ['main', ''],
    ['', 'main'],
    ['a'.repeat(40), 'main'],
    ['--output=leak', 'main'],
    ['main', 'unrelated'],
    ['main', 'main'],
  ]) {
    assert.equal(select(...revisions), 'blocking=true\n', JSON.stringify(revisions));
  }
});

test('only an exact push event warns without a comparison', (t) => {
  const { change, run } = repository(t);
  change('package-lock.json');
  assert.equal(run('push', '', ''), 'blocking=false\n');
  assert.equal(run('push', 'HEAD^', 'HEAD'), 'blocking=false\n');
  change('src/app.ts');
  for (const args of [
    [],
    ['', 'HEAD^', 'HEAD'],
    ['Push', 'HEAD^', 'HEAD'],
    ['schedule', 'HEAD^', 'HEAD'],
    ['pull_request_target', 'HEAD^', 'HEAD'],
    ['HEAD^', 'HEAD'],
  ]) {
    assert.equal(run(...args), 'blocking=true\n', JSON.stringify(args));
  }
});
