declare const hashBrand: unique symbol;

/** An unsigned 32-bit Bungie identifier. Zero is excluded because it means "no reference". */
export type BungieHash = number & { readonly [hashBrand]: true };

const MAX_HASH = 0xffff_ffff;
const MIN_SQLITE_ID = -0x8000_0000;
const MAX_SQLITE_ID = 0x7fff_ffff;
const DECIMAL_HASH = /^[1-9]\d{0,9}$/;

/** Accept only a number in the unsigned form. Signed database ids need `fromSqliteId`. */
export function isBungieHash(value: unknown): value is BungieHash {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_HASH;
}

/** Read a hash from decimal text, such as a route parameter, or return null when it is invalid. */
export function parseBungieHash(text: string): BungieHash | null {
  const value = DECIMAL_HASH.test(text) ? Number(text) : null;
  return isBungieHash(value) ? value : null;
}

/** Convert to the signed 32-bit row id that the Manifest uses for the same hash. */
export function toSqliteId(hash: BungieHash): number {
  return hash | 0;
}

/** Convert a signed 32-bit row id to its hash, or return null when it is not a valid id. */
export function fromSqliteId(id: unknown): BungieHash | null {
  // The shift alone would silently wrap larger values onto an unrelated hash.
  if (typeof id !== 'number' || !Number.isInteger(id)) return null;
  if (id < MIN_SQLITE_ID || id > MAX_SQLITE_ID) return null;
  const hash = id >>> 0;
  return isBungieHash(hash) ? hash : null;
}
