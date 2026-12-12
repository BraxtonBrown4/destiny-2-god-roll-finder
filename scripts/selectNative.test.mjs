import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
});
