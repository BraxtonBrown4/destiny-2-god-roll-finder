import { WEAPON_ITEM_TYPE, type DefinitionTable } from '../../../src/constants/manifestSchema';
import { isBungieHash, type BungieHash } from '../../../src/utils/bungieHash';

// Builders write the JSON structure that the mappers are assumed to receive. They must not import a
// mapper. An omitted option leaves its field out of the JSON.

/** One database row. Null or invalid content represents damaged data. */
export interface FixtureRow {
  readonly table: DefinitionTable;
  readonly hash: BungieHash;
  readonly content: string | null;
}

export interface DisplayOptions {
  readonly name?: string;
  readonly description?: string;
  readonly icon?: string;
}

export interface PlugOptions extends DisplayOptions {
  readonly typeLabel?: string;
  readonly tierType?: number;
  readonly category?: string;
  readonly isDummy?: boolean;
  /** Hashes of the sandbox perks that the plug grants. */
  readonly perks?: readonly BungieHash[];
}

export interface PlugSetEntry {
  readonly plug?: BungieHash;
  readonly canRoll?: boolean;
}

export interface SocketOptions {
  /** Zero is how the Manifest is assumed to write "no initial plug". */
  readonly initial?: BungieHash | 0;
  readonly reusable?: readonly BungieHash[];
  readonly reusableSet?: BungieHash;
  readonly randomizedSet?: BungieHash;
  /** Unusable values that replace the raw fields of the same name. */
  readonly damage?: Readonly<Record<string, unknown>>;
}

export interface StatGroupEntry {
  readonly stat?: BungieHash;
  readonly maximum?: number;
  readonly isNumeric?: boolean;
}

export interface WeaponOptions extends DisplayOptions {
  readonly type?: { readonly subType: number; readonly label: string };
  readonly ammoType?: number;
  readonly slot?: number;
  readonly element?: { readonly value: number; readonly definition: BungieHash };
  readonly rarity?: { readonly tierType: number; readonly label: string };
  readonly watermark?: string;
  readonly season?: BungieHash;
  readonly statGroup?: BungieHash;
  readonly stats?: readonly { readonly stat: BungieHash; readonly value?: number }[];
  /** Null writes a socket entry that is not an object. */
  readonly sockets?: readonly (SocketOptions | null)[];
}

/** Check an invented hash and give it the hash type. */
export function fixtureHash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error(`Invalid fixture hash: ${value}.`);
  return value;
}

/** Store fields under their hash, as every definition is assumed to embed it. */
export function definition(table: DefinitionTable, hash: BungieHash, fields: object): FixtureRow {
  return { table, hash, content: JSON.stringify({ ...fields, hash }) };
}

/** Build a definition that needs only display text, such as a stat, slot, element or effect. */
export function displayDefinition(
  table: DefinitionTable,
  hash: BungieHash,
  display: DisplayOptions,
): FixtureRow {
  return definition(table, hash, { displayProperties: displayProperties(display) });
}

function displayProperties({ name, description, icon }: DisplayOptions) {
  return { name, description, icon, hasIcon: icon !== undefined };
}

export function plugDefinition(hash: BungieHash, options: PlugOptions): FixtureRow {
  return definition('DestinyInventoryItemDefinition', hash, {
    displayProperties: displayProperties(options),
    itemTypeDisplayName: options.typeLabel,
    inventory: { tierType: options.tierType },
    plug: { plugCategoryIdentifier: options.category, isDummyPlug: options.isDummy },
    perks: options.perks?.map((perkHash) => ({ perkHash })),
  });
}

export function plugSetDefinition(hash: BungieHash, entries: readonly PlugSetEntry[]): FixtureRow {
  return definition('DestinyPlugSetDefinition', hash, {
    reusablePlugItems: entries.map(({ plug, canRoll }) => ({
      plugItemHash: plug,
      currentlyCanRoll: canRoll,
    })),
  });
}

export function statGroupDefinition(
  hash: BungieHash,
  stats: readonly StatGroupEntry[],
): FixtureRow {
  return definition('DestinyStatGroupDefinition', hash, {
    scaledStats: stats.map(({ stat, maximum, isNumeric }) => ({
      statHash: stat,
      maximumValue: maximum,
      displayAsNumeric: isNumeric,
    })),
  });
}

function socketEntry(socket: SocketOptions | null) {
  return (
    socket && {
      singleInitialItemHash: socket.initial,
      reusablePlugItems: socket.reusable?.map((plugItemHash) => ({ plugItemHash })),
      reusablePlugSetHash: socket.reusableSet,
      randomizedPlugSetHash: socket.randomizedSet,
      ...socket.damage,
    }
  );
}

export function weaponDefinition(hash: BungieHash, options: WeaponOptions): FixtureRow {
  const { type, ammoType, slot, element, rarity, statGroup, stats, sockets } = options;
  return definition('DestinyInventoryItemDefinition', hash, {
    displayProperties: displayProperties(options),
    itemType: WEAPON_ITEM_TYPE,
    itemSubType: type?.subType,
    itemTypeDisplayName: type?.label,
    equippingBlock: { ammoType, equipmentSlotTypeHash: slot },
    defaultDamageType: element?.value,
    defaultDamageTypeHash: element?.definition,
    inventory: { tierType: rarity?.tierType, tierTypeName: rarity?.label },
    iconWatermark: options.watermark,
    seasonHash: options.season,
    stats: (statGroup ?? stats) && {
      statGroupHash: statGroup,
      stats:
        stats &&
        Object.fromEntries(
          stats.map(({ stat, value }) => [String(stat), { statHash: stat, value }]),
        ),
    },
    sockets: sockets && { socketEntries: sockets.map(socketEntry) },
  });
}
