import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { ManifestReader } from '../database/manifestDatabase';
import { ManifestSchemaRepository } from './manifestSchemaRepository';

const TABLES = [
  'DestinyInventoryItemDefinition',
  'DestinyPlugSetDefinition',
  'DestinySocketTypeDefinition',
  'DestinySocketCategoryDefinition',
  'DestinyStatDefinition',
  'DestinyStatGroupDefinition',
  'DestinyDamageTypeDefinition',
  'DestinySandboxPerkDefinition',
];
const ROWS = 200;

let directory: string;
let path: string;
let connection: DatabaseSync | undefined;

function build(sql: string) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec(sql);
  sqlite.close();
}

// The production wrapper attaches the file to an in-memory database in the same way.
function openReader(): ManifestReader {
  const sqlite = new DatabaseSync(':memory:');
  connection = sqlite;
  sqlite.prepare('ATTACH DATABASE ? AS manifest').run(path);
  return {
    readAll: <Row>(sql: string, ...values: readonly (string | number)[]) =>
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Rows are untyped in Node's SQLite, as they are in Expo's.
      Promise.resolve().then(() => sqlite.prepare(sql).all(...values) as Row[]),
  };
}

const isValid = () => new ManifestSchemaRepository(openReader()).isValid();

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'god-roll-schema-'));
  path = join(directory, 'fixture.db');
  build(
    TABLES.map((name) => `CREATE TABLE ${name} (id INTEGER PRIMARY KEY, json BLOB);`).join('') +
      `CREATE INDEX idx_fixture ON ${TABLES[0]} (json);
       WITH RECURSIVE ids AS (SELECT 1 AS id UNION ALL SELECT id + 1 FROM ids WHERE id < ${ROWS})
       INSERT INTO ${TABLES[0]} SELECT id, printf('fixture %0500d', id) FROM ids;`,
  );
});

afterEach(() => {
  connection?.close();
  connection = undefined;
  rmSync(directory, { recursive: true, force: true });
});

it('accepts an intact database, including one with extra tables and empty optional ones', async () => {
  build('CREATE TABLE FixtureExtraDefinition (id INTEGER PRIMARY KEY, json BLOB)');
  expect(await isValid()).toBe(true);
});

it.each(TABLES)('requires %s', async (table) => {
  build(`ALTER TABLE ${table} RENAME TO FixtureRenamed`);
  expect(await isValid()).toBe(false);
});

it.each(['id', 'json'])('requires the %s column in every table', async (column) => {
  build(`ALTER TABLE ${TABLES.at(-1)} RENAME COLUMN ${column} TO fixture`);
  expect(await isValid()).toBe(false);
});

it('rejects a view in place of a table', async () => {
  build(`ALTER TABLE ${TABLES[1]} RENAME TO FixtureRenamed;
    CREATE VIEW ${TABLES[1]} AS SELECT id, json FROM FixtureRenamed;`);
  expect(await isValid()).toBe(false);
});

it('rejects a database without item definitions', async () => {
  build(`DELETE FROM ${TABLES[0]}`);
  expect(await isValid()).toBe(false);
});

it('rejects damage that leaves the schema and the first item readable', async () => {
  const bytes = readFileSync(path);
  bytes.fill(0xff, bytes.length - 4096);
  writeFileSync(path, bytes);
  const reader = openReader();
  expect(await reader.readAll(`SELECT id FROM manifest.${TABLES[0]} LIMIT 1`)).toHaveLength(1);
  expect(await new ManifestSchemaRepository(reader).isValid()).toBe(false);
});

it.each([
  { outcome: 'no rows', rows: [] },
  { outcome: 'several rows', rows: [{ quick_check: 'ok' }, { quick_check: 'ok' }] },
  { outcome: 'a problem', rows: [{ quick_check: 'fixture problem' }] },
])('rejects an integrity check that returns $outcome', async ({ rows }) => {
  const reader = openReader();
  const readAll = reader.readAll.bind(reader);
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Replaces the rows of one query.
  reader.readAll = jest.fn((sql: string, ...values: (string | number)[]) =>
    sql.includes('quick_check') ? Promise.resolve(rows) : readAll(sql, ...values),
  ) as ManifestReader['readAll'];
  expect(await new ManifestSchemaRepository(reader).isValid()).toBe(false);
});

it('treats a check that throws as corruption', async () => {
  const reader: ManifestReader = { readAll: () => Promise.reject(new Error('fixture')) };
  expect(await new ManifestSchemaRepository(reader).isValid()).toBe(false);
});
