import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const selector = fileURLToPath(new URL('./selectNative.mjs', import.meta.url));

test('native selection handles docs, mixed changes, renames and unknown revisions', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'native-selection-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      '/usr/bin/git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args],
      { cwd },
    );
  const commit = () => {
    git('add', '.');
    git('commit', '-qm', 'test: select native checks');
  };
  const select = (base) =>
    spawnSync(process.execPath, [selector, base, 'HEAD'], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, PATH: '/nonexistent' },
    });
  function change(...files) {
    for (const file of files) {
      mkdirSync(dirname(join(cwd, file)), { recursive: true });
      writeFileSync(join(cwd, file), 'fixture', { flag: 'a' });
    }
    commit();
    const result = select('HEAD^');
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  git('init', '-q');
  writeFileSync(join(cwd, 'app.ts'), 'initial');
  commit();
  assert.equal(select('HEAD').stdout, 'native=true\n');
  writeFileSync(join(cwd, 'README.md'), 'docs');
  commit();
  assert.equal(select('HEAD^').stdout, 'native=false\n');
  git('mv', 'app.ts', 'CHANGELOG.md');
  commit();
  assert.equal(select('HEAD^^').stdout, 'native=true\n');
  assert.notEqual(select('invalid-revision').status, 0);
  assert.equal(change('docs/MAESTRO.md', 'README.md'), 'native=false\n');
  assert.equal(
    change('scripts/devGit.mjs', 'scripts/checkDocumentation.test.mjs'),
    'native=false\n',
  );
  assert.equal(change('README.md', 'scripts/devGit.mjs'), 'native=true\n');
  assert.equal(change('scripts/devWorkflow.mjs', 'src/app/index.tsx'), 'native=true\n');
  for (const file of [
    'src/app/index.tsx',
    'src/services/database.ts',
    'app.json',
    'package.json',
    'package-lock.json',
    'tests/native/NativePersistenceSmoke.tsx',
    'tests/e2e/home.e2e.yaml',
    '.github/workflows/native-smoke.yml',
    'scripts/nativeSmoke.sh',
    'scripts/selectNative.mjs',
    'scripts/newTool.mjs',
    'docs/file.js',
    'unknown.md',
  ]) {
    assert.equal(change(file), 'native=true\n', file);
  }
  git('rm', 'app.json');
  commit();
  assert.equal(select('HEAD^').stdout, 'native=true\n');
});
