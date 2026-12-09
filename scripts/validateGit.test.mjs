import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const validator = fileURLToPath(new URL('./validateGit.mjs', import.meta.url));

function run(args, cwd) {
  const result = spawnSync(process.execPath, [validator, ...args], { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'validate-git-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Git fixture',
        '-c',
        'user.email=fixture@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim();
  git('init', '--quiet', '--initial-branch=main');
  return { cwd, git };
}

test('branch accepts approved types and rejects invalid issue numbers and slugs', () => {
  for (const type of ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'ci', 'perf', 'spike']) {
    const result = run(['branch', `${type}/11-git-validation2`]);
    assert.equal(result.status, 0, result.stderr);
  }
  for (const branch of [
    'main',
    'feature/11-validator',
    'fix/0-validator',
    'fix/01-validator',
    'fix/validator',
    'fix/11-Validator',
    'fix/11-a--b',
    'fix/11-a_b',
    'fix/11-a-b-',
    'fix/11-a/b',
    'fix/11-abc\n',
    'dependabot/npm_and_yarn/update',
  ]) {
    const result = run(['branch', branch]);
    assert.equal(result.status, 1, branch);
    assert.match(result.stderr, /Branch .* is invalid.*chore\/11-git-validation/);
  }
});

test('PR titles and squash subjects enforce the same Conventional Commit syntax', () => {
  for (const command of ['title', 'squash']) {
    for (const subject of [
      'docs: explain validation',
      'fix(git/range)!: require full history',
      'chore(git): validate metadata (#12)',
    ]) {
      const result = run([command, subject]);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const subject of [
      '',
      'Build git checks',
      'spike: explore options',
      'fix(): empty scope',
      'fix: ',
      'fix:  whitespace',
      'fix: missing space before newline\n',
      'FIX: uppercase type',
      'fix:missing space',
      'Merge pull request #12 from owner/topic',
    ]) {
      const result = run([command, subject]);
      assert.equal(result.status, 1, subject);
      assert.match(result.stderr, /is invalid.*Use a Conventional Commit subject/);
    }
  }
});

test('commit range ignores base history and checks every introduced subject', (t) => {
  const { cwd, git } = repository(t);
  git('commit', '--quiet', '--allow-empty', '-m', 'Legacy commit');
  const base = git('rev-parse', 'HEAD');
  git('commit', '--quiet', '--allow-empty', '-m', 'feat: add validator', '-m', 'Commit body');
  assert.equal(run(['commits', base, 'HEAD'], cwd).status, 0);
  assert.equal(run(['commits', base, base], cwd).status, 0);

  git('commit', '--quiet', '--allow-empty', '-m', 'fix:\ndescription on the next line');
  const first = git('rev-parse', '--short=12', 'HEAD');
  git(
    'commit',
    '--quiet',
    '--allow-empty',
    '--author=example[bot] <bot@example.com>',
    '-m',
    'Update dependencies',
  );
  const second = git('rev-parse', '--short=12', 'HEAD');
  const result = run(['commits', base, 'HEAD'], cwd);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(`Commit ${first} "fix:" is invalid`));
  assert.ok(result.stderr.includes(`Commit ${second} "Update dependencies" is invalid`));
  assert.doesNotMatch(result.stderr, /Legacy commit|add validator/);
});

test('missing refs, shallow clones and invalid CLI syntax fail with guidance', (t) => {
  const { cwd, git } = repository(t);
  git('commit', '--quiet', '--allow-empty', '-m', 'chore: initialize');
  const missing = run(['commits', 'missing-ref', 'HEAD'], cwd);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Git could not read the commit range/);

  const shallow = join(cwd, 'shallow');
  git('clone', '--quiet', '--depth=1', pathToFileURL(cwd).href, shallow);
  const incomplete = run(['commits', 'main', 'HEAD'], shallow);
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stderr, /needs full Git history/);

  const usage = run(['commits', 'main'], cwd);
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /Usage: node scripts\/validateGit.mjs/);
});
