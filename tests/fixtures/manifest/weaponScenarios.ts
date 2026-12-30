import {
  AMMO_TYPES,
  WEAPON_ELEMENTS,
  WEAPON_ITEM_TYPE,
  WEAPON_RARITIES,
  WEAPON_SLOTS,
  WEAPON_TYPES,
} from '../../../src/constants/manifestSchema';
import type {
  WeaponCatalyst,
  WeaponIdentity,
  WeaponPlug,
  WeaponSocket,
} from '../../../src/repositories/weaponModels';
import type { BungieHash } from '../../../src/utils/bungieHash';
import {
  definition,
  fixtureHash,
  weaponDefinition,
  type FixtureRow,
  type SocketOptions,
} from './definitionBuilders';
import {
  ABSENT_PLUG,
  HASHES,
  ITEMS,
  PLUGS,
  SHARED_ROWS,
  malformedRow,
  type PlugFacts,
} from './sharedDefinitions';

// Expected results are written by hand from the contracts in src/repositories/weaponModels.ts.
// Never generate or correct them with a mapper.

/** Which normal and enhanced plugs belong together in one trait socket. */
export interface ExpectedVariants {
  readonly socketIndex: number;
  readonly groups: readonly (readonly {
    readonly hash: BungieHash;
    readonly isEnhanced: boolean | null;
  }[])[];
}

/**
 * Whether one weapon version is known to hold the first perk in trait column 1 and the second in 2.
 * False when the columns are unknown.
 */
export interface ExpectedRoll {
  readonly first: BungieHash;
  readonly second: BungieHash;
  readonly isValid: boolean;
}

export interface WeaponScenario {
  /** The weapon's own definition. Everything after it is the expected result. */
  readonly row: FixtureRow;
  readonly identity: WeaponIdentity;
  /** Null when reading the sockets must report `malformed`. */
  readonly sockets: readonly WeaponSocket[] | null;
  /** One entry for each trait socket. */
  readonly variants: readonly ExpectedVariants[];
  readonly catalysts: readonly WeaponCatalyst[];
  readonly rolls: readonly ExpectedRoll[];
}

/** The weapon hash of each scenario. */
export const WEAPON_HASHES = {
  originalRelease: fixtureHash(1_001_001),
  reissue: fixtureHash(4_000_001_002),
  enhanced: fixtureHash(4_000_001_003),
  sameNamePerks: fixtureHash(1_001_004),
  exoticWithCatalyst: fixtureHash(4_000_001_005),
  exoticWithoutCatalyst: fixtureHash(1_001_006),
  exoticMissingCatalyst: fixtureHash(4_000_001_007),
  unusual: fixtureHash(1_001_008),
  missingData: fixtureHash(4_000_001_009),
  brokenReferences: fixtureHash(1_001_010),
  unusableEarlierSocket: fixtureHash(4_000_001_011),
  incompleteEarlierSocket: fixtureHash(1_001_012),
  mixedEarlierSocket: fixtureHash(4_000_001_013),
  unrecognizedIncompleteSocket: fixtureHash(1_001_014),
  unrecognizedUnusableSocket: fixtureHash(4_000_001_015),
  emptyCategorySocket: fixtureHash(1_001_016),
  damagedStats: fixtureHash(4_000_001_017),
  wrongTypes: fixtureHash(1_001_018),
  initialOutsidePool: fixtureHash(4_000_001_019),
  damagedSources: fixtureHash(1_001_020),
  combinedSources: fixtureHash(4_000_001_021),
} as const;

export type WeaponScenarioName = keyof typeof WEAPON_HASHES;

const RIFLE = { subType: WEAPON_TYPES.autoRifle, label: 'Test Auto Rifle' };
const SWORD = { subType: WEAPON_TYPES.sword, label: 'Test Sword' };
const LEGENDARY = { tierType: WEAPON_RARITIES.legendary, label: 'Test Legendary' };
const EXOTIC = { tierType: WEAPON_RARITIES.exotic, label: 'Test Exotic' };
const ARC = { value: WEAPON_ELEMENTS.arc, definition: HASHES.arc };
const VOID = { value: WEAPON_ELEMENTS.void, definition: HASHES.void };

function expectPlug(
  facts: PlugFacts,
  source: WeaponPlug['source'],
  canCurrentlyRoll: boolean | null = null,
): WeaponPlug {
  return { ...facts, source, canCurrentlyRoll };
}

/** A plug that is not linked to another variant. */
function single(hash: BungieHash, isEnhanced: boolean | null = false) {
  return [{ hash, isEnhanced }];
}

function expectSocket(
  index: number,
  role: WeaponSocket['role'],
  plugs: readonly WeaponPlug[],
  extra: Partial<Pick<WeaponSocket, 'traitColumn' | 'isComplete'>> = {},
): WeaponSocket {
  return { index, role, traitColumn: null, isComplete: true, plugs, ...extra };
}

const ARC_ELEMENT = { key: 'arc', label: 'Test Arc', source: 2 } as const;
const VOID_ELEMENT = { key: 'void', label: 'Test Void', source: 4 } as const;
const AUTO_RIFLE = { key: 'autoRifle', label: 'Test Auto Rifle', source: 6 } as const;
const LEGENDARY_RARITY = { key: 'legendary', label: 'Test Legendary', source: 5 } as const;
const EXOTIC_RARITY = { key: 'exotic', label: 'Test Exotic', source: 6 } as const;
const ENERGY_SLOT = {
  key: 'energy',
  label: 'Test Energy Slot',
  source: WEAPON_SLOTS.energy,
} as const;
// The Manifest is not assumed to supply text for ammo types.
const PRIMARY_AMMO = { key: 'primary', label: null, source: 1 } as const;
const SPECIAL_AMMO = { key: 'special', label: null, source: 2 } as const;
const HEAVY_AMMO = { key: 'heavy', label: null, source: 3 } as const;
const NOTHING = { key: 'unknown', label: null, source: null } as const;
const NO_VERSION = { watermarkPath: null, seasonHash: null };

function expectStats(bay: number | null, ash: number | null, cork: number | null) {
  return [
    { hash: HASHES.statBay, name: 'Test Stat Bay', value: bay, maximum: 100, isNumeric: false },
    { hash: HASHES.statAsh, name: 'Test Stat Ash', value: ash, maximum: 80, isNumeric: true },
    { hash: HASHES.statCork, name: 'Test Stat Cork', value: cork, maximum: null, isNumeric: null },
  ];
}

const NO_STAT_VALUES = expectStats(null, null, null);

/** The identity of a weapon that has only a hash and perhaps a name. */
function bareIdentity(hash: BungieHash, name: string | null): WeaponIdentity {
  return {
    hash,
    name,
    type: NOTHING,
    ammo: NOTHING,
    slot: NOTHING,
    element: NOTHING,
    rarity: NOTHING,
    version: NO_VERSION,
    thumbnailPath: null,
    stats: null,
  };
}

/**
 * A weapon whose first socket might be a trait socket, followed by Alder and Dogwood. The trait
 * sockets keep their role, but no column is claimed and no roll is confirmed.
 */
function doubtfulColumns(
  hash: BungieHash,
  firstSocket: SocketOptions,
  expectedSocket: WeaponSocket,
): WeaponScenario {
  return {
    row: weaponDefinition(hash, {
      name: 'Test Sextant',
      sockets: [firstSocket, { initial: PLUGS.alder.hash }, { initial: PLUGS.dogwood.hash }],
    }),
    identity: bareIdentity(hash, 'Test Sextant'),
    sockets: [
      expectedSocket,
      expectSocket(1, 'trait', [expectPlug(PLUGS.alder, 'initial')]),
      expectSocket(2, 'trait', [expectPlug(PLUGS.dogwood, 'initial')]),
    ],
    variants: [
      { socketIndex: 1, groups: [single(PLUGS.alder.hash)] },
      { socketIndex: 2, groups: [single(PLUGS.dogwood.hash)] },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: false }],
  };
}

/** Every weapon in the standard synthetic Manifest, with the result expected from the mappers. */
export const WEAPON_SCENARIOS: Readonly<Record<WeaponScenarioName, WeaponScenario>> = {
  originalRelease: {
    row: weaponDefinition(WEAPON_HASHES.originalRelease, {
      name: 'Test Lantern',
      icon: '/synthetic/lantern-original.png',
      type: RIFLE,
      ammoType: AMMO_TYPES.primary,
      slot: WEAPON_SLOTS.energy,
      element: ARC,
      rarity: LEGENDARY,
      statGroup: HASHES.statGroup,
      // Hidden is not in the stat group, so it does not apply. Cork applies but has no value.
      stats: [
        { stat: HASHES.statAsh, value: 35 },
        { stat: HASHES.statHidden, value: 5 },
        { stat: HASHES.statBay, value: 0 },
      ],
      sockets: [
        { initial: PLUGS.frame.hash },
        { initial: PLUGS.alder.hash },
        { initial: PLUGS.dogwood.hash },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.originalRelease,
      name: 'Test Lantern',
      type: AUTO_RIFLE,
      ammo: PRIMARY_AMMO,
      slot: ENERGY_SLOT,
      element: ARC_ELEMENT,
      rarity: LEGENDARY_RARITY,
      version: NO_VERSION,
      thumbnailPath: '/synthetic/lantern-original.png',
      stats: expectStats(0, 35, null),
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.frame, 'initial')]),
      expectSocket(1, 'trait', [expectPlug(PLUGS.alder, 'initial')], { traitColumn: 1 }),
      expectSocket(2, 'trait', [expectPlug(PLUGS.dogwood, 'initial')], { traitColumn: 2 }),
    ],
    variants: [
      { socketIndex: 1, groups: [single(PLUGS.alder.hash)] },
      { socketIndex: 2, groups: [single(PLUGS.dogwood.hash)] },
    ],
    catalysts: [],
    rolls: [
      { first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: true },
      // Valid only on the reissue.
      { first: PLUGS.birch.hash, second: PLUGS.cedar.hash, isValid: false },
    ],
  },
  reissue: {
    row: weaponDefinition(WEAPON_HASHES.reissue, {
      name: 'Test Lantern',
      icon: '/synthetic/lantern-reissue.png',
      type: RIFLE,
      ammoType: AMMO_TYPES.primary,
      slot: WEAPON_SLOTS.energy,
      element: ARC,
      rarity: LEGENDARY,
      watermark: '/synthetic/watermark.png',
      season: HASHES.season,
      statGroup: HASHES.statGroup,
      stats: [
        { stat: HASHES.statAsh, value: 40 },
        { stat: HASHES.statBay, value: 70 },
        { stat: HASHES.statCork, value: 12 },
      ],
      sockets: [
        { initial: PLUGS.frame.hash },
        { initial: PLUGS.barrel.hash, reusable: [PLUGS.otherBarrel.hash, PLUGS.barrel.hash] },
        { initial: 0, reusable: [PLUGS.magazine.hash] },
        { initial: PLUGS.birch.hash, randomizedSet: HASHES.firstTraits },
        { initial: PLUGS.cedar.hash, randomizedSet: HASHES.secondTraits },
        { initial: PLUGS.origin.hash },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.reissue,
      name: 'Test Lantern',
      type: AUTO_RIFLE,
      ammo: PRIMARY_AMMO,
      slot: ENERGY_SLOT,
      element: ARC_ELEMENT,
      rarity: LEGENDARY_RARITY,
      version: { watermarkPath: '/synthetic/watermark.png', seasonHash: HASHES.season },
      thumbnailPath: '/synthetic/lantern-reissue.png',
      stats: expectStats(70, 40, 12),
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.frame, 'initial')]),
      expectSocket(1, 'barrel', [
        expectPlug(PLUGS.otherBarrel, 'reusable'),
        expectPlug(PLUGS.barrel, 'reusable'),
      ]),
      expectSocket(2, 'magazine', [expectPlug(PLUGS.magazine, 'reusable')]),
      expectSocket(
        3,
        'trait',
        [
          expectPlug(PLUGS.alder, 'randomized', true),
          expectPlug(PLUGS.birch, 'randomized', null),
          expectPlug(PLUGS.elm, 'randomized', false),
        ],
        { traitColumn: 1 },
      ),
      expectSocket(
        4,
        'trait',
        [
          expectPlug(PLUGS.cedar, 'randomized', true),
          expectPlug(PLUGS.dogwood, 'randomized', true),
        ],
        { traitColumn: 2 },
      ),
      expectSocket(5, 'origin', [expectPlug(PLUGS.origin, 'initial')]),
    ],
    variants: [
      {
        socketIndex: 3,
        groups: [single(PLUGS.alder.hash), single(PLUGS.birch.hash), single(PLUGS.elm.hash)],
      },
      {
        socketIndex: 4,
        groups: [single(PLUGS.cedar.hash), single(PLUGS.dogwood.hash)],
      },
    ],
    catalysts: [],
    rolls: [
      { first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: true },
      { first: PLUGS.birch.hash, second: PLUGS.cedar.hash, isValid: true },
      // Both perks exist on the weapon, but they share a column.
      { first: PLUGS.alder.hash, second: PLUGS.birch.hash, isValid: false },
      // The right perks in the wrong columns.
      { first: PLUGS.cedar.hash, second: PLUGS.alder.hash, isValid: false },
      // Enhanced Alder is not offered by this weapon.
      { first: PLUGS.alderEnhanced.hash, second: PLUGS.cedar.hash, isValid: false },
    ],
  },
  enhanced: {
    row: weaponDefinition(WEAPON_HASHES.enhanced, {
      name: 'Test Compass',
      icon: '/synthetic/compass.png',
      type: { subType: WEAPON_TYPES.fusionRifle, label: 'Test Fusion Rifle' },
      ammoType: AMMO_TYPES.special,
      slot: WEAPON_SLOTS.energy,
      element: VOID,
      rarity: LEGENDARY,
      statGroup: HASHES.statGroup,
      stats: [],
      // Column 2 offers enhanced Cedar without a normal version.
      sockets: [
        { initial: PLUGS.frame.hash },
        { initial: PLUGS.battery.hash },
        { randomizedSet: HASHES.mixedTraits },
        { reusable: [PLUGS.cedarEnhanced.hash, PLUGS.dogwood.hash] },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.enhanced,
      name: 'Test Compass',
      type: { key: 'fusionRifle', label: 'Test Fusion Rifle', source: 11 },
      ammo: SPECIAL_AMMO,
      slot: ENERGY_SLOT,
      element: VOID_ELEMENT,
      rarity: LEGENDARY_RARITY,
      version: NO_VERSION,
      thumbnailPath: '/synthetic/compass.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.frame, 'initial')]),
      expectSocket(1, 'magazine', [expectPlug(PLUGS.battery, 'initial')]),
      expectSocket(
        2,
        'trait',
        [
          expectPlug(PLUGS.alder, 'randomized', true),
          expectPlug(PLUGS.birch, 'randomized', true),
          expectPlug(PLUGS.alderEnhanced, 'randomized', true),
        ],
        { traitColumn: 1 },
      ),
      expectSocket(
        3,
        'trait',
        [expectPlug(PLUGS.cedarEnhanced, 'reusable'), expectPlug(PLUGS.dogwood, 'reusable')],
        { traitColumn: 2 },
      ),
    ],
    variants: [
      {
        socketIndex: 2,
        groups: [
          [
            { hash: PLUGS.alder.hash, isEnhanced: false },
            { hash: PLUGS.alderEnhanced.hash, isEnhanced: true },
          ],
          single(PLUGS.birch.hash),
        ],
      },
      {
        socketIndex: 3,
        groups: [single(PLUGS.cedarEnhanced.hash, true), single(PLUGS.dogwood.hash)],
      },
    ],
    catalysts: [],
    rolls: [
      { first: PLUGS.alderEnhanced.hash, second: PLUGS.cedarEnhanced.hash, isValid: true },
      { first: PLUGS.alder.hash, second: PLUGS.cedar.hash, isValid: false },
    ],
  },
  sameNamePerks: {
    row: weaponDefinition(WEAPON_HASHES.sameNamePerks, {
      name: 'Test Beacon',
      icon: '/synthetic/beacon.png',
      type: RIFLE,
      ammoType: AMMO_TYPES.primary,
      slot: WEAPON_SLOTS.kinetic,
      element: { value: WEAPON_ELEMENTS.kinetic, definition: HASHES.arc },
      rarity: { tierType: WEAPON_RARITIES.rare, label: 'Test Rare' },
      statGroup: HASHES.statGroup,
      stats: [],
      // Normal Alder and enhanced Alder sit in different sockets, so they are not linked.
      sockets: [
        { initial: PLUGS.frame.hash },
        { randomizedSet: HASHES.ambiguousTraits },
        { reusable: [PLUGS.hollyEnhanced.hash, PLUGS.hollyUnclear.hash, PLUGS.alder.hash] },
        { reusable: [PLUGS.alderEnhanced.hash] },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.sameNamePerks,
      name: 'Test Beacon',
      type: AUTO_RIFLE,
      ammo: PRIMARY_AMMO,
      slot: { key: 'kinetic', label: 'Test Kinetic Slot', source: WEAPON_SLOTS.kinetic },
      // The key follows the enum value and the label follows the definition, even if they disagree.
      element: { key: 'kinetic', label: 'Test Arc', source: 1 },
      rarity: { key: 'rare', label: 'Test Rare', source: 4 },
      version: NO_VERSION,
      thumbnailPath: '/synthetic/beacon.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.frame, 'initial')]),
      expectSocket(
        1,
        'trait',
        [
          expectPlug(PLUGS.firOne, 'randomized', true),
          expectPlug(PLUGS.firTwo, 'randomized', true),
          expectPlug(PLUGS.gorseOne, 'randomized', true),
          expectPlug(PLUGS.gorseTwo, 'randomized', true),
          expectPlug(PLUGS.gorseEnhanced, 'randomized', true),
        ],
        { traitColumn: 1 },
      ),
      expectSocket(
        2,
        'trait',
        [
          expectPlug(PLUGS.hollyEnhanced, 'reusable'),
          expectPlug(PLUGS.hollyUnclear, 'reusable'),
          expectPlug(PLUGS.alder, 'reusable'),
        ],
        { traitColumn: 2 },
      ),
      expectSocket(3, 'trait', [expectPlug(PLUGS.alderEnhanced, 'reusable')], { traitColumn: 3 }),
    ],
    variants: [
      {
        socketIndex: 1,
        groups: [
          single(PLUGS.firOne.hash),
          single(PLUGS.firTwo.hash),
          // Enhanced Gorse could belong to either normal Gorse, so nothing is linked.
          single(PLUGS.gorseOne.hash),
          single(PLUGS.gorseTwo.hash),
          single(PLUGS.gorseEnhanced.hash, true),
        ],
      },
      {
        socketIndex: 2,
        groups: [
          single(PLUGS.hollyEnhanced.hash, true),
          single(PLUGS.hollyUnclear.hash, null),
          single(PLUGS.alder.hash),
        ],
      },
      { socketIndex: 3, groups: [single(PLUGS.alderEnhanced.hash, true)] },
    ],
    catalysts: [],
    rolls: [],
  },
  exoticWithCatalyst: {
    row: weaponDefinition(WEAPON_HASHES.exoticWithCatalyst, {
      name: 'Test Meridian',
      icon: '/synthetic/meridian.png',
      type: RIFLE,
      ammoType: AMMO_TYPES.primary,
      slot: WEAPON_SLOTS.energy,
      element: VOID,
      rarity: EXOTIC,
      statGroup: HASHES.statGroup,
      stats: [],
      sockets: [
        { initial: PLUGS.exoticFrame.hash },
        { initial: PLUGS.exoticTrait.hash },
        { initial: PLUGS.emptyCatalyst.hash, reusableSet: HASHES.catalysts },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.exoticWithCatalyst,
      name: 'Test Meridian',
      type: AUTO_RIFLE,
      ammo: PRIMARY_AMMO,
      slot: ENERGY_SLOT,
      element: VOID_ELEMENT,
      rarity: EXOTIC_RARITY,
      version: NO_VERSION,
      thumbnailPath: '/synthetic/meridian.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.exoticFrame, 'initial')]),
      expectSocket(1, 'trait', [expectPlug(PLUGS.exoticTrait, 'initial')], { traitColumn: 1 }),
      expectSocket(2, 'other', [
        expectPlug(PLUGS.emptyCatalyst, 'reusable', true),
        expectPlug(PLUGS.catalyst, 'reusable', true),
      ]),
    ],
    variants: [{ socketIndex: 1, groups: [single(PLUGS.exoticTrait.hash)] }],
    catalysts: [
      {
        socketIndex: 2,
        plug: expectPlug(PLUGS.catalyst, 'reusable', true),
        effects: [
          {
            hash: HASHES.catalystEffect,
            name: 'Test Effect Lichen',
            description: 'Invented effect text.',
            iconPath: '/synthetic/effect.png',
          },
          { hash: HASHES.absentEffect, name: null, description: null, iconPath: null },
        ],
      },
    ],
    rolls: [],
  },
  exoticWithoutCatalyst: {
    row: weaponDefinition(WEAPON_HASHES.exoticWithoutCatalyst, {
      name: 'Test Solstice',
      icon: '/synthetic/solstice.png',
      type: SWORD,
      ammoType: AMMO_TYPES.heavy,
      slot: WEAPON_SLOTS.energy,
      element: ARC,
      rarity: EXOTIC,
      statGroup: HASHES.statGroup,
      stats: [],
      // The second socket holds only the placeholder.
      sockets: [{ initial: PLUGS.exoticFrame.hash }, { initial: PLUGS.emptyCatalyst.hash }],
    }),
    identity: {
      hash: WEAPON_HASHES.exoticWithoutCatalyst,
      name: 'Test Solstice',
      type: { key: 'sword', label: 'Test Sword', source: 18 },
      ammo: HEAVY_AMMO,
      slot: ENERGY_SLOT,
      element: ARC_ELEMENT,
      rarity: EXOTIC_RARITY,
      version: NO_VERSION,
      thumbnailPath: '/synthetic/solstice.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'intrinsic', [expectPlug(PLUGS.exoticFrame, 'initial')]),
      expectSocket(1, 'other', [expectPlug(PLUGS.emptyCatalyst, 'initial')]),
    ],
    variants: [],
    catalysts: [],
    rolls: [],
  },
  exoticMissingCatalyst: {
    row: weaponDefinition(WEAPON_HASHES.exoticMissingCatalyst, {
      name: 'Test Equinox',
      icon: '/synthetic/equinox.png',
      type: RIFLE,
      ammoType: AMMO_TYPES.special,
      slot: WEAPON_SLOTS.energy,
      element: ARC,
      rarity: EXOTIC,
      statGroup: HASHES.statGroup,
      stats: [],
      sockets: [{ reusableSet: HASHES.absentCatalysts }],
    }),
    identity: {
      hash: WEAPON_HASHES.exoticMissingCatalyst,
      name: 'Test Equinox',
      type: AUTO_RIFLE,
      ammo: SPECIAL_AMMO,
      slot: ENERGY_SLOT,
      element: ARC_ELEMENT,
      rarity: EXOTIC_RARITY,
      version: NO_VERSION,
      thumbnailPath: '/synthetic/equinox.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'other', [
        expectPlug(PLUGS.emptyCatalyst, 'reusable'),
        expectPlug(ABSENT_PLUG, 'reusable'),
      ]),
    ],
    variants: [],
    // The weapon offers a catalyst, but nothing except its hash is known.
    catalysts: [{ socketIndex: 0, plug: expectPlug(ABSENT_PLUG, 'reusable'), effects: [] }],
    rolls: [],
  },
  unusual: {
    row: weaponDefinition(WEAPON_HASHES.unusual, {
      name: 'Test Pendulum',
      icon: '/synthetic/pendulum.png',
      type: { subType: 99, label: 'Test Future Weapon' },
      ammoType: 9,
      slot: 1_000_199,
      element: { value: 98, definition: HASHES.arc },
      rarity: { tierType: 97, label: 'Test Future Rarity' },
      statGroup: HASHES.statGroup,
      stats: [],
      // The fourth socket mixes two known roles. No earlier socket can be a trait socket, so the trait
      // columns stay numbered.
      sockets: [
        { initial: PLUGS.blade.hash },
        { initial: PLUGS.guard.hash },
        { initial: PLUGS.ornament.hash },
        { reusable: [PLUGS.barrel.hash, PLUGS.magazine.hash] },
        { initial: PLUGS.alder.hash },
        { initial: 0 },
        { initial: PLUGS.dogwood.hash },
        { initial: PLUGS.stock.hash },
        { initial: PLUGS.grip.hash },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.unusual,
      name: 'Test Pendulum',
      type: { key: 'unknown', label: 'Test Future Weapon', source: 99 },
      ammo: { key: 'unknown', label: null, source: 9 },
      slot: { key: 'unknown', label: null, source: 1_000_199 },
      element: { key: 'unknown', label: 'Test Arc', source: 98 },
      rarity: { key: 'unknown', label: 'Test Future Rarity', source: 97 },
      version: NO_VERSION,
      thumbnailPath: '/synthetic/pendulum.png',
      stats: NO_STAT_VALUES,
    },
    sockets: [
      expectSocket(0, 'barrel', [expectPlug(PLUGS.blade, 'initial')]),
      expectSocket(1, 'magazine', [expectPlug(PLUGS.guard, 'initial')]),
      expectSocket(2, 'other', [expectPlug(PLUGS.ornament, 'initial')]),
      expectSocket(3, 'other', [
        expectPlug(PLUGS.barrel, 'reusable'),
        expectPlug(PLUGS.magazine, 'reusable'),
      ]),
      expectSocket(4, 'trait', [expectPlug(PLUGS.alder, 'initial')], { traitColumn: 1 }),
      expectSocket(5, 'other', []),
      expectSocket(6, 'trait', [expectPlug(PLUGS.dogwood, 'initial')], { traitColumn: 2 }),
      expectSocket(7, 'stock', [expectPlug(PLUGS.stock, 'initial')]),
      expectSocket(8, 'grip', [expectPlug(PLUGS.grip, 'initial')]),
    ],
    variants: [
      { socketIndex: 4, groups: [single(PLUGS.alder.hash)] },
      { socketIndex: 6, groups: [single(PLUGS.dogwood.hash)] },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: true }],
  },
  missingData: {
    row: weaponDefinition(WEAPON_HASHES.missingData, {}),
    identity: {
      hash: WEAPON_HASHES.missingData,
      name: null,
      type: NOTHING,
      ammo: NOTHING,
      slot: NOTHING,
      element: NOTHING,
      rarity: NOTHING,
      version: NO_VERSION,
      thumbnailPath: null,
      stats: null,
    },
    sockets: null,
    variants: [],
    catalysts: [],
    rolls: [],
  },
  brokenReferences: {
    row: weaponDefinition(WEAPON_HASHES.brokenReferences, {
      name: '',
      type: RIFLE,
      ammoType: AMMO_TYPES.heavy,
      slot: WEAPON_SLOTS.power,
      element: { value: WEAPON_ELEMENTS.strand, definition: HASHES.absentPlug },
      rarity: LEGENDARY,
      statGroup: HASHES.malformedStatGroup,
      stats: [{ stat: HASHES.statAsh, value: 50 }],
      sockets: [
        { initial: PLUGS.alder.hash, randomizedSet: HASHES.absentSet },
        null,
        { initial: PLUGS.barrel.hash, reusableSet: HASHES.malformedSet },
        { initial: HASHES.absentPlug },
        { initial: 0 },
        { reusable: [HASHES.absentPlug, PLUGS.dogwood.hash] },
      ],
    }),
    identity: {
      hash: WEAPON_HASHES.brokenReferences,
      name: '',
      type: AUTO_RIFLE,
      ammo: HEAVY_AMMO,
      // The slot and element definitions are absent, so only their labels are lost.
      slot: { key: 'power', label: null, source: WEAPON_SLOTS.power },
      element: { key: 'strand', label: null, source: 7 },
      rarity: LEGENDARY_RARITY,
      version: NO_VERSION,
      thumbnailPath: null,
      // The weapon has a value for Ash, but its stat group is malformed.
      stats: null,
    },
    sockets: [
      expectSocket(0, 'trait', [expectPlug(PLUGS.alder, 'initial')], {
        traitColumn: 1,
        isComplete: false,
      }),
      expectSocket(1, 'other', [], { isComplete: false }),
      expectSocket(2, 'barrel', [expectPlug(PLUGS.barrel, 'initial')], { isComplete: false }),
      expectSocket(3, 'other', [expectPlug(ABSENT_PLUG, 'initial')]),
      expectSocket(4, 'other', []),
      // The unusable plug does not hide the role, but sockets 1 and 3 leave the column in doubt.
      expectSocket(5, 'trait', [
        expectPlug(ABSENT_PLUG, 'reusable'),
        expectPlug(PLUGS.dogwood, 'reusable'),
      ]),
    ],
    variants: [
      { socketIndex: 0, groups: [single(PLUGS.alder.hash)] },
      {
        socketIndex: 5,
        groups: [single(HASHES.absentPlug, null), single(PLUGS.dogwood.hash)],
      },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: false }],
  },
  damagedStats: {
    row: weaponDefinition(WEAPON_HASHES.damagedStats, {
      name: 'Test Astrolabe',
      statGroup: HASHES.damagedStatGroup,
      stats: [{ stat: HASHES.statAsh, value: 25 }],
      sockets: [],
    }),
    identity: {
      ...bareIdentity(WEAPON_HASHES.damagedStats, 'Test Astrolabe'),
      stats: [
        // The first of two entries wins.
        {
          hash: HASHES.statAsh,
          name: 'Test Stat Ash',
          value: 25,
          maximum: 60,
          isNumeric: false,
        },
        { hash: HASHES.statUndefined, name: null, value: null, maximum: 50, isNumeric: false },
      ],
    },
    // An empty list is known to be empty, unlike the absent one of missingData.
    sockets: [],
    variants: [],
    catalysts: [],
    rolls: [],
  },
  wrongTypes: {
    row: definition(ITEMS, WEAPON_HASHES.wrongTypes, {
      displayProperties: { name: 7, icon: false },
      itemType: WEAPON_ITEM_TYPE,
      itemSubType: String(WEAPON_TYPES.autoRifle),
      itemTypeDisplayName: 6,
      equippingBlock: [AMMO_TYPES.primary, WEAPON_SLOTS.energy],
      defaultDamageType: { value: WEAPON_ELEMENTS.arc },
      defaultDamageTypeHash: String(HASHES.arc),
      inventory: 'Invented text',
      iconWatermark: 1,
      seasonHash: -1,
      stats: [HASHES.statGroup],
      sockets: { socketEntries: { 0: { singleInitialItemHash: PLUGS.alder.hash } } },
    }),
    identity: bareIdentity(WEAPON_HASHES.wrongTypes, null),
    sockets: null,
    variants: [],
    catalysts: [],
    rolls: [],
  },
  initialOutsidePool: {
    row: weaponDefinition(WEAPON_HASHES.initialOutsidePool, {
      name: 'Test Gyroscope',
      sockets: [
        { initial: PLUGS.dogwood.hash, randomizedSet: HASHES.mixedTraits },
        { randomizedSet: HASHES.secondTraits },
      ],
    }),
    identity: bareIdentity(WEAPON_HASHES.initialOutsidePool, 'Test Gyroscope'),
    sockets: [
      expectSocket(
        0,
        'trait',
        [
          expectPlug(PLUGS.alder, 'randomized', true),
          expectPlug(PLUGS.birch, 'randomized', true),
          expectPlug(PLUGS.alderEnhanced, 'randomized', true),
          expectPlug(PLUGS.dogwood, 'initial'),
        ],
        { traitColumn: 1 },
      ),
      expectSocket(
        1,
        'trait',
        [
          expectPlug(PLUGS.cedar, 'randomized', true),
          expectPlug(PLUGS.dogwood, 'randomized', true),
        ],
        { traitColumn: 2 },
      ),
    ],
    variants: [
      {
        socketIndex: 0,
        groups: [
          [
            { hash: PLUGS.alder.hash, isEnhanced: false },
            { hash: PLUGS.alderEnhanced.hash, isEnhanced: true },
          ],
          single(PLUGS.birch.hash),
          single(PLUGS.dogwood.hash),
        ],
      },
      { socketIndex: 1, groups: [single(PLUGS.cedar.hash), single(PLUGS.dogwood.hash)] },
    ],
    catalysts: [],
    // Whether initial Dogwood combines with a randomized perk in column 2 is unproven, so no
    // result is expected for that roll. #54 decides what the finder does.
    rolls: [{ first: PLUGS.birch.hash, second: PLUGS.dogwood.hash, isValid: true }],
  },
  damagedSources: {
    row: weaponDefinition(WEAPON_HASHES.damagedSources, {
      name: 'Test Theodolite',
      sockets: [
        { initial: PLUGS.barrel.hash, randomizedSet: HASHES.damagedEntriesSet },
        { initial: PLUGS.barrel.hash, reusableSet: HASHES.setWithoutList },
        { initial: PLUGS.barrel.hash, damage: { randomizedPlugSetHash: 'Invented text' } },
        { initial: PLUGS.barrel.hash, damage: { reusablePlugItems: {} } },
        { reusable: [PLUGS.magazine.hash], damage: { singleInitialItemHash: -1 } },
        { initial: PLUGS.alder.hash },
      ],
    }),
    identity: bareIdentity(WEAPON_HASHES.damagedSources, 'Test Theodolite'),
    sockets: [
      expectSocket(
        0,
        'barrel',
        [expectPlug(PLUGS.otherBarrel, 'randomized', true), expectPlug(PLUGS.barrel, 'initial')],
        { isComplete: false },
      ),
      expectSocket(1, 'barrel', [expectPlug(PLUGS.barrel, 'initial')], { isComplete: false }),
      expectSocket(2, 'barrel', [expectPlug(PLUGS.barrel, 'initial')], { isComplete: false }),
      expectSocket(3, 'barrel', [expectPlug(PLUGS.barrel, 'initial')], { isComplete: false }),
      expectSocket(4, 'magazine', [expectPlug(PLUGS.magazine, 'reusable')], { isComplete: false }),
      // Incomplete sockets with a known role leave no doubt about the column.
      expectSocket(5, 'trait', [expectPlug(PLUGS.alder, 'initial')], { traitColumn: 1 }),
    ],
    variants: [{ socketIndex: 5, groups: [single(PLUGS.alder.hash)] }],
    catalysts: [],
    rolls: [],
  },
  combinedSources: {
    row: weaponDefinition(WEAPON_HASHES.combinedSources, {
      name: 'Test Planisphere',
      sockets: [
        {
          initial: PLUGS.elm.hash,
          reusable: [PLUGS.birch.hash, PLUGS.alder.hash],
          reusableSet: HASHES.combinedSet,
        },
      ],
    }),
    identity: bareIdentity(WEAPON_HASHES.combinedSources, 'Test Planisphere'),
    sockets: [
      expectSocket(
        0,
        'trait',
        [
          // The set says that Birch cannot roll, but the socket's own list does not say.
          expectPlug(PLUGS.birch, 'reusable', null),
          expectPlug(PLUGS.alder, 'reusable', true),
          expectPlug(PLUGS.elm, 'reusable', true),
        ],
        { traitColumn: 1 },
      ),
    ],
    variants: [
      {
        socketIndex: 0,
        groups: [single(PLUGS.birch.hash), single(PLUGS.alder.hash), single(PLUGS.elm.hash)],
      },
    ],
    catalysts: [],
    rolls: [],
  },
  unusableEarlierSocket: doubtfulColumns(
    WEAPON_HASHES.unusableEarlierSocket,
    { initial: HASHES.absentPlug },
    expectSocket(0, 'other', [expectPlug(ABSENT_PLUG, 'initial')]),
  ),
  incompleteEarlierSocket: doubtfulColumns(
    WEAPON_HASHES.incompleteEarlierSocket,
    { randomizedSet: HASHES.absentSet },
    expectSocket(0, 'other', [], { isComplete: false }),
  ),
  mixedEarlierSocket: doubtfulColumns(
    WEAPON_HASHES.mixedEarlierSocket,
    { reusable: [PLUGS.cedar.hash, PLUGS.barrel.hash] },
    expectSocket(0, 'other', [
      expectPlug(PLUGS.cedar, 'reusable'),
      expectPlug(PLUGS.barrel, 'reusable'),
    ]),
  ),
  unrecognizedIncompleteSocket: doubtfulColumns(
    WEAPON_HASHES.unrecognizedIncompleteSocket,
    { initial: PLUGS.ornament.hash, randomizedSet: HASHES.absentSet },
    expectSocket(0, 'other', [expectPlug(PLUGS.ornament, 'initial')], { isComplete: false }),
  ),
  unrecognizedUnusableSocket: doubtfulColumns(
    WEAPON_HASHES.unrecognizedUnusableSocket,
    { reusable: [PLUGS.ornament.hash, HASHES.absentPlug] },
    expectSocket(0, 'other', [
      expectPlug(PLUGS.ornament, 'reusable'),
      expectPlug(ABSENT_PLUG, 'reusable'),
    ]),
  ),
  emptyCategorySocket: doubtfulColumns(
    WEAPON_HASHES.emptyCategorySocket,
    { initial: PLUGS.emptyCategory.hash },
    expectSocket(0, 'other', [expectPlug(PLUGS.emptyCategory, 'initial')]),
  ),
};

const NON_WEAPON = fixtureHash(4_000_005_008);

const OTHER_ITEM_ROWS: readonly FixtureRow[] = [
  malformedRow(ITEMS, fixtureHash(1_005_001), null),
  malformedRow(ITEMS, fixtureHash(4_000_005_002), ''),
  malformedRow(ITEMS, fixtureHash(1_005_003), '{"hash":1005003'),
  malformedRow(ITEMS, fixtureHash(4_000_005_004), '[]'),
  malformedRow(ITEMS, fixtureHash(1_005_005), '{"hash":1005006}'),
  // The embedded hash is signed.
  malformedRow(ITEMS, fixtureHash(4_000_005_006), '{"hash":-294962290}'),
  malformedRow(ITEMS, fixtureHash(4_000_005_007), '{"hash":4000005007}'),
  definition(ITEMS, NON_WEAPON, {
    displayProperties: { name: 'Test Helmet' },
    itemType: WEAPON_ITEM_TYPE - 1,
    sockets: { socketEntries: [] },
  }),
];

/** Items that are not usable weapons: the definition lookup status, then the weapon status. */
export const OTHER_ITEMS: readonly {
  readonly hash: BungieHash;
  readonly definition: 'found' | 'missing' | 'malformed';
  readonly weapon: 'missing' | 'malformed';
}[] = [
  { hash: fixtureHash(1_005_001), definition: 'malformed', weapon: 'malformed' },
  { hash: fixtureHash(4_000_005_002), definition: 'malformed', weapon: 'malformed' },
  { hash: fixtureHash(1_005_003), definition: 'malformed', weapon: 'malformed' },
  { hash: fixtureHash(4_000_005_004), definition: 'malformed', weapon: 'malformed' },
  { hash: fixtureHash(1_005_005), definition: 'malformed', weapon: 'malformed' },
  { hash: fixtureHash(4_000_005_006), definition: 'malformed', weapon: 'malformed' },
  // A valid definition that does not say what the item is.
  { hash: fixtureHash(4_000_005_007), definition: 'found', weapon: 'malformed' },
  { hash: NON_WEAPON, definition: 'found', weapon: 'missing' },
  { hash: HASHES.absentPlug, definition: 'missing', weapon: 'missing' },
];

/** Every row of the standard synthetic Manifest. */
export const MANIFEST_ROWS: readonly FixtureRow[] = [
  ...SHARED_ROWS,
  ...Object.values(WEAPON_SCENARIOS).map(({ row }) => row),
  ...OTHER_ITEM_ROWS,
];
