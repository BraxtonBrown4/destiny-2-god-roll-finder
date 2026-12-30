// Every value here is an unverified assumption about the Manifest, written from general knowledge
// of Bungie's public API. None was read from a real Manifest. Keep all such values in this file so
// that a permitted private check has one place to confirm or correct.
// See docs/MANIFEST_FIXTURES.md.

/** Every definition table that a lookup may read. */
export const DEFINITION_TABLES = [
  'DestinyDamageTypeDefinition',
  'DestinyEquipmentSlotDefinition',
  'DestinyInventoryItemDefinition',
  'DestinyPlugSetDefinition',
  'DestinySandboxPerkDefinition',
  'DestinyStatDefinition',
  'DestinyStatGroupDefinition',
] as const;

export type DefinitionTable = (typeof DEFINITION_TABLES)[number];

/** `itemType` of a weapon. */
export const WEAPON_ITEM_TYPE = 3;

/** `itemSubType` of each weapon type. */
export const WEAPON_TYPES = {
  autoRifle: 6,
  shotgun: 7,
  machineGun: 8,
  handCannon: 9,
  rocketLauncher: 10,
  fusionRifle: 11,
  sniperRifle: 12,
  pulseRifle: 13,
  scoutRifle: 14,
  sidearm: 17,
  sword: 18,
  linearFusionRifle: 22,
  grenadeLauncher: 23,
  submachineGun: 24,
  traceRifle: 25,
  bow: 31,
  glaive: 33,
} as const;

export type WeaponType = keyof typeof WEAPON_TYPES;

/** `equippingBlock.ammoType`. */
export const AMMO_TYPES = { primary: 1, special: 2, heavy: 3 } as const;

export type AmmoType = keyof typeof AMMO_TYPES;

/** `equippingBlock.equipmentSlotTypeHash`. */
export const WEAPON_SLOTS = {
  kinetic: 1_498_876_634,
  energy: 2_465_295_065,
  power: 953_998_645,
} as const;

export type WeaponSlot = keyof typeof WEAPON_SLOTS;

/** `defaultDamageType`. */
export const WEAPON_ELEMENTS = {
  kinetic: 1,
  arc: 2,
  solar: 3,
  void: 4,
  stasis: 6,
  strand: 7,
} as const;

export type WeaponElement = keyof typeof WEAPON_ELEMENTS;

/** `inventory.tierType` of a weapon. */
export const WEAPON_RARITIES = {
  common: 2,
  uncommon: 3,
  rare: 4,
  legendary: 5,
  exotic: 6,
} as const;

export type WeaponRarity = keyof typeof WEAPON_RARITIES;

/** `plug.plugCategoryIdentifier` values that identify a socket's role. */
export const SOCKET_ROLE_CATEGORIES = {
  intrinsic: ['intrinsics'],
  barrel: ['barrels', 'tubes', 'scopes', 'hafts', 'blades', 'bowstrings'],
  magazine: ['magazines', 'magazines_gl', 'batteries', 'guards', 'arrows'],
  stock: ['stocks'],
  grip: ['grips'],
  trait: ['frames'],
  origin: ['origins'],
} as const;

/** `plug.plugCategoryIdentifier` of the placeholder that marks a catalyst socket. */
export const EMPTY_CATALYST_CATEGORY = 'v400.empty.exotic.masterwork';

/** What marks a trait plug as normal or enhanced: `itemTypeDisplayName` and `inventory.tierType`. */
export const TRAIT_VARIANTS = {
  normal: { typeLabel: 'Trait', tierType: 2 },
  enhanced: { typeLabel: 'Enhanced Trait', tierType: 3 },
} as const;
