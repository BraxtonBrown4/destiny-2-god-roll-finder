import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrateAppDatabase } from '../src/database/appMigrations.ts';
import { validateNames } from './checkNames.mjs';
import { validateSqliteNames } from './sqliteNames.mjs';

test('accepts owned names, Expo routes and narrow configuration exceptions', () => {
  const files = {
    'src/app/_layout.tsx': '',
    'src/app/index.tsx': '',
    'src/app/+html.tsx': '',
    'src/app/weapons/[weaponHash]+api.ts': '',
    'src/app/+not-found.tsx': '',
    'src/app/+native-intent.tsx': '',
    'src/app/(tabs,settings)/weapon-search.web.tsx': '',
    'src/app/(tabs)/weapons/[weaponHash].tsx': '',
    'src/app/[...routeParts]/index.tsx': '',
    'src/components/WeaponCard.tsx': 'export function WeaponCard() { return <></>; }',
    'src/components/WeaponCard.ios.tsx': 'export default class WeaponCard {}',
    'src/components/WeaponCard.ios.test.tsx': '',
    'src/components/WeaponCard.test.web.tsx': '',
    'src/features/weapon-search/useWeaponSearch.ts': '',
    'src/features/weapon-search/useWeaponSearch.test.tsx': '',
    'src/theme/ThemeProvider.tsx':
      'const ThemeProvider = memo(() => null); export { ThemeProvider as default };',
    'assets/solar-icon.png': '',
    'docs/CODING_STANDARDS.md': '',
    '.github/ISSUE_TEMPLATE/implementation.yml': '',
    '.github/pull_request_template.md': '',
    'app.config.ts': '',
    'eslint.config.cjs': '',
    'expo-env.d.ts': '',
    'android/Generated_File.tsx': '',
    '.env.example':
      '# Example\nexport EXPO_PUBLIC_API_URL=placeholder\nNOTE="first\nnot_a_key=second"\n',
  };
  assert.deepEqual(
    validateNames(Object.keys(files), (file) => files[file]),
    [],
  );
});

test('reports invalid paths, filename/export case, test placement and environment keys', () => {
  const files = {
    'src/app/(Wrong_Group)/index.tsx': '',
    'src/app/[weapon_hash].tsx': '',
    'src/app/WeaponSearch.tsx': '',
    'src/app/+typo.tsx': '',
    'src/app/index.test.tsx': '',
    'src/features/WeaponSearch/helper_module.ts': '',
    'src/components/WeaponCard.tsx': 'export default function Weaponcard() { return null; }',
    'src/components/weaponCard.tsx': 'export default function weaponCard() { return null; }',
    'src/components/Weaponcard.test.tsx': '',
    'src/modules/Missing.test.ts': '',
    'assets/SolarIcon.png': '',
    'docs/Setup.md': '',
    'src/utils/_layout.tsx': '',
    'src/utils/fake.config.ts': '',
    'src/components/WeaponPanel.darwin.tsx': 'export const WeaponPanel = () => null;',
    '.env.example': 'wrongKey=sentinel-value\nBAD-KEY=other-value\n1BAD=example\n',
  };

  const errors = validateNames(Object.keys(files), (file) => files[file]);
  for (const [file, pattern] of [
    ['src/app/(Wrong_Group)/index.tsx', /directory.*valid Expo/],
    ['src/app/[weapon_hash].tsx', /kebab-case Expo route/],
    ['src/app/WeaponSearch.tsx', /kebab-case Expo route/],
    ['src/app/+typo.tsx', /supported special filename/],
    ['src/app/index.test.tsx', /Move tests outside src\/app/],
    ['src/features/WeaponSearch/helper_module.ts', /directory/],
    ['src/features/WeaponSearch/helper_module.ts', /camelCase module/],
    ['src/components/WeaponCard.tsx', /named "WeaponCard".*case-sensitive/],
    ['src/components/weaponCard.tsx', /PascalCase/],
    ['src/components/Weaponcard.test.tsx', /Weaponcard\.tsx.*case-sensitive/],
    ['src/modules/Missing.test.ts', /colocate the test/],
    ['assets/SolarIcon.png', /kebab-case image/],
    ['docs/Setup.md', /UPPER_SNAKE_CASE documentation/],
    ['src/utils/_layout.tsx', /PascalCase/],
    ['src/utils/fake.config.ts', /camelCase module/],
    ['src/components/WeaponPanel.darwin.tsx', /PascalCase/],
    ['.env.example', /"wrongKey".*UPPER_SNAKE_CASE/],
    ['.env.example', /"BAD-KEY".*UPPER_SNAKE_CASE/],
    ['.env.example', /"1BAD".*UPPER_SNAKE_CASE/],
  ]) {
    assert.ok(
      errors.some((error) => error.startsWith(`${file}: `) && pattern.test(error)),
      file,
    );
  }
  assert.doesNotMatch(errors.join('\n'), /sentinel-value|other-value/);
});

test('accepts standalone integration suites and Maestro flows without companion modules', () => {
  const files = [
    'tests/integration/manifestPersistence.integration.test.ts',
    'tests/integration/database/nativeStorage.integration.test.tsx',
    'tests/e2e/weapon-search.e2e.yaml',
    'tests/e2e/offline/offline-search.e2e.yml',
    'tests/integration/database/nativeFixture.ts',
    'tests/integration/database/nativeFixture.test.ts',
  ];
  assert.deepEqual(
    validateNames(files, () => ''),
    [],
  );
});

test('rejects invalid suite names and placements while keeping ordinary tests colocated', () => {
  const fixtures = [
    ['tests/integration/ManifestPersistence.integration.test.ts', /camelCase/],
    ['tests/integration/nativeStorage.integration.test.js', /camelCase/],
    ['tests/integration/nativeStorage.integration.test.ios.ts', /camelCase/],
    ['tests/integration-native/nativeStorage.integration.test.ts', /under tests\/integration/],
    ['tests/e2e/nativeStorage.integration.test.ts', /under tests\/integration/],
    [
      'src/features/tests/integration/nativeStorage.integration.test.ts',
      /under tests\/integration/,
    ],
    ['tests/e2e/WeaponSearch.e2e.yaml', /kebab-case/],
    ['tests/e2e/weapon-search.yaml', /e2e\.yaml/],
    ['tests/e2e/weapon-search.e2e.ts', /e2e\.yaml/],
    ['tests/e2e-native/weapon-search.e2e.yml', /under tests\/e2e/],
    ['tests/integration/weapon-search.e2e.yaml', /under tests\/e2e/],
    ['tests/integration/orphan.test.ts', /colocate the test/],
    ['tests/e2e/orphan.test.ts', /colocate the test/],
    ['src/app/(tabs)/nativeStorage.integration.test.ts', /Move tests outside src\/app/],
    ['src/app/(tabs)/weapon-search.e2e.yml', /Move tests outside src\/app/],
    ['src/app/index.tsx', null],
    ['src/app/index.test.tsx', /Move tests outside src\/app/],
  ];
  const errors = validateNames(
    fixtures.map(([file]) => file),
    () => '',
  );
  for (const [file, diagnostic] of fixtures) {
    const error = errors.find((entry) => entry.startsWith(`${file}: `));
    if (diagnostic) assert.match(error ?? '', diagnostic, file);
    else assert.equal(error, undefined, file);
  }
});

test('checks reusable SQLite table, column and ordered index identifiers', () => {
  assert.deepEqual(
    validateSqliteNames({
      table: 'weapon_perks',
      columns: ['weapon_hash', 'perk_hash'],
      indexes: [
        { name: 'idx_weapon_perks_weapon_hash_perk_hash', columns: ['weapon_hash', 'perk_hash'] },
      ],
    }),
    [],
  );
  assert.deepEqual(
    validateSqliteNames({
      table: 'weapon_perk',
      columns: ['WeaponHash'],
      indexes: [
        { name: 'idx_weapon_perk_perk_hash_weapon_hash', columns: ['weapon_hash', 'perk_hash'] },
      ],
    }),
    [
      'Table "weapon_perk" must use plural snake_case (for example, weapon_perks).',
      'Column "weapon_perk.WeaponHash" must use snake_case.',
      'Index "idx_weapon_perk_perk_hash_weapon_hash" on "weapon_perk" must follow idx_<table>_<columns> (idx_weapon_perk_weapon_hash_perk_hash).',
    ],
  );
});

test('owned table, column and index names follow SQLite naming standards', async (context) => {
  const database = new DatabaseSync(':memory:');
  context.after(() => database.close());
  await migrateAppDatabase({
    execAsync: (sql) => database.exec(sql),
    getAllAsync: (sql) => database.prepare(sql).all(),
    runAsync: (sql, ...params) => database.prepare(sql).run(...params),
  });

  const tables = database
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name",
    )
    .all();
  assert.deepEqual(
    tables.map(({ name }) => name),
    ['app_settings', 'manifest_installations', 'schema_migrations', 'transient_state_entries'],
  );

  const columns = database.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid');
  const indexes = database.prepare("SELECT name FROM pragma_index_list(?) WHERE origin = 'c'");
  const indexColumns = database.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno');
  for (const { name: table } of tables) {
    assert.deepEqual(
      validateSqliteNames({
        table,
        columns: columns.all(table).map(({ name }) => name),
        indexes: indexes.all(table).map(({ name }) => ({
          name,
          columns: indexColumns.all(name).map((column) => column.name),
        })),
      }),
      [],
    );
  }
});

test('CLI validates index paths, ignores untracked files and fails with actionable stderr', (context) => {
  const root = mkdtempSync(join(tmpdir(), 'god-roll-names-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const cli = join(root, 'scripts/checkNames.mjs');
  mkdirSync(dirname(cli));
  copyFileSync(fileURLToPath(new URL('./checkNames.mjs', import.meta.url)), cli);
  symlinkSync(
    fileURLToPath(new URL('../node_modules', import.meta.url)),
    join(root, 'node_modules'),
    'junction',
  );
  const git = (...args) => execFileSync('git', ['-C', root, ...args]);
  const run = () => spawnSync(process.execPath, [cli], { cwd: tmpdir(), encoding: 'utf8' });

  git('init', '--quiet');
  writeFileSync(join(root, 'README.md'), '# Test');
  writeFileSync(join(root, 'Wrong Name.ts'), '');
  git('add', 'README.md');
  assert.equal(run().status, 0);

  git('add', 'Wrong Name.ts');
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Wrong Name\.ts: Use a camelCase module filename\./);
});
