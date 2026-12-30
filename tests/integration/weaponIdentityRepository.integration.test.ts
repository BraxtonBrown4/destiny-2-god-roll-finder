import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import {
  AMMO_TYPES,
  DEFINITION_TABLES,
  WEAPON_ELEMENTS,
  WEAPON_ITEM_TYPE,
  WEAPON_RARITIES,
  WEAPON_SLOTS,
  WEAPON_TYPES,
  type DefinitionTable,
} from '../../src/constants/manifestSchema';
import { ManifestDatabase } from '../../src/database/manifestDatabase';
import { ManifestDefinitionRepository } from '../../src/repositories/manifestDefinitionRepository';
import { WeaponIdentityRepository } from '../../src/repositories/weaponIdentityRepository';
import type { WeaponIdentity } from '../../src/repositories/weaponModels';
import { isBungieHash, toSqliteId, type BungieHash } from '../../src/utils/bungieHash';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const ITEMS = 'DestinyInventoryItemDefinition';
const STATS = 'DestinyStatDefinition';
const STAT_GROUPS = 'DestinyStatGroupDefinition';

// Every name, path and hash is invented, except the enum values and slot hashes from
// manifestSchema.ts. Hashes above 2,147,483,647 have negative row ids.
const ORIGINAL = hash(1_100_001);
const REISSUE = hash(4_100_001_002);
const EXOTIC = hash(4_100_001_003);
const DAMAGED = hash(1_100_004);
const SPARSE = hash(4_100_001_005);
const ARMOR = hash(1_100_006);
const TRUNCATED = hash(4_100_001_007);
const ABSENT = hash(4_100_001_008);

const SEASON = hash(4_100_002_001);
const ARC = hash(4_100_002_002);
const VOID = hash(1_200_003);
const GROUP = hash(4_100_002_004);
const TRUNCATED_GROUP = hash(1_200_005);
const ASH = hash(1_300_001);
const BAY = hash(4_100_003_002);
const CORK = hash(4_100_003_003);

let directory: string;
let manifest: ManifestDatabase;
let repository: WeaponIdentityRepository;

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

function weaponStats(statGroupHash: BungieHash, values: [BungieHash, number][]) {
  return {
    statGroupHash,
    stats: Object.fromEntries(values.map(([key, value]) => [key, { statHash: key, value }])),
  };
}

function writeManifest(path: string) {
  const sqlite = new DatabaseSync(path);
  for (const table of DEFINITION_TABLES) {
    sqlite.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, json BLOB)`);
  }
  const insertText = (table: DefinitionTable, key: BungieHash, json: string) =>
    sqlite.prepare(`INSERT INTO ${table} VALUES (?, ?)`).run(toSqliteId(key), json);
  const insert = (table: DefinitionTable, key: BungieHash, fields: object) =>
    insertText(table, key, JSON.stringify({ hash: key, ...fields }));
  const insertNamed = (table: DefinitionTable, key: BungieHash, name: string) =>
    insert(table, key, { displayProperties: { name } });

  insertNamed('DestinyEquipmentSlotDefinition', hash(WEAPON_SLOTS.energy), 'Test Energy Slot');
  insertNamed('DestinyEquipmentSlotDefinition', hash(WEAPON_SLOTS.power), 'Test Power Slot');
  insertNamed('DestinyDamageTypeDefinition', ARC, 'Test Arc');
  insertNamed('DestinyDamageTypeDefinition', VOID, 'Test Void');
  insertNamed(STATS, ASH, 'Test Ash');
  insertNamed(STATS, BAY, 'Test Bay');
  insertText(STATS, CORK, '{"hash":');
  insert(STAT_GROUPS, GROUP, {
    scaledStats: [
      { statHash: BAY, maximumValue: 100 },
      { statHash: ASH, maximumValue: 80 },
      { statHash: CORK, maximumValue: 60 },
    ],
  });
  insertText(STAT_GROUPS, TRUNCATED_GROUP, '{"scaledStats":[');

  const lantern = {
    itemType: WEAPON_ITEM_TYPE,
    itemSubType: WEAPON_TYPES.autoRifle,
    itemTypeDisplayName: 'Test Auto Rifle',
    equippingBlock: { ammoType: AMMO_TYPES.primary, equipmentSlotTypeHash: WEAPON_SLOTS.energy },
    defaultDamageType: WEAPON_ELEMENTS.arc,
    defaultDamageTypeHash: ARC,
    inventory: { tierType: WEAPON_RARITIES.legendary, tierTypeName: 'Test Legendary' },
  };
  insert(ITEMS, ORIGINAL, {
    ...lantern,
    displayProperties: { name: 'Test Lantern', icon: '/synthetic/original.png' },
    stats: weaponStats(GROUP, [
      [ASH, 35],
      [BAY, 0],
    ]),
  });
  insert(ITEMS, REISSUE, {
    ...lantern,
    displayProperties: { name: 'Test Lantern', icon: '/synthetic/reissue.png' },
    iconWatermark: '/synthetic/watermark.png',
    seasonHash: SEASON,
    stats: weaponStats(GROUP, [
      [ASH, 40],
      [BAY, 70],
      [CORK, 12],
    ]),
  });
  insert(ITEMS, EXOTIC, {
    itemType: WEAPON_ITEM_TYPE,
    itemSubType: WEAPON_TYPES.sword,
    itemTypeDisplayName: 'Test Sword',
    displayProperties: { name: 'Test Meridian', icon: '/synthetic/exotic.png' },
    equippingBlock: { ammoType: AMMO_TYPES.heavy, equipmentSlotTypeHash: WEAPON_SLOTS.power },
    defaultDamageType: WEAPON_ELEMENTS.void,
    defaultDamageTypeHash: VOID,
    inventory: { tierType: WEAPON_RARITIES.exotic, tierTypeName: 'Test Exotic' },
    stats: weaponStats(GROUP, []),
  });
  // Unrecognized values, absent slot and element definitions, and a truncated stat group.
  insert(ITEMS, DAMAGED, {
    itemType: WEAPON_ITEM_TYPE,
    itemSubType: 99,
    itemTypeDisplayName: 'Test Future Type',
    equippingBlock: { ammoType: 9, equipmentSlotTypeHash: ABSENT },
    defaultDamageType: 98,
    defaultDamageTypeHash: ABSENT,
    inventory: { tierType: 97 },
    stats: weaponStats(TRUNCATED_GROUP, [[ASH, 50]]),
  });
  insert(ITEMS, SPARSE, { itemType: WEAPON_ITEM_TYPE });
  insert(ITEMS, ARMOR, { ...lantern, itemType: 2 });
  insertText(ITEMS, TRUNCATED, `{"hash":${TRUNCATED},"itemType":`);
  sqlite.close();
}

async function findWeapon(key: BungieHash): Promise<WeaponIdentity> {
  const lookup = await repository.findWeaponIdentity(key);
  if (lookup.status !== 'found') throw new Error(`The weapon is ${lookup.status}.`);
  return lookup.value;
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'god-roll-identity-'));
  const path = join(directory, 'manifest.content');
  writeManifest(path);
  jest.mocked(openDatabaseAsync).mockImplementation((name) => Promise.resolve(connect(name)));
  manifest = await ManifestDatabase.open(pathToFileURL(path).href);
  repository = new WeaponIdentityRepository(new ManifestDefinitionRepository(manifest));
});

afterEach(async () => {
  await manifest.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('weapon identities in a synthetic Manifest', () => {
  it('keeps versions with the same name apart by hash', async () => {
    const shared = {
      name: 'Test Lantern',
      type: { key: 'autoRifle', label: 'Test Auto Rifle', source: WEAPON_TYPES.autoRifle },
      ammo: { key: 'primary', label: null, source: AMMO_TYPES.primary },
      slot: { key: 'energy', label: 'Test Energy Slot', source: WEAPON_SLOTS.energy },
      element: { key: 'arc', label: 'Test Arc', source: WEAPON_ELEMENTS.arc },
      rarity: { key: 'legendary', label: 'Test Legendary', source: WEAPON_RARITIES.legendary },
    };
    expect(await findWeapon(ORIGINAL)).toEqual({
      ...shared,
      hash: ORIGINAL,
      version: { watermarkPath: null, seasonHash: null },
      thumbnailPath: '/synthetic/original.png',
      stats: [
        { hash: BAY, name: 'Test Bay', value: 0, maximum: 100 },
        { hash: ASH, name: 'Test Ash', value: 35, maximum: 80 },
        { hash: CORK, name: null, value: null, maximum: 60 },
      ],
    });
    expect(await findWeapon(REISSUE)).toEqual({
      ...shared,
      hash: REISSUE,
      version: { watermarkPath: '/synthetic/watermark.png', seasonHash: SEASON },
      thumbnailPath: '/synthetic/reissue.png',
      stats: [
        { hash: BAY, name: 'Test Bay', value: 70, maximum: 100 },
        { hash: ASH, name: 'Test Ash', value: 40, maximum: 80 },
        { hash: CORK, name: null, value: 12, maximum: 60 },
      ],
    });
  });

  it('maps an exotic like any other weapon', async () => {
    expect(await findWeapon(EXOTIC)).toMatchObject({
      hash: EXOTIC,
      name: 'Test Meridian',
      type: { key: 'sword' },
      ammo: { key: 'heavy' },
      slot: { key: 'power', label: 'Test Power Slot' },
      element: { key: 'void', label: 'Test Void' },
      rarity: { key: 'exotic', label: 'Test Exotic' },
      stats: [{ value: null }, { value: null }, { value: null }],
    });
  });

  it('keeps the raw values of a weapon with unrecognized and damaged data', async () => {
    expect(await findWeapon(DAMAGED)).toEqual({
      hash: DAMAGED,
      name: null,
      type: { key: 'unknown', label: 'Test Future Type', source: 99 },
      ammo: { key: 'unknown', label: null, source: 9 },
      slot: { key: 'unknown', label: null, source: ABSENT },
      element: { key: 'unknown', label: null, source: 98 },
      rarity: { key: 'unknown', label: null, source: 97 },
      version: { watermarkPath: null, seasonHash: null },
      thumbnailPath: null,
      stats: null,
    });
  });

  it('distinguishes items that are absent or not weapons from damaged ones', async () => {
    expect(await repository.findWeaponIdentity(ABSENT)).toEqual({ status: 'missing' });
    expect(await repository.findWeaponIdentity(ARMOR)).toEqual({ status: 'missing' });
    expect(await repository.findWeaponIdentity(TRUNCATED)).toEqual({ status: 'malformed' });
  });

  it.each([
    { label: 'complete weapon', key: REISSUE, queries: 5 },
    { label: 'weapon without references', key: SPARSE, queries: 1 },
    { label: 'item that is not a weapon', key: ARMOR, queries: 1 },
  ])('reads a $label with $queries queries', async ({ key, queries }) => {
    const readAll = jest.spyOn(manifest, 'readAll');
    await repository.findWeaponIdentity(key);
    expect(readAll).toHaveBeenCalledTimes(queries);
  });
});
