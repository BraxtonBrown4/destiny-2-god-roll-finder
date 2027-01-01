import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  AMMO_TYPES,
  WEAPON_ELEMENTS,
  WEAPON_ITEM_TYPE,
  WEAPON_RARITIES,
  WEAPON_SLOTS,
  WEAPON_TYPES,
  type DefinitionTable,
} from '../constants/manifestSchema';
import { isBungieHash, type BungieHash } from '../utils/bungieHash';
import type { JsonObject } from '../utils/jsonFields';
import { WeaponIdentityRepository } from './weaponIdentityRepository';
import type { DefinitionRepository, Lookup, WeaponIdentity } from './weaponModels';

const ITEMS = 'DestinyInventoryItemDefinition';
const SLOTS = 'DestinyEquipmentSlotDefinition';
const ELEMENTS = 'DestinyDamageTypeDefinition';
const STATS = 'DestinyStatDefinition';
const STAT_GROUPS = 'DestinyStatGroupDefinition';

// Invented hashes on both sides of the signed 32-bit limit.
const WEAPON = hash(4_000_001_001);
const SEASON = hash(4_000_001_002);
const SLOT = hash(1_003);
const ELEMENT = hash(4_000_001_004);
const GROUP = hash(4_000_001_005);
const ASH = hash(1_006);
const BAY = hash(4_000_001_007);
const CORK = hash(1_008);

const UNKNOWN = { key: 'unknown', label: null, source: null };

function hash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error('Expected a valid hash.');
  return value;
}

/** Holds definitions in memory. A null value is a malformed row. */
class FakeDefinitions implements DefinitionRepository {
  private readonly rows = new Map<string, JsonObject | null>();

  set(table: DefinitionTable, key: BungieHash, value: JsonObject | null) {
    this.rows.set(`${table}:${key}`, value);
  }

  findDefinitions(table: DefinitionTable, hashes: readonly BungieHash[]) {
    const lookups = hashes.map((key): [BungieHash, Lookup<JsonObject>] => {
      const value = this.rows.get(`${table}:${key}`);
      if (value === undefined) return [key, { status: 'missing' }];
      return [key, value ? { status: 'found', value } : { status: 'malformed' }];
    });
    return Promise.resolve(new Map(lookups));
  }
}

let definitions: FakeDefinitions;
let repository: WeaponIdentityRepository;

/** Store and read a weapon that has only the given fields. */
async function mapWeapon(fields: JsonObject): Promise<WeaponIdentity> {
  definitions.set(ITEMS, WEAPON, { itemType: WEAPON_ITEM_TYPE, ...fields });
  const lookup = await repository.findWeaponIdentity(WEAPON);
  if (lookup.status !== 'found') throw new Error(`The weapon is ${lookup.status}.`);
  return lookup.value;
}

function named(name: unknown): JsonObject {
  return { displayProperties: { name } };
}

/** Map a weapon whose stat group lists the given entries. */
async function mapStats(scaledStats: unknown, values?: unknown) {
  definitions.set(STAT_GROUPS, GROUP, { scaledStats });
  const { stats } = await mapWeapon({ stats: { statGroupHash: GROUP, stats: values } });
  return stats;
}

beforeEach(() => {
  definitions = new FakeDefinitions();
  repository = new WeaponIdentityRepository(definitions);
  definitions.set(STATS, ASH, named('Test Ash'));
  definitions.set(STATS, BAY, named('Test Bay'));
});

describe('weapon lookup', () => {
  it('passes on a missing or malformed item', async () => {
    expect(await repository.findWeaponIdentity(WEAPON)).toEqual({ status: 'missing' });
    definitions.set(ITEMS, WEAPON, null);
    expect(await repository.findWeaponIdentity(WEAPON)).toEqual({ status: 'malformed' });
  });

  it.each([
    { label: 'another item type', item: { itemType: 2 }, status: 'missing' },
    { label: 'item type zero', item: { itemType: 0 }, status: 'missing' },
    { label: 'no item type', item: {}, status: 'malformed' },
    { label: 'a text item type', item: { itemType: '3' }, status: 'malformed' },
  ])('reports an item with $label as $status without further lookups', async ({ item, status }) => {
    const findDefinitions = jest.spyOn(definitions, 'findDefinitions');
    definitions.set(ITEMS, WEAPON, { ...item, ...named('Test Item') });
    expect(await repository.findWeaponIdentity(WEAPON)).toEqual({ status });
    expect(findDefinitions).toHaveBeenCalledTimes(1);
  });

  it('passes a database failure from any lookup to the caller', async () => {
    const weapon = {
      equippingBlock: { equipmentSlotTypeHash: SLOT },
      defaultDamageTypeHash: ELEMENT,
      stats: { statGroupHash: GROUP },
    };
    definitions.set(STAT_GROUPS, GROUP, { scaledStats: [{ statHash: ASH }] });
    await mapWeapon(weapon);
    const find = definitions.findDefinitions.bind(definitions);
    const spy = jest.spyOn(definitions, 'findDefinitions');
    for (const failing of [ITEMS, SLOTS, ELEMENTS, STAT_GROUPS, STATS]) {
      spy.mockImplementation((table, hashes) =>
        table === failing ? Promise.reject(new Error(`Synthetic ${table}`)) : find(table, hashes),
      );
      await expect(mapWeapon(weapon)).rejects.toThrow(`Synthetic ${failing}`);
    }
  });
});

describe('weapon fields', () => {
  it('maps every field from its own source', async () => {
    definitions.set(SLOTS, hash(WEAPON_SLOTS.power), named('Test Slot'));
    definitions.set(ELEMENTS, ELEMENT, named('Test Element'));
    definitions.set(STAT_GROUPS, GROUP, {
      scaledStats: [{ statHash: BAY, maximumValue: 90, displayAsNumeric: true }],
    });
    expect(
      await mapWeapon({
        displayProperties: { name: 'Test Weapon', icon: '/synthetic/weapon.png' },
        itemSubType: WEAPON_TYPES.glaive,
        itemTypeDisplayName: 'Test Type',
        equippingBlock: {
          ammoType: AMMO_TYPES.special,
          equipmentSlotTypeHash: WEAPON_SLOTS.power,
        },
        defaultDamageType: WEAPON_ELEMENTS.stasis,
        defaultDamageTypeHash: ELEMENT,
        inventory: { tierType: WEAPON_RARITIES.exotic, tierTypeName: 'Test Rarity' },
        iconWatermark: '/synthetic/watermark.png',
        seasonHash: SEASON,
        stats: { statGroupHash: GROUP, stats: { [BAY]: { statHash: BAY, value: 45 } } },
      }),
    ).toEqual({
      hash: WEAPON,
      name: 'Test Weapon',
      type: { key: 'glaive', label: 'Test Type', source: WEAPON_TYPES.glaive },
      ammo: { key: 'special', label: null, source: AMMO_TYPES.special },
      slot: { key: 'power', label: 'Test Slot', source: WEAPON_SLOTS.power },
      element: { key: 'stasis', label: 'Test Element', source: WEAPON_ELEMENTS.stasis },
      rarity: { key: 'exotic', label: 'Test Rarity', source: WEAPON_RARITIES.exotic },
      version: { watermarkPath: '/synthetic/watermark.png', seasonHash: SEASON },
      thumbnailPath: '/synthetic/weapon.png',
      stats: [{ hash: BAY, name: 'Test Bay', value: 45, maximum: 90, isNumeric: true }],
    });
  });

  it.each([
    { label: 'absent', fields: {} },
    {
      label: 'of the wrong type',
      fields: {
        displayProperties: { name: 7, icon: false },
        itemSubType: '6',
        itemTypeDisplayName: null,
        equippingBlock: { ammoType: '1', equipmentSlotTypeHash: String(WEAPON_SLOTS.kinetic) },
        defaultDamageType: [2],
        defaultDamageTypeHash: String(ELEMENT),
        inventory: { tierType: true, tierTypeName: 5 },
        iconWatermark: {},
        seasonHash: -294_966_294,
        stats: { statGroupHash: String(GROUP) },
      },
    },
    {
      label: 'in blocks of the wrong type',
      fields: { displayProperties: 'Test', equippingBlock: [], inventory: 5, stats: 'Test' },
    },
  ])('marks fields that are $label as unavailable', async ({ fields }) => {
    definitions.set(ELEMENTS, ELEMENT, named('Test Element'));
    definitions.set(STAT_GROUPS, GROUP, { scaledStats: [] });
    expect(await mapWeapon(fields)).toEqual({
      hash: WEAPON,
      name: null,
      type: UNKNOWN,
      ammo: UNKNOWN,
      slot: UNKNOWN,
      element: UNKNOWN,
      rarity: UNKNOWN,
      version: { watermarkPath: null, seasonHash: null },
      thumbnailPath: null,
      stats: null,
    });
  });

  it('keeps empty text as written and treats a zero hash as no reference', async () => {
    const weapon = await mapWeapon({
      displayProperties: { name: '', icon: '' },
      itemTypeDisplayName: '',
      equippingBlock: { equipmentSlotTypeHash: 0 },
      iconWatermark: '',
      seasonHash: 0,
    });
    expect(weapon).toMatchObject({
      name: '',
      thumbnailPath: '',
      type: { key: 'unknown', label: '', source: null },
      slot: UNKNOWN,
      version: { watermarkPath: '', seasonHash: null },
    });
  });
});

describe('classification', () => {
  it.each(Object.entries(WEAPON_TYPES))('recognizes the type %s', async (key, itemSubType) => {
    expect((await mapWeapon({ itemSubType })).type).toEqual({
      key,
      label: null,
      source: itemSubType,
    });
  });

  it.each(Object.entries(AMMO_TYPES))('recognizes %s ammo', async (key, ammoType) => {
    const { ammo } = await mapWeapon({ equippingBlock: { ammoType } });
    expect(ammo).toEqual({ key, label: null, source: ammoType });
  });

  it.each(Object.entries(WEAPON_SLOTS))('recognizes the %s slot', async (key, slotHash) => {
    const { slot } = await mapWeapon({ equippingBlock: { equipmentSlotTypeHash: slotHash } });
    expect(slot).toEqual({ key, label: null, source: slotHash });
  });

  it.each(Object.entries(WEAPON_ELEMENTS))(
    'recognizes the element %s',
    async (key, defaultDamageType) => {
      expect((await mapWeapon({ defaultDamageType })).element).toEqual({
        key,
        label: null,
        source: defaultDamageType,
      });
    },
  );

  it.each(Object.entries(WEAPON_RARITIES))('recognizes the rarity %s', async (key, tierType) => {
    const { rarity } = await mapWeapon({ inventory: { tierType } });
    expect(rarity).toEqual({ key, label: null, source: tierType });
  });

  it('keeps the raw value and the label of anything unrecognized', async () => {
    definitions.set(SLOTS, SLOT, named('Test Future Slot'));
    definitions.set(ELEMENTS, ELEMENT, named('Test Future Element'));
    const weapon = await mapWeapon({
      itemSubType: 0,
      itemTypeDisplayName: 'Test Future Type',
      equippingBlock: { ammoType: 9, equipmentSlotTypeHash: SLOT },
      defaultDamageType: 5,
      defaultDamageTypeHash: ELEMENT,
      inventory: { tierType: -1, tierTypeName: 'Test Future Rarity' },
    });
    expect(weapon).toMatchObject({
      type: { key: 'unknown', label: 'Test Future Type', source: 0 },
      ammo: { key: 'unknown', label: null, source: 9 },
      slot: { key: 'unknown', label: 'Test Future Slot', source: SLOT },
      element: { key: 'unknown', label: 'Test Future Element', source: 5 },
      rarity: { key: 'unknown', label: 'Test Future Rarity', source: -1 },
    });
  });

  it.each([null, {}, named(5)])('loses only the labels when %j defines them', async (row) => {
    definitions.set(SLOTS, hash(WEAPON_SLOTS.energy), row);
    definitions.set(ELEMENTS, ELEMENT, row);
    const weapon = await mapWeapon({
      equippingBlock: { equipmentSlotTypeHash: WEAPON_SLOTS.energy },
      defaultDamageType: WEAPON_ELEMENTS.void,
      defaultDamageTypeHash: ELEMENT,
    });
    expect(weapon.slot).toEqual({ key: 'energy', label: null, source: WEAPON_SLOTS.energy });
    expect(weapon.element).toEqual({ key: 'void', label: null, source: WEAPON_ELEMENTS.void });
  });
});

describe('stats', () => {
  it('lists the stats of the group in its order, and no others', async () => {
    const stats = await mapStats(
      [
        { statHash: BAY, maximumValue: 100, displayAsNumeric: false },
        { statHash: ASH, maximumValue: 80, displayAsNumeric: true },
      ],
      {
        [ASH]: { statHash: ASH, value: 35 },
        [CORK]: { statHash: CORK, value: 5 },
        [BAY]: { statHash: BAY, value: 0 },
      },
    );
    expect(stats).toEqual([
      { hash: BAY, name: 'Test Bay', value: 0, maximum: 100, isNumeric: false },
      { hash: ASH, name: 'Test Ash', value: 35, maximum: 80, isNumeric: true },
    ]);
  });

  it.each([
    { label: 'no stats at all', values: undefined },
    { label: 'no entry for the stat', values: {} },
    { label: 'an entry of the wrong type', values: { [ASH]: 35 } },
    { label: 'no value', values: { [ASH]: { statHash: ASH } } },
    { label: 'a text value', values: { [ASH]: { statHash: ASH, value: '35' } } },
    { label: 'the value of another stat', values: { [ASH]: { statHash: BAY, value: 35 } } },
  ])('keeps an applicable stat without a value when there is $label', async ({ values }) => {
    expect(await mapStats([{ statHash: ASH, maximumValue: 80 }], values)).toEqual([
      { hash: ASH, name: 'Test Ash', value: null, maximum: 80, isNumeric: null },
    ]);
  });

  it('keeps a stat whose definition or group fields are unusable', async () => {
    definitions.set(STATS, BAY, null);
    const stats = await mapStats(
      [{ statHash: CORK }, { statHash: BAY, maximumValue: '100', displayAsNumeric: 1 }],
      {
        [CORK]: { statHash: CORK, value: 12 },
      },
    );
    expect(stats).toEqual([
      { hash: CORK, name: null, value: 12, maximum: null, isNumeric: null },
      { hash: BAY, name: null, value: null, maximum: null, isNumeric: null },
    ]);
  });

  it('skips group entries that do not identify a stat', async () => {
    const stats = await mapStats([
      null,
      5,
      {},
      { statHash: 0 },
      { statHash: '1006' },
      { statHash: ASH },
    ]);
    expect(stats).toEqual([
      { hash: ASH, name: 'Test Ash', value: null, maximum: null, isNumeric: null },
    ]);
  });

  it('lists a repeated stat once, in its first position and with its first entry', async () => {
    const stats = await mapStats([
      { statHash: ASH },
      { statHash: BAY, maximumValue: 100, displayAsNumeric: true },
      { statHash: ASH, maximumValue: 80, displayAsNumeric: true },
    ]);
    expect(stats).toEqual([
      { hash: ASH, name: 'Test Ash', value: null, maximum: null, isNumeric: null },
      { hash: BAY, name: 'Test Bay', value: null, maximum: 100, isNumeric: true },
    ]);
  });

  it('distinguishes a group without stats from an unavailable group', async () => {
    expect(await mapStats([])).toEqual([]);
    expect(await mapStats(undefined)).toBeNull();
    expect(await mapStats({ [ASH]: { statHash: ASH } })).toBeNull();

    // The weapon's own values do not show which stats apply.
    const fields = {
      stats: { statGroupHash: GROUP, stats: { [ASH]: { statHash: ASH, value: 35 } } },
    };
    definitions.set(STAT_GROUPS, GROUP, null);
    expect((await mapWeapon(fields)).stats).toBeNull();
    const absentGroup = { stats: { ...fields.stats, statGroupHash: CORK } };
    expect((await mapWeapon(absentGroup)).stats).toBeNull();
  });
});
