import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';

import { DEFINITION_TABLES, type DefinitionTable } from '../constants/manifestSchema';
import type { ManifestReader } from '../database/manifestDatabase';
import { isBungieHash, type BungieHash } from '../utils/bungieHash';
import { ManifestDefinitionRepository } from './manifestDefinitionRepository';

// Invented hashes on both sides of the signed 32-bit limit.
const LOW = hash(1_001);
const HIGH = hash(4_000_001_001);
const ABSENT = hash(4_000_001_002);
const ITEMS = 'DestinyInventoryItemDefinition';

let sqlite: DatabaseSync;
let repository: ManifestDefinitionRepository;
let readAll: jest.Mock<(sql: string, ...values: readonly (string | number)[]) => unknown[]>;

function hash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error('Expected a valid hash.');
  return value;
}

/** Use real SQLite for every query. Rows are returned unchecked, as Expo returns them. */
function createReader(read: (sql: string, ...values: (string | number)[]) => unknown[]) {
  return {
    readAll: <Row>(sql: string, ...values: readonly (string | number)[]) =>
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- ManifestReader leaves the row type to its caller, so a substitute has to assert it too.
      Promise.resolve().then(() => read(sql, ...values) as Row[]),
  } satisfies ManifestReader;
}

function insert(id: number, json: string | Buffer | null, table: DefinitionTable = ITEMS) {
  sqlite.prepare(`INSERT INTO manifest.${table} VALUES (?, ?)`).run(id, json);
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec("ATTACH ':memory:' AS manifest");
  // No primary key, so that repeated ids can be tested.
  for (const table of DEFINITION_TABLES) {
    sqlite.exec(`CREATE TABLE manifest.${table} (id INTEGER, json BLOB)`);
  }
  readAll = jest.fn((sql: string, ...values: readonly (string | number)[]) =>
    sqlite.prepare(sql).all(...values),
  );
  repository = new ManifestDefinitionRepository(createReader(readAll));
});

afterEach(() => sqlite.close());

describe('Manifest definition lookup', () => {
  it('finds text and blob definitions on both sides of the signed limit', async () => {
    const low = { hash: LOW, displayProperties: { name: 'Synthetic "low" ünit' } };
    const high = { hash: HIGH, unrecognized: [null, { kept: true }] };
    insert(1_001, JSON.stringify(low));
    insert(-294_966_295, Buffer.from(JSON.stringify(high)));

    const lookups = await repository.findDefinitions(ITEMS, [HIGH, ABSENT, LOW]);
    expect([...lookups]).toEqual([
      [HIGH, { status: 'found', value: high }],
      [ABSENT, { status: 'missing' }],
      [LOW, { status: 'found', value: low }],
    ]);
  });

  it.each(DEFINITION_TABLES)('reads %s from its own table', async (table) => {
    for (const other of DEFINITION_TABLES) {
      insert(LOW, JSON.stringify({ hash: LOW, table: other }), other);
    }
    const lookups = await repository.findDefinitions(table, [LOW]);
    expect(lookups.get(LOW)).toEqual({ status: 'found', value: { hash: LOW, table } });
  });

  it.each([
    { label: 'null', json: null },
    { label: 'empty text', json: '' },
    { label: 'truncated JSON', json: '{"hash":1001' },
    { label: 'an array', json: '[1001]' },
    { label: 'a JSON null', json: 'null' },
    { label: 'no embedded hash', json: '{}' },
    { label: 'another hash', json: '{"hash":1002}' },
    { label: 'a text hash', json: '{"hash":"1001"}' },
    { label: 'invalid UTF-8', json: Buffer.from([0xff, 0xfe]) },
  ])('reports $label as malformed without losing other definitions', async ({ json }) => {
    insert(LOW, json);
    insert(1_002, '{"hash":1002}');
    const lookups = await repository.findDefinitions(ITEMS, [LOW, hash(1_002)]);
    expect(lookups.get(LOW)).toEqual({ status: 'malformed' });
    expect(lookups.get(hash(1_002))?.status).toBe('found');
  });

  it('reports a repeated row as malformed, even when an earlier copy was usable', async () => {
    insert(LOW, '{"hash":1001,"copy":1}');
    insert(LOW, '{"hash":1001,"copy":2}');
    insert(LOW, '{"hash":1001,"copy":3}');
    const lookups = await repository.findDefinitions(ITEMS, [LOW]);
    expect([...lookups]).toEqual([[LOW, { status: 'malformed' }]]);
  });

  it('ignores rows whose id is invalid or was not requested', async () => {
    const reader = createReader(() => [
      { id: 4_000_001_001, json: '{"hash":4000001001}' },
      { id: '1001', json: '{"hash":1001}' },
      { id: null, json: null },
      { id: 1_002, json: '{"hash":1002}' },
    ]);
    const lookups = await new ManifestDefinitionRepository(reader).findDefinitions(ITEMS, [
      LOW,
      HIGH,
    ]);
    expect([...lookups.values()]).toEqual([{ status: 'missing' }, { status: 'missing' }]);
  });

  it('asks once for repeated hashes and not at all for an empty request', async () => {
    insert(LOW, '{"hash":1001}');
    expect((await repository.findDefinitions(ITEMS, [])).size).toBe(0);
    expect(readAll).not.toHaveBeenCalled();
    expect((await repository.findDefinitions(ITEMS, [LOW, LOW])).size).toBe(1);
    expect(readAll).toHaveBeenCalledTimes(1);
    expect(readAll).toHaveBeenCalledWith(expect.any(String), '[1001]');
  });

  it('handles a batch larger than the SQLite variable limit', async () => {
    const hashes = [...Array(40_000).keys()].map((index) => hash(3_000_000_000 + index));
    insert(3_000_039_999 | 0, '{"hash":3000039999}');
    const lookups = await repository.findDefinitions(ITEMS, hashes);
    expect(lookups.size).toBe(hashes.length);
    expect([...lookups.values()].filter(({ status }) => status === 'found')).toHaveLength(1);
    expect(lookups.get(hash(3_000_039_999))?.status).toBe('found');
    expect(readAll).toHaveBeenCalledTimes(1);
  });

  it('rejects an unknown table before querying', async () => {
    for (const table of ['sqlite_schema', 'toString', `${ITEMS}; DROP TABLE x`]) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Simulates a caller that bypasses the type checker.
      const lookup = repository.findDefinitions(table as DefinitionTable, [LOW]);
      await expect(lookup).rejects.toThrow('Unknown definition table.');
    }
    expect(readAll).not.toHaveBeenCalled();
  });

  it('passes database failures to the caller', async () => {
    sqlite.exec(`DROP TABLE manifest.${ITEMS}`);
    await expect(repository.findDefinitions(ITEMS, [LOW])).rejects.toThrow('no such table');
  });
});
