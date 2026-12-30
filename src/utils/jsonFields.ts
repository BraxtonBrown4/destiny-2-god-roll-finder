import { isBungieHash, type BungieHash } from './bungieHash';

/** A parsed JSON object whose fields have not been checked. */
export type JsonObject = Readonly<Record<string, unknown>>;

/** Tell a JSON object apart from an array, null or a primitive. */
export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Every reader accepts null so that nested reads need no intermediate checks. Only own fields
// count, so a missing "constructor" is not found on the prototype.
function readField(source: JsonObject | null, field: string): unknown {
  return source && Object.hasOwn(source, field) ? source[field] : undefined;
}

/**
 * Tell whether a field holds anything except null. Every reader returns null both for an absent field
 * and for one of the wrong type, so check this first when the second case means damage.
 */
export function hasField(source: JsonObject | null, field: string): boolean {
  return (readField(source, field) ?? null) !== null;
}

/** Read text exactly as written, including empty text. Null when absent or not a string. */
export function readString(source: JsonObject | null, field: string): string | null {
  const value = readField(source, field);
  return typeof value === 'string' ? value : null;
}

/** Read a finite number. Null when absent or not a number. */
export function readNumber(source: JsonObject | null, field: string): number | null {
  const value = readField(source, field);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Read true or false. Null when absent or not a boolean. */
export function readBoolean(source: JsonObject | null, field: string): boolean | null {
  const value = readField(source, field);
  return typeof value === 'boolean' ? value : null;
}

/** Read an unsigned hash. Null when absent, invalid or zero, which means "no reference". */
export function readHash(source: JsonObject | null, field: string): BungieHash | null {
  const value = readField(source, field);
  return isBungieHash(value) ? value : null;
}

/** Read a nested object. Null when absent or not an object. */
export function readObject(source: JsonObject | null, field: string): JsonObject | null {
  const value = readField(source, field);
  return isJsonObject(value) ? value : null;
}

/** Read an array whose items are still unchecked. Null when absent or not an array. */
export function readArray(source: JsonObject | null, field: string): readonly unknown[] | null {
  const value = readField(source, field);
  return Array.isArray(value) ? value : null;
}
