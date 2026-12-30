import type {
  AmmoType,
  DefinitionTable,
  SOCKET_ROLE_CATEGORIES,
  WeaponElement,
  WeaponRarity,
  WeaponSlot,
  WeaponType,
} from '../constants/manifestSchema';
import type { BungieHash } from '../utils/bungieHash';
import type { JsonObject } from '../utils/jsonFields';

// In-memory models only. Never persist them: storing transformed game data needs permission (#145).
// Null always means that the Manifest value is absent or unusable. Text is kept as written, so it
// can be empty. Image paths are references to Bungie's site, not downloaded files.

/** The outcome for one requested definition. `malformed` rows exist but cannot be trusted. */
export type Lookup<T> =
  { readonly status: 'found'; readonly value: T } | { readonly status: 'missing' | 'malformed' };

/** Finds Manifest definitions by hash. */
export interface DefinitionRepository {
  /**
   * Return one entry for each distinct requested hash, in request order. Rejects only when the
   * database cannot be read. Fields inside a found definition are still unchecked.
   */
  findDefinitions(
    table: DefinitionTable,
    hashes: readonly BungieHash[],
  ): Promise<ReadonlyMap<BungieHash, Lookup<JsonObject>>>;
}

/** A known category, or `unknown` with whatever the Manifest supplied. */
export interface Classification<Key extends string> {
  readonly key: Key | 'unknown';
  /** The Manifest's own display text. */
  readonly label: string | null;
  /** The raw enum value or hash that `key` was derived from. */
  readonly source: number | null;
}

/** Version evidence. The Manifest supplies no dependable release name, so none is invented. */
export interface WeaponVersion {
  readonly watermarkPath: string | null;
  readonly seasonHash: BungieHash | null;
}

/** A stat that applies to the weapon. */
export interface WeaponStat {
  readonly hash: BungieHash;
  readonly name: string | null;
  /** Null when the stat applies but the weapon has no usable value. */
  readonly value: number | null;
  /** From the weapon's stat group. */
  readonly maximum: number | null;
}

/** One weapon version. Versions that share a name differ by hash. */
export interface WeaponIdentity {
  readonly hash: BungieHash;
  readonly name: string | null;
  readonly type: Classification<WeaponType>;
  readonly ammo: Classification<AmmoType>;
  readonly slot: Classification<WeaponSlot>;
  readonly element: Classification<WeaponElement>;
  readonly rarity: Classification<WeaponRarity>;
  readonly version: WeaponVersion;
  readonly thumbnailPath: string | null;
  /**
   * The stats listed by the weapon's stat group, in its order. Null when the group is unavailable,
   * because it is then unknown which stats apply.
   */
  readonly stats: readonly WeaponStat[] | null;
}

/** A perk or other item that fits a socket. Only `hash` is known when its definition is unusable. */
export interface WeaponPlug {
  readonly hash: BungieHash;
  readonly name: string | null;
  readonly description: string | null;
  readonly iconPath: string | null;
  readonly typeLabel: string | null;
  readonly tierType: number | null;
  readonly categoryIdentifier: string | null;
  /** When several sources list the plug, `randomized` wins over `reusable`, then `initial`. */
  readonly source: 'initial' | 'reusable' | 'randomized';
  /**
   * From the winning source's `currentlyCanRoll`. True when any entry for this plug says so, false
   * when every entry says it cannot, otherwise null. Plugs that no longer roll are kept.
   */
  readonly canCurrentlyRoll: boolean | null;
  /** True for a placeholder such as an empty socket. */
  readonly isDummy: boolean | null;
}

/**
 * What a socket holds, from the categories of its plugs. `other` covers every unrecognized or mixed
 * socket. Plugs without a usable category are ignored, so one bad plug cannot hide a trait column.
 */
export type SocketRole = keyof typeof SOCKET_ROLE_CATEGORIES | 'other';

/** One socket of one weapon version. A roll takes at most one plug from each socket. */
export interface WeaponSocket {
  /** The zero-based position in the weapon's socket list. */
  readonly index: number;
  readonly role: SocketRole;
  /**
   * 1 for the first trait socket, 2 for the second and so on. Null for every other role, and for a
   * trait socket that follows one that might itself be a trait socket, because a guessed column
   * could match an impossible roll. An earlier socket raises that doubt when its role is `other` and
   * either:
   * - it holds a trait plug, or
   * - none of its plugs has a usable category, and it lists a plug or is not complete.
   *
   * An earlier socket that is complete and empty, or has any other role, does not.
   */
  readonly traitColumn: number | null;
  /**
   * Each hash appears once. Randomized plugs come first, then reusable, then initial, and each
   * source keeps its own order.
   */
  readonly plugs: readonly WeaponPlug[];
  /** False when a plug source was missing or malformed, so `plugs` may lack some options. */
  readonly isComplete: boolean;
}

/** A plug with its enhanced marking, or null unless every `TRAIT_VARIANTS` marker agrees. */
export interface PerkVariant {
  readonly plug: WeaponPlug;
  readonly isEnhanced: boolean | null;
}

/**
 * One logical perk within one socket of one weapon. It has two members, normal then enhanced, only
 * when exactly two plugs in that socket share a non-empty name and one of each is marked. Every
 * other plug is alone in its group. Groups follow the socket's plug order.
 */
export interface PerkVariantGroup {
  readonly members: readonly PerkVariant[];
}

/** An effect that a catalyst grants, with its own Manifest text. */
export interface CatalystEffect {
  readonly hash: BungieHash;
  readonly name: string | null;
  readonly description: string | null;
  readonly iconPath: string | null;
}

/**
 * A plug, other than the placeholder, in an exotic weapon's catalyst socket. A weapon without one has
 * no entry.
 */
export interface WeaponCatalyst {
  readonly socketIndex: number;
  readonly plug: WeaponPlug;
  readonly effects: readonly CatalystEffect[];
}
