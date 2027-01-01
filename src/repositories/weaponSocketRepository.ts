import { WEAPON_ITEM_TYPE } from '../constants/manifestSchema';
import type { BungieHash } from '../utils/bungieHash';
import {
  hasField,
  isJsonObject,
  readArray,
  readBoolean,
  readHash,
  readNumber,
  readObject,
  readString,
  type JsonObject,
} from '../utils/jsonFields';
import { assignSocketRoles } from './socketRole';
import {
  getFoundValue,
  type DefinitionRepository,
  type Lookup,
  type WeaponPlug,
  type WeaponSocket,
} from './weaponModels';

type Definitions = ReadonlyMap<BungieHash, Lookup<JsonObject>>;
type PlugListing = Pick<WeaponPlug, 'hash' | 'source' | 'canCurrentlyRoll'>;

/** Zero is how the Manifest writes "no reference", so it is not damage either. */
function hasReference(source: JsonObject, field: string): boolean {
  return hasField(source, field) && source[field] !== 0;
}

/** Combine two entries for one plug. Neither true nor false is claimed when they leave doubt. */
function combineRollStates(first: boolean | null, second: boolean | null): boolean | null {
  if (first === true || second === true) return true;
  return first === second ? first : null;
}

/** The plugs that one socket entry lists, before their own definitions are read. */
class SocketListing {
  private readonly listings = new Map<BungieHash, PlugListing>();
  private hasEverySource = true;

  constructor(entry: unknown, plugSets: Definitions) {
    if (!isJsonObject(entry)) {
      this.hasEverySource = false;
      return;
    }
    // The winning source comes first, which also gives the plugs their documented order.
    this.addPlugSet('randomized', entry, 'randomizedPlugSetHash', plugSets);
    if (hasField(entry, 'reusablePlugItems')) this.addPlugItems('reusable', entry);
    this.addPlugSet('reusable', entry, 'reusablePlugSetHash', plugSets);
    if (hasReference(entry, 'singleInitialItemHash')) {
      this.addPlug('initial', readHash(entry, 'singleInitialItemHash'), null);
    }
  }

  get plugs(): readonly PlugListing[] {
    return [...this.listings.values()];
  }

  get isComplete(): boolean {
    return this.hasEverySource;
  }

  private addPlugSet(
    source: WeaponPlug['source'],
    entry: JsonObject,
    field: string,
    plugSets: Definitions,
  ) {
    if (!hasReference(entry, field)) return;
    this.addPlugItems(source, getFoundValue(plugSets, readHash(entry, field)));
  }

  /** A socket entry and a plug set both list their plugs in `reusablePlugItems`. */
  private addPlugItems(source: WeaponPlug['source'], owner: JsonObject | null) {
    const items = readArray(owner, 'reusablePlugItems');
    if (!items) this.hasEverySource = false;
    for (const item of items ?? []) {
      const plug = isJsonObject(item) ? item : null;
      this.addPlug(source, readHash(plug, 'plugItemHash'), readBoolean(plug, 'currentlyCanRoll'));
    }
  }

  private addPlug(
    source: WeaponPlug['source'],
    hash: BungieHash | null,
    canCurrentlyRoll: boolean | null,
  ) {
    if (hash === null) {
      this.hasEverySource = false;
      return;
    }
    const current = this.listings.get(hash);
    if (!current) {
      this.listings.set(hash, { hash, source, canCurrentlyRoll });
    } else if (current.source === source) {
      this.listings.set(hash, {
        ...current,
        canCurrentlyRoll: combineRollStates(current.canCurrentlyRoll, canCurrentlyRoll),
      });
    }
  }
}

function readPlugSetHashes(entry: unknown): BungieHash[] {
  const socket = isJsonObject(entry) ? entry : null;
  return [
    readHash(socket, 'randomizedPlugSetHash'),
    readHash(socket, 'reusablePlugSetHash'),
  ].filter((hash) => hash !== null);
}

function createPlug(listing: PlugListing, item: JsonObject | null): WeaponPlug {
  const display = readObject(item, 'displayProperties');
  const plug = readObject(item, 'plug');
  return {
    ...listing,
    name: readString(display, 'name'),
    description: readString(display, 'description'),
    iconPath: readString(display, 'icon'),
    typeLabel: readString(item, 'itemTypeDisplayName'),
    tierType: readNumber(readObject(item, 'inventory'), 'tierType'),
    categoryIdentifier: readString(plug, 'plugCategoryIdentifier'),
    isDummy: readBoolean(plug, 'isDummyPlug'),
  };
}

/** Reads what each socket of one weapon version can hold. */
export class WeaponSocketRepository {
  constructor(private readonly definitions: DefinitionRepository) {}

  /**
   * Return every socket in the weapon's own order, using at most three lookups. The result is
   * `missing` when the item is not a weapon, and `malformed` when its type or its socket list is
   * unusable. Damage inside the list stays visible on the affected socket or plug instead.
   */
  async findWeaponSockets(hash: BungieHash): Promise<Lookup<readonly WeaponSocket[]>> {
    const weapons = await this.definitions.findDefinitions('DestinyInventoryItemDefinition', [
      hash,
    ]);
    const weapon = weapons.get(hash) ?? { status: 'missing' };
    if (weapon.status !== 'found') return weapon;
    const itemType = readNumber(weapon.value, 'itemType');
    if (itemType === null) return { status: 'malformed' };
    if (itemType !== WEAPON_ITEM_TYPE) return { status: 'missing' };
    const entries = readArray(readObject(weapon.value, 'sockets'), 'socketEntries');
    if (!entries) return { status: 'malformed' };

    const plugSets = await this.definitions.findDefinitions(
      'DestinyPlugSetDefinition',
      entries.flatMap(readPlugSetHashes),
    );
    const listings = entries.map((entry) => new SocketListing(entry, plugSets));
    const items = await this.definitions.findDefinitions(
      'DestinyInventoryItemDefinition',
      listings.flatMap(({ plugs }) => plugs.map((plug) => plug.hash)),
    );
    const sockets = listings.map(({ plugs, isComplete }, index) => ({
      index,
      plugs: plugs.map((plug) => createPlug(plug, getFoundValue(items, plug.hash))),
      isComplete,
    }));
    return { status: 'found', value: assignSocketRoles(sockets) };
  }
}
