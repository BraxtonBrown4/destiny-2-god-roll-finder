import {
  AMMO_TYPES,
  WEAPON_ELEMENTS,
  WEAPON_ITEM_TYPE,
  WEAPON_RARITIES,
  WEAPON_SLOTS,
  WEAPON_TYPES,
  type DefinitionTable,
} from '../constants/manifestSchema';
import type { BungieHash } from '../utils/bungieHash';
import {
  isJsonObject,
  readArray,
  readHash,
  readNumber,
  readObject,
  readString,
  type JsonObject,
} from '../utils/jsonFields';
import type {
  Classification,
  DefinitionRepository,
  Lookup,
  WeaponIdentity,
  WeaponStat,
} from './weaponModels';

function findValue(
  definitions: ReadonlyMap<BungieHash, Lookup<JsonObject>>,
  hash: BungieHash,
): JsonObject | null {
  const lookup = definitions.get(hash);
  return lookup?.status === 'found' ? lookup.value : null;
}

function readName(definition: JsonObject | null): string | null {
  return readString(readObject(definition, 'displayProperties'), 'name');
}

function classify<Key extends string>(
  knownValues: Readonly<Record<Key, number>>,
  source: number | null,
  label: string | null,
): Classification<Key> {
  for (const key in knownValues) {
    if (knownValues[key] === source) return { key, label, source };
  }
  return { key: 'unknown', label, source };
}

/** Read the precomputed value. An entry that names another stat would show the wrong number. */
function readStatValue(weapon: JsonObject, hash: BungieHash): number | null {
  const values = readObject(readObject(weapon, 'stats'), 'stats');
  const entry = readObject(values, String(hash));
  return readHash(entry, 'statHash') === hash ? readNumber(entry, 'value') : null;
}

/** Reads the identity, classification and stats of one weapon version. */
export class WeaponIdentityRepository {
  constructor(private readonly definitions: DefinitionRepository) {}

  /**
   * Return the weapon with this hash, using at most five lookups. The result is `missing` when no
   * item has the hash or the item is not a weapon, and `malformed` when the item is unusable or does
   * not say what it is. Other damage stays visible as null or `unknown` on the affected field.
   * Rejects only when the database cannot be read.
   */
  async findWeaponIdentity(hash: BungieHash): Promise<Lookup<WeaponIdentity>> {
    const items = await this.definitions.findDefinitions('DestinyInventoryItemDefinition', [hash]);
    const item = items.get(hash) ?? { status: 'missing' };
    if (item.status !== 'found') return item;
    const weapon = item.value;
    const itemType = readNumber(weapon, 'itemType');
    if (itemType !== WEAPON_ITEM_TYPE) {
      return { status: itemType === null ? 'malformed' : 'missing' };
    }

    const equipping = readObject(weapon, 'equippingBlock');
    const inventory = readObject(weapon, 'inventory');
    const slotHash = readHash(equipping, 'equipmentSlotTypeHash');
    const [slot, element, stats] = await Promise.all([
      this.findDefinition('DestinyEquipmentSlotDefinition', slotHash),
      this.findDefinition('DestinyDamageTypeDefinition', readHash(weapon, 'defaultDamageTypeHash')),
      this.findStats(weapon),
    ]);
    return {
      status: 'found',
      value: {
        hash,
        name: readName(weapon),
        type: classify(
          WEAPON_TYPES,
          readNumber(weapon, 'itemSubType'),
          readString(weapon, 'itemTypeDisplayName'),
        ),
        // The Manifest is not assumed to supply text for ammo types.
        ammo: classify(AMMO_TYPES, readNumber(equipping, 'ammoType'), null),
        slot: classify(WEAPON_SLOTS, slotHash, readName(slot)),
        element: classify(
          WEAPON_ELEMENTS,
          readNumber(weapon, 'defaultDamageType'),
          readName(element),
        ),
        rarity: classify(
          WEAPON_RARITIES,
          readNumber(inventory, 'tierType'),
          readString(inventory, 'tierTypeName'),
        ),
        version: {
          watermarkPath: readString(weapon, 'iconWatermark'),
          seasonHash: readHash(weapon, 'seasonHash'),
        },
        thumbnailPath: readString(readObject(weapon, 'displayProperties'), 'icon'),
        stats,
      },
    };
  }

  private async findDefinition(
    table: DefinitionTable,
    hash: BungieHash | null,
  ): Promise<JsonObject | null> {
    if (hash === null) return null;
    return findValue(await this.definitions.findDefinitions(table, [hash]), hash);
  }

  private async findStats(weapon: JsonObject): Promise<readonly WeaponStat[] | null> {
    const group = await this.findDefinition(
      'DestinyStatGroupDefinition',
      readHash(readObject(weapon, 'stats'), 'statGroupHash'),
    );
    const scaledStats = readArray(group, 'scaledStats');
    if (!scaledStats) return null;

    // An entry without a usable hash does not say which stat it means, so it cannot be listed.
    const listed = scaledStats.flatMap((entry) => {
      const stat = isJsonObject(entry) ? entry : null;
      const hash = readHash(stat, 'statHash');
      return hash === null ? [] : [{ hash, maximum: readNumber(stat, 'maximumValue') }];
    });
    const definitions = await this.definitions.findDefinitions(
      'DestinyStatDefinition',
      listed.map(({ hash }) => hash),
    );
    return listed.map(({ hash, maximum }) => ({
      hash,
      name: readName(findValue(definitions, hash)),
      value: readStatValue(weapon, hash),
      maximum,
    }));
  }
}
