import { describe, expect, it } from '@jest/globals';

import {
  fixtureHash,
  plugDefinition,
  plugSetDefinition,
  statGroupDefinition,
  weaponDefinition,
  type FixtureRow,
} from './definitionBuilders';

// The expected JSON is written out in full, so that a wrong field name or nesting shows up here
// instead of in a mapper test.
function parse({ content }: FixtureRow): unknown {
  return JSON.parse(content ?? 'null');
}

describe('definition builders', () => {
  it('writes a weapon', () => {
    const row = weaponDefinition(fixtureHash(4_000_000_001), {
      name: 'Test Weapon',
      description: 'Invented text.',
      icon: '/synthetic/weapon.png',
      type: { subType: 6, label: 'Test Type' },
      ammoType: 1,
      slot: 11,
      element: { value: 2, definition: fixtureHash(12) },
      rarity: { tierType: 5, label: 'Test Rarity' },
      watermark: '/synthetic/watermark.png',
      season: fixtureHash(13),
      statGroup: fixtureHash(14),
      stats: [{ stat: fixtureHash(15), value: 40 }, { stat: fixtureHash(16) }],
      sockets: [
        {
          initial: fixtureHash(17),
          reusable: [fixtureHash(18)],
          reusableSet: fixtureHash(19),
          randomizedSet: fixtureHash(20),
        },
        { initial: 0, damage: { reusablePlugItems: 'Invented text' } },
        null,
      ],
    });
    expect(row).toMatchObject({ table: 'DestinyInventoryItemDefinition', hash: 4_000_000_001 });
    expect(parse(row)).toStrictEqual({
      hash: 4_000_000_001,
      displayProperties: {
        name: 'Test Weapon',
        description: 'Invented text.',
        icon: '/synthetic/weapon.png',
        hasIcon: true,
      },
      itemType: 3,
      itemSubType: 6,
      itemTypeDisplayName: 'Test Type',
      equippingBlock: { ammoType: 1, equipmentSlotTypeHash: 11 },
      defaultDamageType: 2,
      defaultDamageTypeHash: 12,
      inventory: { tierType: 5, tierTypeName: 'Test Rarity' },
      iconWatermark: '/synthetic/watermark.png',
      seasonHash: 13,
      stats: {
        statGroupHash: 14,
        stats: { 15: { statHash: 15, value: 40 }, 16: { statHash: 16 } },
      },
      sockets: {
        socketEntries: [
          {
            singleInitialItemHash: 17,
            reusablePlugItems: [{ plugItemHash: 18 }],
            reusablePlugSetHash: 19,
            randomizedPlugSetHash: 20,
          },
          { singleInitialItemHash: 0, reusablePlugItems: 'Invented text' },
          null,
        ],
      },
    });
  });

  it('writes a plug', () => {
    const row = plugDefinition(fixtureHash(21), {
      name: 'Test Plug',
      description: '',
      icon: '/synthetic/plug.png',
      typeLabel: 'Test Label',
      tierType: 2,
      category: 'test_category',
      isDummy: false,
      perks: [fixtureHash(22)],
    });
    expect(row).toMatchObject({ table: 'DestinyInventoryItemDefinition', hash: 21 });
    expect(parse(row)).toStrictEqual({
      hash: 21,
      displayProperties: {
        name: 'Test Plug',
        description: '',
        icon: '/synthetic/plug.png',
        hasIcon: true,
      },
      itemTypeDisplayName: 'Test Label',
      inventory: { tierType: 2 },
      plug: { plugCategoryIdentifier: 'test_category', isDummyPlug: false },
      perks: [{ perkHash: 22 }],
    });
  });

  it('writes a plug set', () => {
    const row = plugSetDefinition(fixtureHash(31), [
      { plug: fixtureHash(32), canRoll: false },
      { plug: fixtureHash(33) },
      { canRoll: true },
    ]);
    expect(row).toMatchObject({ table: 'DestinyPlugSetDefinition', hash: 31 });
    expect(parse(row)).toStrictEqual({
      hash: 31,
      reusablePlugItems: [
        { plugItemHash: 32, currentlyCanRoll: false },
        { plugItemHash: 33 },
        { currentlyCanRoll: true },
      ],
    });
  });

  it('writes a stat group', () => {
    const row = statGroupDefinition(fixtureHash(41), [
      { stat: fixtureHash(42), maximum: 100, isNumeric: true },
      { maximum: 10 },
    ]);
    expect(row).toMatchObject({ table: 'DestinyStatGroupDefinition', hash: 41 });
    expect(parse(row)).toStrictEqual({
      hash: 41,
      scaledStats: [
        { statHash: 42, maximumValue: 100, displayAsNumeric: true },
        { maximumValue: 10 },
      ],
    });
  });

  it('leaves out every field that has no option', () => {
    expect(parse(weaponDefinition(fixtureHash(51), {}))).toStrictEqual({
      hash: 51,
      displayProperties: { hasIcon: false },
      itemType: 3,
      equippingBlock: {},
      inventory: {},
    });
  });
});
