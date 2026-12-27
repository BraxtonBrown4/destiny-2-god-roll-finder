import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const GIT = '/usr/bin/git';

const DATABASES = ['world.content', 'app-state.db', 'game.sqlite', 'game.sqlite3'];
const SIDECARS = DATABASES.flatMap((file) =>
  ['wal', 'shm', 'journal'].map((suffix) => `${file}-${suffix}`),
);
const PRIVATE_PATHS = [
  '.env',
  '.env.local',
  '.env.production',
  '.env.production.local',
  '.envrc',
  'tests/fixtures/.env',
  'world.content.zip',
  'private-data/notes.json',
  ...DATABASES,
  ...SIDECARS,
  'tests/fixtures/world.content',
  'src/database/app-state.db-wal',
];
const PROJECT_PATHS = [
  '.env.example',
  'package.json',
  'src/database/appDatabase.ts',
  'src/services/manifestClient.ts',
  'tests/fixtures/manifestFixture.ts',
  'tests/fixtures/manifest.json',
  'docs/PRIVATE_DATA.md',
];

let directory: string;

function isIgnored(path: string): boolean {
  const { status, stderr } = spawnSync(
    GIT,
    ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '-q', '--', path],
    { cwd: directory, encoding: 'utf8' },
  );
  if (status !== 0 && status !== 1) throw new Error(stderr);
  return status === 0;
}

describe('private data ignore rules', () => {
  beforeEach(() => {
    // A separate repository keeps personal exclude rules from masking a missing pattern.
    directory = mkdtempSync(join(tmpdir(), 'private-data-'));
    execFileSync(GIT, ['init', '-q', '--template='], { cwd: directory });
    copyFileSync(join(ROOT, '.gitignore'), join(directory, '.gitignore'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it.each(PRIVATE_PATHS)('ignores %s', (path) => {
    expect(isIgnored(path)).toBe(true);
  });

  it.each(PROJECT_PATHS)('allows %s', (path) => {
    expect(isIgnored(path)).toBe(false);
  });

  it('matches no tracked file', () => {
    const tracked = execFileSync(
      GIT,
      ['ls-files', '--cached', '--ignored', '--exclude-from=.gitignore'],
      { cwd: ROOT, encoding: 'utf8' },
    );

    expect(tracked).toBe('');
  });
});
