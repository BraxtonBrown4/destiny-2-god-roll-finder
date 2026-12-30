import {
  AMMO_TYPES,
  EMPTY_CATALYST_CATEGORY,
  SOCKET_ROLE_CATEGORIES,
  TRAIT_VARIANTS,
  WEAPON_ELEMENTS,
  WEAPON_RARITIES,
  WEAPON_SLOTS,
  WEAPON_TYPES,
  type DefinitionTable,
} from '../../../src/constants/manifestSchema';
import type {
  Lookup,
  WeaponCatalyst,
  WeaponIdentity,
  WeaponPlug,
  WeaponSocket,
} from '../../../src/repositories/weaponModels';
import type { BungieHash } from '../../../src/utils/bungieHash';
import {
  displayDefinition,
  fixtureHash,
  plugDefinition,
  plugSetDefinition,
  statGroupDefinition,
  weaponDefinition,
  type FixtureRow,
  type SocketOptions,
} from './definitionBuilders';

// Every name, path and hash is invented, except the enum values, category strings and slot hashes
// that come from src/constants/manifestSchema.ts. Expected results are written by hand from the
// contracts in src/repositories/weaponModels.ts. Never generate or correct them with a mapper.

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
  readonly identity: WeaponIdentity;
  readonly sockets: readonly WeaponSocket[];
  /** One entry for each trait socket. */
  readonly variants: readonly ExpectedVariants[];
  readonly catalysts: readonly WeaponCatalyst[];
  readonly rolls: readonly ExpectedRoll[];
}

type PlugFacts = Omit<WeaponPlug, 'source' | 'canCurrentlyRoll'>;

const ITEMS = 'DestinyInventoryItemDefinition';

// Hashes above 2,147,483,647 have negative row ids.
const HASHES = {
  statAsh: fixtureHash(1_000_101),
  statBay: fixtureHash(4_000_000_102),
  statCork: fixtureHash(1_000_103),
  statHidden: fixtureHash(1_000_104),
  statUndefined: fixtureHash(4_000_000_105),
  statGroup: fixtureHash(4_000_000_111),
  malformedStatGroup: fixtureHash(1_000_112),
  arc: fixtureHash(4_000_000_121),
  void: fixtureHash(1_000_122),
  season: fixtureHash(4_000_000_131),
  catalystEffect: fixtureHash(4_000_000_141),
  absentEffect: fixtureHash(1_000_142),
  firstTraits: fixtureHash(4_000_000_201),
  secondTraits: fixtureHash(1_000_202),
  mixedTraits: fixtureHash(4_000_000_203),
  ambiguousTraits: fixtureHash(1_000_204),
  catalysts: fixtureHash(4_000_000_205),
  absentCatalysts: fixtureHash(1_000_206),
  malformedSet: fixtureHash(4_000_000_207),
  absentSet: fixtureHash(1_000_208),
  absentPlug: fixtureHash(4_000_000_209),
} as const;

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
} as const;

export type WeaponScenarioName = keyof typeof WEAPON_HASHES;

function plugFacts(
  hash: number,
  name: string,
  typeLabel: string,
  tierType: number,
  categoryIdentifier: string,
): PlugFacts {
  return {
    hash: fixtureHash(hash),
    name,
    // The hash keeps descriptions and icons of plugs with the same name distinguishable.
    description: `Invented description ${hash}.`,
    iconPath: `/synthetic/plug-${hash}.png`,
    typeLabel,
    tierType,
    categoryIdentifier,
    isDummy: false,
  };
}

function trait(hash: number, name: string, variant: keyof typeof TRAIT_VARIANTS = 'normal') {
  const { typeLabel, tierType } = TRAIT_VARIANTS[variant];
  return plugFacts(hash, name, typeLabel, tierType, SOCKET_ROLE_CATEGORIES.trait[0]);
}

function part(hash: number, name: string, categoryIdentifier: string) {
  return plugFacts(hash, name, 'Test Part', 2, categoryIdentifier);
}

const PLUGS = {
  frame: part(1_002_001, 'Test Frame Amber', 'intrinsics'),
  exoticFrame: part(4_000_002_002, 'Test Frame Beryl', 'intrinsics'),
  barrel: part(1_002_003, 'Test Barrel Cobalt', 'barrels'),
  otherBarrel: part(4_000_002_004, 'Test Barrel Dune', 'barrels'),
  magazine: part(1_002_005, 'Test Magazine Ember', 'magazines'),
  battery: part(4_000_002_006, 'Test Battery Flint', 'batteries'),
  blade: part(1_002_007, 'Test Blade Garnet', 'blades'),
  guard: part(4_000_002_008, 'Test Guard Hazel', 'guards'),
  origin: part(1_002_009, 'Test Origin Indigo', 'origins'),
  ornament: part(4_000_002_010, 'Test Ornament Jade', 'test_unrecognized_category'),
  alder: trait(1_003_001, 'Test Perk Alder'),
  alderEnhanced: trait(4_000_003_002, 'Test Perk Alder', 'enhanced'),
  birch: trait(4_000_003_003, 'Test Perk Birch'),
  cedar: trait(1_003_004, 'Test Perk Cedar'),
  cedarEnhanced: trait(4_000_003_005, 'Test Perk Cedar', 'enhanced'),
  dogwood: trait(4_000_003_006, 'Test Perk Dogwood'),
  elm: trait(1_003_007, 'Test Perk Elm'),
  firOne: trait(1_003_008, 'Test Perk Fir'),
  firTwo: trait(4_000_003_009, 'Test Perk Fir'),
  gorseOne: trait(1_003_010, 'Test Perk Gorse'),
  gorseTwo: trait(4_000_003_011, 'Test Perk Gorse'),
  gorseEnhanced: trait(4_000_003_012, 'Test Perk Gorse', 'enhanced'),
  hollyEnhanced: trait(1_003_013, 'Test Perk Holly', 'enhanced'),
  // The label says normal and the tier says enhanced, so the variant is unclear.
  hollyUnclear: { ...trait(4_000_003_014, 'Test Perk Holly'), tierType: 3 },
  exoticTrait: trait(1_003_015, 'Test Perk Ivy'),
  emptyCatalyst: {
    ...part(1_004_001, 'Test Empty Catalyst Socket', EMPTY_CATALYST_CATEGORY),
    isDummy: true,
  },
  catalyst: part(4_000_004_002, 'Test Catalyst Kelp', 'test_catalyst_category'),
} satisfies Record<string, PlugFacts>;

function plugRow(facts: PlugFacts, perks?: readonly BungieHash[]): FixtureRow {
  return plugDefinition(facts.hash, {
    name: facts.name ?? undefined,
    description: facts.description ?? undefined,
    icon: facts.iconPath ?? undefined,
    typeLabel: facts.typeLabel ?? undefined,
    tierType: facts.tierType ?? undefined,
    category: facts.categoryIdentifier ?? undefined,
    isDummy: facts.isDummy ?? undefined,
    perks,
  });
}

function malformed(table: DefinitionTable, hash: BungieHash, content: string | null): FixtureRow {
  return { table, hash, content };
}

const RIFLE = { subType: WEAPON_TYPES.autoRifle, label: 'Test Auto Rifle' };
const SWORD = { subType: WEAPON_TYPES.sword, label: 'Test Sword' };
const LEGENDARY = { tierType: WEAPON_RARITIES.legendary, label: 'Test Legendary' };
const EXOTIC = { tierType: WEAPON_RARITIES.exotic, label: 'Test Exotic' };
const ARC = { value: WEAPON_ELEMENTS.arc, definition: HASHES.arc };
const VOID = { value: WEAPON_ELEMENTS.void, definition: HASHES.void };

const SHARED_ROWS: readonly FixtureRow[] = [
  displayDefinition('DestinyStatDefinition', HASHES.statAsh, { name: 'Test Stat Ash' }),
  displayDefinition('DestinyStatDefinition', HASHES.statBay, { name: 'Test Stat Bay' }),
  displayDefinition('DestinyStatDefinition', HASHES.statCork, { name: 'Test Stat Cork' }),
  displayDefinition('DestinyStatDefinition', HASHES.statHidden, { name: 'Test Stat Hidden' }),
  statGroupDefinition(HASHES.statGroup, [
    { stat: HASHES.statBay, maximum: 100 },
    { stat: HASHES.statAsh, maximum: 80 },
    { stat: HASHES.statCork },
  ]),
  malformed('DestinyStatGroupDefinition', HASHES.malformedStatGroup, '{"scaledStats":['),
  displayDefinition('DestinyDamageTypeDefinition', HASHES.arc, { name: 'Test Arc' }),
  displayDefinition('DestinyDamageTypeDefinition', HASHES.void, { name: 'Test Void' }),
  displayDefinition('DestinyEquipmentSlotDefinition', fixtureHash(WEAPON_SLOTS.kinetic), {
    name: 'Test Kinetic Slot',
  }),
  displayDefinition('DestinyEquipmentSlotDefinition', fixtureHash(WEAPON_SLOTS.energy), {
    name: 'Test Energy Slot',
  }),
  displayDefinition('DestinySandboxPerkDefinition', HASHES.catalystEffect, {
    name: 'Test Effect Lichen',
    description: 'Invented effect text.',
    icon: '/synthetic/effect.png',
  }),
  ...Object.values(PLUGS)
    .filter((facts) => facts !== PLUGS.catalyst)
    .map((facts) => plugRow(facts)),
  plugRow(PLUGS.catalyst, [HASHES.catalystEffect, HASHES.absentEffect]),
  // Alder is listed twice and can still roll. Elm can no longer roll. Birch does not say.
  plugSetDefinition(HASHES.firstTraits, [
    { plug: PLUGS.alder.hash, canRoll: false },
    { plug: PLUGS.birch.hash },
    { plug: PLUGS.alder.hash, canRoll: true },
    { plug: PLUGS.elm.hash, canRoll: false },
  ]),
  plugSetDefinition(HASHES.secondTraits, [
    { plug: PLUGS.cedar.hash, canRoll: true },
    { plug: PLUGS.dogwood.hash, canRoll: true },
  ]),
  plugSetDefinition(HASHES.mixedTraits, [
    { plug: PLUGS.alder.hash, canRoll: true },
    { plug: PLUGS.birch.hash, canRoll: true },
    { plug: PLUGS.alderEnhanced.hash, canRoll: true },
  ]),
  plugSetDefinition(HASHES.ambiguousTraits, [
    { plug: PLUGS.firOne.hash, canRoll: true },
    { plug: PLUGS.firTwo.hash, canRoll: true },
    { plug: PLUGS.gorseOne.hash, canRoll: true },
    { plug: PLUGS.gorseTwo.hash, canRoll: true },
    { plug: PLUGS.gorseEnhanced.hash, canRoll: true },
  ]),
  plugSetDefinition(HASHES.catalysts, [
    { plug: PLUGS.emptyCatalyst.hash, canRoll: true },
    { plug: PLUGS.catalyst.hash, canRoll: true },
  ]),
  plugSetDefinition(HASHES.absentCatalysts, [
    { plug: PLUGS.emptyCatalyst.hash },
    { plug: HASHES.absentPlug },
  ]),
  malformed('DestinyPlugSetDefinition', HASHES.malformedSet, '[]'),
];

/** A weapon whose first socket is in doubt, followed by one Alder and one Dogwood trait socket. */
function doubtfulColumnsRow(hash: BungieHash, firstSocket: SocketOptions) {
  return weaponDefinition(hash, {
    name: 'Test Sextant',
    sockets: [firstSocket, { initial: PLUGS.alder.hash }, { initial: PLUGS.dogwood.hash }],
  });
}

const WEAPON_ROWS: readonly FixtureRow[] = [
  doubtfulColumnsRow(WEAPON_HASHES.unusableEarlierSocket, { initial: HASHES.absentPlug }),
  doubtfulColumnsRow(WEAPON_HASHES.incompleteEarlierSocket, { randomizedSet: HASHES.absentSet }),
  doubtfulColumnsRow(WEAPON_HASHES.mixedEarlierSocket, {
    reusable: [PLUGS.cedar.hash, PLUGS.barrel.hash],
  }),
  weaponDefinition(WEAPON_HASHES.originalRelease, {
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
  weaponDefinition(WEAPON_HASHES.reissue, {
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
  weaponDefinition(WEAPON_HASHES.enhanced, {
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
  weaponDefinition(WEAPON_HASHES.sameNamePerks, {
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
  weaponDefinition(WEAPON_HASHES.exoticWithCatalyst, {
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
  weaponDefinition(WEAPON_HASHES.exoticWithoutCatalyst, {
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
  weaponDefinition(WEAPON_HASHES.exoticMissingCatalyst, {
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
  weaponDefinition(WEAPON_HASHES.unusual, {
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
    ],
  }),
  weaponDefinition(WEAPON_HASHES.missingData, {}),
  weaponDefinition(WEAPON_HASHES.brokenReferences, {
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
];

/** Rows that a lookup must report as malformed, next to a valid row with the same shape. */
const LOOKUP_ROWS: readonly FixtureRow[] = [
  malformed(ITEMS, fixtureHash(1_005_001), null),
  malformed(ITEMS, fixtureHash(4_000_005_002), ''),
  malformed(ITEMS, fixtureHash(1_005_003), '{"hash":1005003'),
  malformed(ITEMS, fixtureHash(4_000_005_004), '[]'),
  malformed(ITEMS, fixtureHash(1_005_005), '{"hash":1005006}'),
  malformed(ITEMS, fixtureHash(4_000_005_006), '{"hash":-294962290}'),
  malformed(ITEMS, fixtureHash(4_000_005_007), '{"hash":4000005007}'),
];

/** Every row of the standard synthetic Manifest. */
export const MANIFEST_ROWS: readonly FixtureRow[] = [
  ...SHARED_ROWS,
  ...WEAPON_ROWS,
  ...LOOKUP_ROWS,
];

/** The expected lookup status of each hash in the item table. */
export const EXPECTED_LOOKUPS: ReadonlyMap<BungieHash, Lookup<unknown>['status']> = new Map([
  [fixtureHash(1_005_001), 'malformed'],
  [fixtureHash(4_000_005_002), 'malformed'],
  [fixtureHash(1_005_003), 'malformed'],
  [fixtureHash(4_000_005_004), 'malformed'],
  [fixtureHash(1_005_005), 'malformed'],
  [fixtureHash(4_000_005_006), 'malformed'],
  [fixtureHash(4_000_005_007), 'found'],
  [HASHES.absentPlug, 'missing'],
]);

function expectPlug(
  facts: PlugFacts,
  source: WeaponPlug['source'],
  canCurrentlyRoll: boolean | null = null,
): WeaponPlug {
  return { ...facts, source, canCurrentlyRoll };
}

const ABSENT_PLUG: PlugFacts = {
  hash: HASHES.absentPlug,
  name: null,
  description: null,
  iconPath: null,
  typeLabel: null,
  tierType: null,
  categoryIdentifier: null,
  isDummy: null,
};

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
    { hash: HASHES.statBay, name: 'Test Stat Bay', value: bay, maximum: 100 },
    { hash: HASHES.statAsh, name: 'Test Stat Ash', value: ash, maximum: 80 },
    { hash: HASHES.statCork, name: 'Test Stat Cork', value: cork, maximum: null },
  ];
}

const NO_STAT_VALUES = expectStats(null, null, null);

/** The trait sockets keep their role, but no column is claimed and no roll is confirmed. */
function expectDoubtfulColumns(hash: BungieHash, firstSocket: WeaponSocket): WeaponScenario {
  return {
    identity: {
      hash,
      name: 'Test Sextant',
      type: NOTHING,
      ammo: NOTHING,
      slot: NOTHING,
      element: NOTHING,
      rarity: NOTHING,
      version: NO_VERSION,
      thumbnailPath: null,
      stats: null,
    },
    sockets: [
      firstSocket,
      expectSocket(1, 'trait', [expectPlug(PLUGS.alder, 'initial')]),
      expectSocket(2, 'trait', [expectPlug(PLUGS.dogwood, 'initial')]),
    ],
    variants: [
      { socketIndex: 1, groups: [[{ hash: PLUGS.alder.hash, isEnhanced: false }]] },
      { socketIndex: 2, groups: [[{ hash: PLUGS.dogwood.hash, isEnhanced: false }]] },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: false }],
  };
}

/** The expected mapping of every weapon in the standard synthetic Manifest. */
export const WEAPON_SCENARIOS: Readonly<Record<WeaponScenarioName, WeaponScenario>> = {
  originalRelease: {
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
      { socketIndex: 1, groups: [[{ hash: PLUGS.alder.hash, isEnhanced: false }]] },
      { socketIndex: 2, groups: [[{ hash: PLUGS.dogwood.hash, isEnhanced: false }]] },
    ],
    catalysts: [],
    rolls: [
      { first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: true },
      // Valid only on the reissue.
      { first: PLUGS.birch.hash, second: PLUGS.cedar.hash, isValid: false },
    ],
  },
  reissue: {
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
        groups: [
          [{ hash: PLUGS.alder.hash, isEnhanced: false }],
          [{ hash: PLUGS.birch.hash, isEnhanced: false }],
          [{ hash: PLUGS.elm.hash, isEnhanced: false }],
        ],
      },
      {
        socketIndex: 4,
        groups: [
          [{ hash: PLUGS.cedar.hash, isEnhanced: false }],
          [{ hash: PLUGS.dogwood.hash, isEnhanced: false }],
        ],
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
          [{ hash: PLUGS.birch.hash, isEnhanced: false }],
        ],
      },
      {
        socketIndex: 3,
        groups: [
          [{ hash: PLUGS.cedarEnhanced.hash, isEnhanced: true }],
          [{ hash: PLUGS.dogwood.hash, isEnhanced: false }],
        ],
      },
    ],
    catalysts: [],
    rolls: [
      { first: PLUGS.alderEnhanced.hash, second: PLUGS.cedarEnhanced.hash, isValid: true },
      { first: PLUGS.alder.hash, second: PLUGS.cedar.hash, isValid: false },
    ],
  },
  sameNamePerks: {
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
          [{ hash: PLUGS.firOne.hash, isEnhanced: false }],
          [{ hash: PLUGS.firTwo.hash, isEnhanced: false }],
          // Enhanced Gorse could belong to either normal Gorse, so nothing is linked.
          [{ hash: PLUGS.gorseOne.hash, isEnhanced: false }],
          [{ hash: PLUGS.gorseTwo.hash, isEnhanced: false }],
          [{ hash: PLUGS.gorseEnhanced.hash, isEnhanced: true }],
        ],
      },
      {
        socketIndex: 2,
        groups: [
          [{ hash: PLUGS.hollyEnhanced.hash, isEnhanced: true }],
          [{ hash: PLUGS.hollyUnclear.hash, isEnhanced: null }],
          [{ hash: PLUGS.alder.hash, isEnhanced: false }],
        ],
      },
      { socketIndex: 3, groups: [[{ hash: PLUGS.alderEnhanced.hash, isEnhanced: true }]] },
    ],
    catalysts: [],
    rolls: [],
  },
  exoticWithCatalyst: {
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
    variants: [{ socketIndex: 1, groups: [[{ hash: PLUGS.exoticTrait.hash, isEnhanced: false }]] }],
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
    ],
    variants: [
      { socketIndex: 4, groups: [[{ hash: PLUGS.alder.hash, isEnhanced: false }]] },
      { socketIndex: 6, groups: [[{ hash: PLUGS.dogwood.hash, isEnhanced: false }]] },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: true }],
  },
  missingData: {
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
    sockets: [],
    variants: [],
    catalysts: [],
    rolls: [],
  },
  brokenReferences: {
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
      { socketIndex: 0, groups: [[{ hash: PLUGS.alder.hash, isEnhanced: false }]] },
      {
        socketIndex: 5,
        groups: [
          [{ hash: HASHES.absentPlug, isEnhanced: null }],
          [{ hash: PLUGS.dogwood.hash, isEnhanced: false }],
        ],
      },
    ],
    catalysts: [],
    rolls: [{ first: PLUGS.alder.hash, second: PLUGS.dogwood.hash, isValid: false }],
  },
  unusableEarlierSocket: expectDoubtfulColumns(
    WEAPON_HASHES.unusableEarlierSocket,
    expectSocket(0, 'other', [expectPlug(ABSENT_PLUG, 'initial')]),
  ),
  incompleteEarlierSocket: expectDoubtfulColumns(
    WEAPON_HASHES.incompleteEarlierSocket,
    expectSocket(0, 'other', [], { isComplete: false }),
  ),
  mixedEarlierSocket: expectDoubtfulColumns(
    WEAPON_HASHES.mixedEarlierSocket,
    expectSocket(0, 'other', [
      expectPlug(PLUGS.cedar, 'reusable'),
      expectPlug(PLUGS.barrel, 'reusable'),
    ]),
  ),
};
