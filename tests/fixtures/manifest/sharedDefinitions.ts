import {
  EMPTY_CATALYST_CATEGORY,
  SOCKET_ROLE_CATEGORIES,
  TRAIT_VARIANTS,
  WEAPON_SLOTS,
  type DefinitionTable,
} from '../../../src/constants/manifestSchema';
import type { WeaponPlug } from '../../../src/repositories/weaponModels';
import type { BungieHash } from '../../../src/utils/bungieHash';
import {
  definition,
  displayDefinition,
  fixtureHash,
  plugDefinition,
  plugSetDefinition,
  statGroupDefinition,
  type FixtureRow,
} from './definitionBuilders';

// Every name, path and hash is invented, except the enum values, category strings and slot hashes
// that come from src/constants/manifestSchema.ts.

/** The hand-written facts about a plug that do not depend on the socket that lists it. */
export type PlugFacts = Omit<WeaponPlug, 'source' | 'canCurrentlyRoll'>;

export const ITEMS = 'DestinyInventoryItemDefinition';

// Hashes above 2,147,483,647 have negative row ids.
export const HASHES = {
  statAsh: fixtureHash(1_000_101),
  statBay: fixtureHash(4_000_000_102),
  statCork: fixtureHash(1_000_103),
  statHidden: fixtureHash(1_000_104),
  statUndefined: fixtureHash(4_000_000_105),
  statGroup: fixtureHash(4_000_000_111),
  malformedStatGroup: fixtureHash(1_000_112),
  damagedStatGroup: fixtureHash(4_000_000_113),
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
  damagedEntriesSet: fixtureHash(1_000_210),
  setWithoutList: fixtureHash(4_000_000_211),
  combinedSet: fixtureHash(1_000_212),
} as const;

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

export const PLUGS = {
  frame: part(1_002_001, 'Test Frame Amber', 'intrinsics'),
  exoticFrame: part(4_000_002_002, 'Test Frame Beryl', 'intrinsics'),
  barrel: part(1_002_003, 'Test Barrel Cobalt', 'barrels'),
  otherBarrel: part(4_000_002_004, 'Test Barrel Dune', 'barrels'),
  magazine: part(1_002_005, 'Test Magazine Ember', 'magazines'),
  battery: part(4_000_002_006, 'Test Battery Flint', 'batteries'),
  blade: part(1_002_007, 'Test Blade Garnet', 'blades'),
  guard: part(4_000_002_008, 'Test Guard Hazel', 'guards'),
  stock: part(1_002_011, 'Test Stock Maple', 'stocks'),
  grip: part(4_000_002_012, 'Test Grip Nettle', 'grips'),
  origin: part(1_002_009, 'Test Origin Indigo', 'origins'),
  ornament: part(4_000_002_010, 'Test Ornament Jade', 'test_unrecognized_category'),
  emptyCategory: part(1_002_013, 'Test Blank Category', ''),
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

/** Store content that no builder would write. */
export function malformedRow(
  table: DefinitionTable,
  hash: BungieHash,
  content: string | null,
): FixtureRow {
  return { table, hash, content };
}

/** What is known of a plug without a definition. */
export const ABSENT_PLUG: PlugFacts = {
  hash: HASHES.absentPlug,
  name: null,
  description: null,
  iconPath: null,
  typeLabel: null,
  tierType: null,
  categoryIdentifier: null,
  isDummy: null,
};

/** Every row except the weapons and the damaged items. */
export const SHARED_ROWS: readonly FixtureRow[] = [
  displayDefinition('DestinyStatDefinition', HASHES.statAsh, { name: 'Test Stat Ash' }),
  displayDefinition('DestinyStatDefinition', HASHES.statBay, { name: 'Test Stat Bay' }),
  displayDefinition('DestinyStatDefinition', HASHES.statCork, { name: 'Test Stat Cork' }),
  displayDefinition('DestinyStatDefinition', HASHES.statHidden, { name: 'Test Stat Hidden' }),
  statGroupDefinition(HASHES.statGroup, [
    { stat: HASHES.statBay, maximum: 100, isNumeric: false },
    { stat: HASHES.statAsh, maximum: 80, isNumeric: true },
    { stat: HASHES.statCork },
  ]),
  malformedRow('DestinyStatGroupDefinition', HASHES.malformedStatGroup, '{"scaledStats":['),
  // One entry names no stat, Ash is listed twice and one stat has no definition.
  statGroupDefinition(HASHES.damagedStatGroup, [
    { stat: HASHES.statAsh, maximum: 60, isNumeric: false },
    { maximum: 100, isNumeric: false },
    { stat: HASHES.statAsh, maximum: 90, isNumeric: true },
    { stat: HASHES.statUndefined, maximum: 50, isNumeric: false },
  ]),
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
  malformedRow('DestinyPlugSetDefinition', HASHES.malformedSet, '[]'),
  plugSetDefinition(HASHES.damagedEntriesSet, [
    { plug: PLUGS.otherBarrel.hash, canRoll: true },
    { canRoll: true },
  ]),
  definition('DestinyPlugSetDefinition', HASHES.setWithoutList, {}),
  plugSetDefinition(HASHES.combinedSet, [
    { plug: PLUGS.elm.hash, canRoll: true },
    { plug: PLUGS.alder.hash, canRoll: true },
    { plug: PLUGS.birch.hash, canRoll: false },
  ]),
];
