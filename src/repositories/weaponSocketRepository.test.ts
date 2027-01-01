import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { WEAPON_ITEM_TYPE, type DefinitionTable } from '../constants/manifestSchema';
import { isBungieHash, type BungieHash } from '../utils/bungieHash';
import type { JsonObject } from '../utils/jsonFields';
import type { DefinitionRepository, Lookup, WeaponSocket } from './weaponModels';
import { WeaponSocketRepository } from './weaponSocketRepository';

const ITEMS = 'DestinyInventoryItemDefinition';
const PLUG_SETS = 'DestinyPlugSetDefinition';

// Invented hashes on both sides of the signed 32-bit limit.
const WEAPON = hash(4_000_001_001);
const ALDER = hash(1_002);
const BIRCH = hash(4_000_001_003);
const CEDAR = hash(1_004);
const DOGWOOD = hash(4_000_001_005);
const ABSENT = hash(4_000_001_006);
const RANDOMIZED = hash(4_000_002_001);
const REUSABLE = hash(2_002);
const DAMAGED = hash(4_000_002_003);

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
let repository: WeaponSocketRepository;

function setWeapon(...socketEntries: unknown[]) {
  definitions.set(ITEMS, WEAPON, { itemType: WEAPON_ITEM_TYPE, sockets: { socketEntries } });
}

/** Store a plug set from pairs of a plug hash and its `currentlyCanRoll`. */
function setPlugSet(key: BungieHash, ...plugs: [unknown, unknown?][]) {
  definitions.set(PLUG_SETS, key, {
    reusablePlugItems: plugs.map(([plugItemHash, currentlyCanRoll]) => ({
      plugItemHash,
      currentlyCanRoll,
    })),
  });
}

async function findSockets(): Promise<readonly WeaponSocket[]> {
  const lookup = await repository.findWeaponSockets(WEAPON);
  if (lookup.status !== 'found') throw new Error(`The weapon is ${lookup.status}.`);
  return lookup.value;
}

/** Read a weapon with one socket and reduce its plugs to the fields that the sources decide. */
async function findOnlySocket(entry: unknown) {
  setWeapon(entry);
  const [socket, ...others] = await findSockets();
  if (!socket || others.length > 0) throw new Error('Expected one socket.');
  return {
    isComplete: socket.isComplete,
    plugs: socket.plugs.map((plug) => [plug.hash, plug.source, plug.canCurrentlyRoll]),
  };
}

beforeEach(() => {
  definitions = new FakeDefinitions();
  repository = new WeaponSocketRepository(definitions);
  for (const plug of [ALDER, BIRCH, CEDAR, DOGWOOD]) {
    definitions.set(ITEMS, plug, { plug: { plugCategoryIdentifier: 'frames' } });
  }
  definitions.set(PLUG_SETS, DAMAGED, null);
});

describe('weapon lookup', () => {
  it('passes on a missing or malformed weapon', async () => {
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status: 'missing' });
    definitions.set(ITEMS, WEAPON, null);
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status: 'malformed' });
  });

  it('finds no sockets only when the list is present and empty', async () => {
    setWeapon();
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status: 'found', value: [] });
  });

  it.each([
    {},
    { sockets: null },
    { sockets: [] },
    { sockets: {} },
    { sockets: { socketEntries: null } },
    { sockets: { socketEntries: {} } },
  ])('reports a weapon with %j as malformed', async (fields) => {
    definitions.set(ITEMS, WEAPON, { itemType: WEAPON_ITEM_TYPE, ...fields });
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status: 'malformed' });
  });

  it.each([
    { itemType: undefined, status: 'malformed' },
    { itemType: null, status: 'malformed' },
    { itemType: String(WEAPON_ITEM_TYPE), status: 'malformed' },
    { itemType: 0, status: 'missing' },
    { itemType: WEAPON_ITEM_TYPE - 1, status: 'missing' },
  ])('reports an item of type $itemType as $status', async ({ itemType, status }) => {
    definitions.set(ITEMS, WEAPON, { itemType, sockets: { socketEntries: [] } });
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status });
  });

  it('reports an item of another type as missing even when it has no socket list', async () => {
    definitions.set(ITEMS, WEAPON, { itemType: WEAPON_ITEM_TYPE - 1 });
    expect(await repository.findWeaponSockets(WEAPON)).toEqual({ status: 'missing' });
  });

  it('passes database failures to the caller', async () => {
    jest.spyOn(definitions, 'findDefinitions').mockRejectedValue(new Error('Synthetic failure.'));
    await expect(repository.findWeaponSockets(WEAPON)).rejects.toThrow('Synthetic failure.');
  });
});

describe('plug details', () => {
  it('maps every field of a plug', async () => {
    definitions.set(ITEMS, BIRCH, {
      displayProperties: { name: 'Test Birch', description: '', icon: '/synthetic/birch.png' },
      itemTypeDisplayName: 'Test Trait',
      inventory: { tierType: 3 },
      plug: { plugCategoryIdentifier: 'frames', isDummyPlug: true },
    });
    setWeapon({ singleInitialItemHash: BIRCH });
    expect(await findSockets()).toEqual([
      {
        index: 0,
        role: 'trait',
        traitColumn: 1,
        isComplete: true,
        plugs: [
          {
            hash: BIRCH,
            name: 'Test Birch',
            description: '',
            iconPath: '/synthetic/birch.png',
            typeLabel: 'Test Trait',
            tierType: 3,
            categoryIdentifier: 'frames',
            source: 'initial',
            canCurrentlyRoll: null,
            isDummy: true,
          },
        ],
      },
    ]);
  });

  it.each([
    { label: 'missing', item: undefined },
    { label: 'malformed', item: null },
    { label: 'without usable fields', item: { displayProperties: [], inventory: 1, plug: 'x' } },
  ])('keeps a plug whose definition is $label', async ({ item }) => {
    if (item !== undefined) definitions.set(ITEMS, ABSENT, item);
    setWeapon({ reusablePlugItems: [{ plugItemHash: ABSENT }, { plugItemHash: ALDER }] });
    const [socket] = await findSockets();
    // The options are all known, so the socket is complete, and the usable plug decides its role.
    expect(socket).toMatchObject({ role: 'trait', traitColumn: 1, isComplete: true });
    expect(socket?.plugs).toHaveLength(2);
    expect(socket?.plugs[0]).toEqual({
      hash: ABSENT,
      name: null,
      description: null,
      iconPath: null,
      typeLabel: null,
      tierType: null,
      categoryIdentifier: null,
      source: 'reusable',
      canCurrentlyRoll: null,
      isDummy: null,
    });
  });
});

describe('plug sources', () => {
  it('orders plugs by source and keeps the strongest source of a repeated plug', async () => {
    setPlugSet(RANDOMIZED, [BIRCH, false], [ALDER, true]);
    setPlugSet(REUSABLE, [CEDAR, true], [BIRCH, true]);
    const socket = await findOnlySocket({
      singleInitialItemHash: ALDER,
      reusablePlugItems: [{ plugItemHash: DOGWOOD }, { plugItemHash: ALDER }],
      reusablePlugSetHash: REUSABLE,
      randomizedPlugSetHash: RANDOMIZED,
    });
    expect(socket).toEqual({
      isComplete: true,
      plugs: [
        // The reusable set says that Birch can roll, but the randomized set decides.
        [BIRCH, 'randomized', false],
        [ALDER, 'randomized', true],
        [DOGWOOD, 'reusable', null],
        [CEDAR, 'reusable', true],
      ],
    });
  });

  it('places the initial plug last when no other source lists it', async () => {
    setPlugSet(RANDOMIZED, [ALDER, true]);
    const entry = { singleInitialItemHash: CEDAR, randomizedPlugSetHash: RANDOMIZED };
    expect(await findOnlySocket(entry)).toEqual({
      isComplete: true,
      plugs: [
        [ALDER, 'randomized', true],
        [CEDAR, 'initial', null],
      ],
    });
  });

  it('combines the inline and shared reusable lists', async () => {
    setPlugSet(REUSABLE, [ALDER, true]);
    const entry = {
      reusablePlugItems: [{ plugItemHash: ALDER, currentlyCanRoll: false }],
      reusablePlugSetHash: REUSABLE,
    };
    expect((await findOnlySocket(entry)).plugs).toEqual([[ALDER, 'reusable', true]]);
  });

  it.each([
    { states: [true], expected: true },
    { states: [false], expected: false },
    { states: [undefined], expected: null },
    { states: ['true'], expected: null },
    { states: [false, true], expected: true },
    { states: [true, false], expected: true },
    { states: [undefined, true], expected: true },
    { states: [false, false], expected: false },
    { states: [false, undefined], expected: null },
    { states: [undefined, false], expected: null },
    { states: [false, undefined, true], expected: true },
    { states: [false, undefined, false], expected: null },
  ])('reads currentlyCanRoll of $states as $expected', async ({ states, expected }) => {
    setPlugSet(RANDOMIZED, ...states.map((state): [unknown, unknown] => [ALDER, state]));
    const { plugs } = await findOnlySocket({ randomizedPlugSetHash: RANDOMIZED });
    expect(plugs).toEqual([[ALDER, 'randomized', expected]]);
  });

  it.each([
    {},
    { singleInitialItemHash: 0, reusablePlugSetHash: 0, randomizedPlugSetHash: 0 },
    { singleInitialItemHash: null, reusablePlugItems: null, randomizedPlugSetHash: null },
    { reusablePlugItems: [] },
  ])('treats %j as a complete, empty socket', async (entry) => {
    expect(await findOnlySocket(entry)).toEqual({ isComplete: true, plugs: [] });
  });

  it.each([
    null,
    [],
    'text',
    { singleInitialItemHash: -1 },
    { singleInitialItemHash: String(ALDER) },
    { reusablePlugItems: {} },
    { reusablePlugItems: 0 },
    { reusablePlugSetHash: 'text' },
    { randomizedPlugSetHash: 1.5 },
    { reusablePlugSetHash: ABSENT },
    { randomizedPlugSetHash: ABSENT },
    { reusablePlugSetHash: DAMAGED },
    { randomizedPlugSetHash: DAMAGED },
  ])('marks a socket as incomplete when its entry is %j', async (entry) => {
    expect(await findOnlySocket(entry)).toEqual({ isComplete: false, plugs: [] });
  });

  it('keeps usable plugs beside unusable ones', async () => {
    definitions.set(PLUG_SETS, REUSABLE, {
      reusablePlugItems: [null, { plugItemHash: 0 }, {}, { plugItemHash: BIRCH }],
    });
    const entry = {
      singleInitialItemHash: ALDER,
      reusablePlugSetHash: REUSABLE,
      randomizedPlugSetHash: ABSENT,
    };
    expect(await findOnlySocket(entry)).toEqual({
      isComplete: false,
      plugs: [
        [BIRCH, 'reusable', null],
        [ALDER, 'initial', null],
      ],
    });
  });

  it('marks a plug set without a plug list as incomplete', async () => {
    definitions.set(PLUG_SETS, REUSABLE, {});
    expect(await findOnlySocket({ reusablePlugSetHash: REUSABLE })).toEqual({
      isComplete: false,
      plugs: [],
    });
  });

  it('keeps sockets separate and in the order of the weapon', async () => {
    setPlugSet(RANDOMIZED, [ALDER, true]);
    setWeapon({ randomizedPlugSetHash: RANDOMIZED }, null, { singleInitialItemHash: ALDER });
    // The damaged second socket could be a trait socket, so the third has no certain column.
    expect(await findSockets()).toMatchObject([
      { index: 0, traitColumn: 1, isComplete: true, plugs: [{ source: 'randomized' }] },
      { index: 1, traitColumn: null, isComplete: false, plugs: [] },
      {
        index: 2,
        role: 'trait',
        traitColumn: null,
        isComplete: true,
        plugs: [{ source: 'initial' }],
      },
    ]);
  });
});

it('looks up a weapon, its plug sets and its plugs once each', async () => {
  setPlugSet(RANDOMIZED, [ALDER], [BIRCH]);
  setPlugSet(REUSABLE, [CEDAR]);
  const findDefinitions = jest.spyOn(definitions, 'findDefinitions');
  setWeapon(
    ...Array.from({ length: 20 }, () => ({
      singleInitialItemHash: DOGWOOD,
      reusablePlugSetHash: REUSABLE,
      randomizedPlugSetHash: RANDOMIZED,
    })),
  );
  expect(await findSockets()).toHaveLength(20);
  expect(findDefinitions.mock.calls.map(([table]) => table)).toEqual([ITEMS, PLUG_SETS, ITEMS]);
});
