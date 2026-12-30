import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { DEFINITION_TABLES, type DefinitionTable } from '../../src/constants/manifestSchema';
import { ManifestDatabase } from '../../src/database/manifestDatabase';
import { ManifestDefinitionRepository } from '../../src/repositories/manifestDefinitionRepository';
import { supportsRoll } from '../../src/repositories/rollCompatibility';
import type { WeaponSocket } from '../../src/repositories/weaponModels';
import { WeaponSocketRepository } from '../../src/repositories/weaponSocketRepository';
import { isBungieHash, toSqliteId, type BungieHash } from '../../src/utils/bungieHash';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const ITEMS = 'DestinyInventoryItemDefinition';
const PLUG_SETS = 'DestinyPlugSetDefinition';

// Every name and hash is invented. Hashes above 2,147,483,647 have negative row ids.
const RIFLE = hash(4_100_001_001);
const REISSUED_RIFLE = hash(1_100_002);
const SWORD = hash(4_100_001_003);
const DAMAGED = hash(1_100_004);

const FRAME = hash(1_200_001);
const BARREL = hash(4_100_002_002);
const BATTERY = hash(1_200_003);
const ORIGIN = hash(4_100_002_004);
const BLADE = hash(1_200_005);
const GUARD = hash(4_100_002_006);
const SHADER = hash(1_200_007);
const ALDER = hash(4_100_003_001);
const BIRCH = hash(1_300_002);
const CEDAR = hash(4_100_003_003);
const DOGWOOD = hash(1_300_004);
const ELM = hash(4_100_003_005);
const TRUNCATED = hash(4_100_003_006);

const FIRST_TRAITS = hash(4_100_004_001);
const SECOND_TRAITS = hash(1_400_002);
const ABSENT_SET = hash(4_100_004_003);

const PLUG_CATEGORIES: readonly [BungieHash, string][] = [
  [FRAME, 'intrinsics'],
  [BARREL, 'barrels'],
  [BATTERY, 'batteries'],
  [ORIGIN, 'origins'],
  [BLADE, 'blades'],
  [GUARD, 'guards'],
  [SHADER, 'test_unknown_category'],
  [ALDER, 'frames'],
  [BIRCH, 'frames'],
  [CEDAR, 'frames'],
  [DOGWOOD, 'frames'],
  [ELM, 'frames'],
];

let directory: string;
let manifest: ManifestDatabase;
let repository: WeaponSocketRepository;

function hash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error('Expected a valid hash.');
  return value;
}

// Only the Expo bridge is replaced. Every statement runs in real SQLite.
function connect(filename: string): SQLiteDatabase {
  const sqlite = new DatabaseSync(filename);
  const run = <Result>(action: () => Result) => Promise.resolve().then(action);
  const bridge = {
    execAsync: (sql: string) => run(() => sqlite.exec(sql)),
    getAllAsync: (sql: string, ...values: (string | number)[]) =>
      run(() => sqlite.prepare(sql).all(...values)),
    getFirstAsync: (sql: string) => run(() => sqlite.prepare(sql).get() ?? null),
    runAsync: (sql: string, ...values: (string | number)[]) =>
      run(() => sqlite.prepare(sql).run(...values)),
    closeAsync: () => run(() => sqlite.close()),
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The bridge implements only the Expo methods that ManifestDatabase uses.
  return bridge as unknown as SQLiteDatabase;
}

function writeManifest(path: string) {
  const sqlite = new DatabaseSync(path);
  for (const table of DEFINITION_TABLES) {
    sqlite.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, json BLOB)`);
  }
  const insert = (table: DefinitionTable, key: BungieHash, json: string) =>
    sqlite.prepare(`INSERT INTO ${table} VALUES (?, ?)`).run(toSqliteId(key), json);
  const insertWeapon = (key: BungieHash, socketEntries: unknown[]) =>
    insert(
      ITEMS,
      key,
      JSON.stringify({
        hash: key,
        displayProperties: { name: 'Test Shared Name' },
        sockets: { socketEntries },
      }),
    );
  const insertPlugSet = (key: BungieHash, plugs: [BungieHash, boolean?][]) =>
    insert(
      PLUG_SETS,
      key,
      JSON.stringify({
        hash: key,
        reusablePlugItems: plugs.map(([plugItemHash, currentlyCanRoll]) => ({
          plugItemHash,
          currentlyCanRoll,
        })),
      }),
    );

  for (const [key, plugCategoryIdentifier] of PLUG_CATEGORIES) {
    insert(ITEMS, key, JSON.stringify({ hash: key, plug: { plugCategoryIdentifier } }));
  }
  insert(ITEMS, TRUNCATED, `{"hash":${TRUNCATED},"plug":`);
  insertPlugSet(FIRST_TRAITS, [
    [ALDER, true],
    [BIRCH, false],
    [ALDER, false],
  ]);
  insertPlugSet(SECOND_TRAITS, [[CEDAR, true], [DOGWOOD]]);

  insertWeapon(RIFLE, [
    { singleInitialItemHash: FRAME },
    { singleInitialItemHash: BARREL, reusablePlugItems: [{ plugItemHash: BARREL }] },
    { singleInitialItemHash: BATTERY },
    { singleInitialItemHash: BIRCH, randomizedPlugSetHash: FIRST_TRAITS },
    { singleInitialItemHash: 0, randomizedPlugSetHash: SECOND_TRAITS },
    { singleInitialItemHash: ORIGIN },
    { singleInitialItemHash: SHADER },
  ]);
  // The same name with other perks: Elm belongs only to this version.
  insertWeapon(REISSUED_RIFLE, [
    { singleInitialItemHash: FRAME },
    { singleInitialItemHash: ELM },
    { reusablePlugSetHash: SECOND_TRAITS },
  ]);
  insertWeapon(SWORD, [
    { singleInitialItemHash: FRAME },
    { singleInitialItemHash: BLADE },
    { singleInitialItemHash: GUARD },
  ]);
  insertWeapon(DAMAGED, [
    { singleInitialItemHash: ALDER, randomizedPlugSetHash: ABSENT_SET },
    { reusablePlugItems: [{ plugItemHash: TRUNCATED }, { plugItemHash: CEDAR }] },
  ]);
  sqlite.close();
}

async function findSockets(weapon: BungieHash): Promise<readonly WeaponSocket[]> {
  const lookup = await repository.findWeaponSockets(weapon);
  if (lookup.status !== 'found') throw new Error(`The weapon is ${lookup.status}.`);
  return lookup.value;
}

async function supports(weapon: BungieHash, first: BungieHash, second: BungieHash) {
  return supportsRoll(
    await findSockets(weapon),
    new Map([
      [1, [first]],
      [2, [second]],
    ]),
  );
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'god-roll-sockets-'));
  const path = join(directory, 'manifest.content');
  writeManifest(path);
  jest.mocked(openDatabaseAsync).mockImplementation((name) => Promise.resolve(connect(name)));
  manifest = await ManifestDatabase.open(pathToFileURL(path).href);
  repository = new WeaponSocketRepository(new ManifestDefinitionRepository(manifest));
});

afterEach(async () => {
  await manifest.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('weapon sockets in a synthetic Manifest', () => {
  it('maps every socket of a weapon to its role, column and plugs', async () => {
    const sockets = await findSockets(RIFLE);
    expect(
      sockets.map(({ role, traitColumn, plugs }) => [
        role,
        traitColumn,
        plugs.map((plug) => [plug.hash, plug.source, plug.canCurrentlyRoll]),
      ]),
    ).toEqual([
      ['intrinsic', null, [[FRAME, 'initial', null]]],
      ['barrel', null, [[BARREL, 'reusable', null]]],
      ['magazine', null, [[BATTERY, 'initial', null]]],
      [
        'trait',
        1,
        [
          [ALDER, 'randomized', true],
          [BIRCH, 'randomized', false],
        ],
      ],
      [
        'trait',
        2,
        [
          [CEDAR, 'randomized', true],
          [DOGWOOD, 'randomized', null],
        ],
      ],
      ['origin', null, [[ORIGIN, 'initial', null]]],
      ['other', null, [[SHADER, 'initial', null]]],
    ]);
    expect(sockets.every(({ isComplete }) => isComplete)).toBe(true);
  });

  it('accepts only perks in their own column of the same weapon', async () => {
    expect(await supports(RIFLE, ALDER, DOGWOOD)).toBe(true);
    expect(await supports(RIFLE, DOGWOOD, ALDER)).toBe(false);
    expect(await supports(RIFLE, ALDER, BIRCH)).toBe(false);
    expect(await supports(RIFLE, ELM, CEDAR)).toBe(false);
    expect(await supports(REISSUED_RIFLE, ELM, CEDAR)).toBe(true);
    expect(await supports(REISSUED_RIFLE, ALDER, CEDAR)).toBe(false);
  });

  it('finds no trait columns on a weapon without them', async () => {
    const sockets = await findSockets(SWORD);
    expect(sockets.map(({ role }) => role)).toEqual(['intrinsic', 'barrel', 'magazine']);
    expect(await supports(SWORD, ALDER, CEDAR)).toBe(false);
  });

  it('keeps the usable plugs of a weapon with damaged references', async () => {
    expect(await findSockets(DAMAGED)).toMatchObject([
      { traitColumn: 1, isComplete: false, plugs: [{ hash: ALDER }] },
      {
        traitColumn: 2,
        isComplete: true,
        plugs: [{ hash: TRUNCATED, categoryIdentifier: null }, { hash: CEDAR }],
      },
    ]);
  });

  it('distinguishes an absent weapon from a damaged one', async () => {
    expect(await repository.findWeaponSockets(ABSENT_SET)).toEqual({ status: 'missing' });
    expect(await repository.findWeaponSockets(TRUNCATED)).toEqual({ status: 'malformed' });
  });

  it.each([
    { label: 'many sockets and plug sets', weapon: RIFLE, queries: 3 },
    // An empty batch is not sent to the database.
    { label: 'no plug sets', weapon: SWORD, queries: 2 },
  ])('uses $queries queries for a weapon with $label', async ({ weapon, queries }) => {
    const readAll = jest.spyOn(manifest, 'readAll');
    await findSockets(weapon);
    expect(readAll).toHaveBeenCalledTimes(queries);
  });
});
