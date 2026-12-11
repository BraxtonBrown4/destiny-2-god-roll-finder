import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('./checkDocumentation.mjs', import.meta.url));

function createRepository(context) {
  const cwd = mkdtempSync(join(tmpdir(), 'doc-check-'));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  execFileSync('git', ['init', '--quiet'], { cwd });
  for (const name of [
    'README.md',
    'MVP.md',
    'CODING_STANDARDS.md',
    'ARCHITECTURE.md',
    'TESTING.md',
    'CHANGELOG.md',
    '.env.example',
  ]) {
    writeFileSync(join(cwd, name), '# Example\n');
  }
  return cwd;
}

function check(cwd) {
  execFileSync('git', ['add', '.'], { cwd });
  // The checker uses the system Git path on Linux and macOS.
  return spawnSync(process.execPath, [checker], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: '' },
  });
}

test('accepts local links and images, reference links, duplicate headings and unchecked external URLs', (context) => {
  const cwd = createRepository(context);
  mkdirSync(join(cwd, 'docs'));
  writeFileSync(
    join(cwd, 'docs', 'My Guide.md'),
    '# A `code` heading\n\n## Repeated\n\n## Repeated\n',
  );
  writeFileSync(join(cwd, 'docs', 'logo.png'), '');
  writeFileSync(
    join(cwd, 'README.md'),
    [
      '# Project',
      '',
      '[same file](#project) and [code heading](docs/My%20Guide.md#a-code-heading)',
      '',
      '[guide][guide] and [directory](/docs/)',
      '',
      '![logo](docs/logo.png) and [external](https://example.invalid/no-request)',
      '',
      '[guide]: docs/My%20Guide.md#repeated-1',
      '',
      '```text',
      '[example snippet](invalid-example.md)',
      '```',
      '',
      '<!-- [hidden example](unused.md) -->',
    ].join('\n'),
  );
  const result = check(cwd);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /7 required files and 5 local links/);
});

test('fails when a required document is missing', (context) => {
  const cwd = createRepository(context);
  rmSync(join(cwd, 'TESTING.md'));
  const result = check(cwd);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /TESTING\.md: required document is missing or untracked/);
});

test('fails when a local path or Markdown fragment is broken', (context) => {
  const cwd = createRepository(context);
  writeFileSync(
    join(cwd, 'README.md'),
    '# Project\n\n[missing](absent.md) and [heading](MVP.md#absent)\n',
  );
  const result = check(cwd);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /README\.md:3: absent\.md: target is missing or untracked/);
  assert.match(result.stderr, /README\.md:3: MVP\.md#absent: Markdown heading is missing/);
});
