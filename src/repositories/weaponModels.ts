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

/**
 * The outcome for one requested hash. `malformed` data exists but cannot be trusted. When a weapon is
 * requested, `missing` also covers an item that is not a weapon, and `malformed` one that does not say
 * what it is.
 */
export type Lookup<T> =
  { readonly status: 'found'; readonly value: T } | { readonly status: 'missing' | 'malformed' };

/** Return the value found for a hash. Null when it is missing, malformed or was not requested. */
export function getFoundValue<T>(
  lookups: ReadonlyMap<BungieHash, Lookup<T>>,
  hash: BungieHash | null,
): T | null {
  const lookup = hash === null ? undefined : lookups.get(hash);
  return lookup?.status === 'found' ? lookup.value : null;
}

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

/** Evidence that tells versions apart. It is not a release name. */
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
  /** `maximumValue` in the weapon's stat group. */
  readonly maximum: number | null;
  /** `displayAsNumeric` in the stat group. True for a number only, false for a bar. */
  readonly isNumeric: boolean | null;
}

/** One weapon version. Versions that share a name differ by hash. */
export interface WeaponIdentity {
  readonly hash: BungieHash;
  readonly name: string | null;
  readonly type: Classification<WeaponType>;
  readonly ammo: Classification<AmmoType>;
  readonly slot: Classification<WeaponSlot>;
  readonly element: Classification<WeaponElement>;
  /** `unknown` does not prove that the weapon is not exotic. */
  readonly rarity: Classification<WeaponRarity>;
  readonly version: WeaponVersion;
  readonly thumbnailPath: string | null;
  /**
   * The stats listed by the weapon's stat group, in its order. An entry without a usable hash is left
   * out, and the first entry wins when a stat is listed twice. Null when the group or its list is
   * unusable, because it is then unknown which stats apply.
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
  /**
   * When several sources list the plug, `randomized` wins over `reusable`, then `initial`. The
   * socket's own list and its shared reusable set both count as `reusable`. An `initial` plug that is
   * outside its socket's randomized plugs is not proven to combine with the randomized plugs of other
   * sockets.
   */
  readonly source: 'initial' | 'reusable' | 'randomized';
  /**
   * `currentlyCanRoll` from every entry for this plug in the winning source. True when any entry says
   * so, false when all of them say it cannot, otherwise null, even if only one entry is silent. Plugs
   * that no longer roll are kept.
   */
  readonly canCurrentlyRoll: boolean | null;
  /** True for a placeholder such as an empty socket. */
  readonly isDummy: boolean | null;
}

/**
 * What a socket holds, from the categories of its plugs. `other` covers every unrecognized or mixed
 * socket. Plugs without a usable category are ignored, so one bad plug cannot hide a trait socket. A
 * category is unusable when it is null or empty.
 */
export type SocketRole = keyof typeof SOCKET_ROLE_CATEGORIES | 'other';

/**
 * One socket of one weapon version. A roll takes at most one plug from each socket. Reading a weapon's
 * sockets is `malformed` when its list of socket entries is absent or unusable, because its perks are
 * then unknown. Only a list that is present and empty means that the weapon has no sockets.
 */
export interface WeaponSocket {
  /** The zero-based position in the weapon's socket list. */
  readonly index: number;
  readonly role: SocketRole;
  /**
   * 1 for the first trait socket, 2 for the second and so on. Null for every other role, and when an
   * earlier socket might also be a trait socket, because a guess could match an impossible roll. See
   * "Trait columns" in ARCHITECTURE.md.
   */
  readonly traitColumn: number | null;
  /**
   * Each hash appears once. Randomized plugs come first, then the socket's own reusable list, then its
   * shared reusable set, then the initial plug. Each source keeps its own order.
   */
  readonly plugs: readonly WeaponPlug[];
  /**
   * False when some options may be lacking:
   * - the socket entry is not an object,
   * - a reference to a plug or plug set is present but neither a valid hash nor zero,
   * - a plug set is missing or malformed, or a present plug list is not a list,
   * - an entry in a plug list has no valid hash.
   *
   * A listed plug whose own definition is unusable does not count. Its hash is still an option.
   */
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
 * A plug in the catalyst socket of an exotic weapon. That socket is the one with a plug in
 * `EMPTY_CATALYST_CATEGORY`. Every plug in that category is a placeholder, not a catalyst. A weapon
 * without a catalyst has no entry.
 */
export interface WeaponCatalyst {
  readonly socketIndex: number;
  readonly plug: WeaponPlug;
  readonly effects: readonly CatalystEffect[];
}
