import { DEFINITION_TABLES, type DefinitionTable } from '../constants/manifestSchema';
import type { ManifestReader } from '../database/manifestDatabase';
import { fromSqliteId, toSqliteId, type BungieHash } from '../utils/bungieHash';
import { isJsonObject, readHash, type JsonObject } from '../utils/jsonFields';
import type { DefinitionRepository, Lookup } from './weaponModels';

// One fixed statement per allowlisted table, so callers cannot supply a SQL identifier. All ids
// travel in one bound JSON array, so a large batch cannot exceed SQLite's variable limit. The cast
// covers JSON stored as a blob as well as text.
const LOOKUP_QUERIES: ReadonlyMap<string, string> = new Map(
  DEFINITION_TABLES.map((table) => [
    table,
    `SELECT id, CAST(json AS TEXT) AS json FROM manifest.${table}
     WHERE id IN (SELECT value FROM json_each(?))`,
  ]),
);

function parseDefinition(hash: BungieHash, json: unknown): Lookup<JsonObject> {
  if (typeof json !== 'string') return { status: 'malformed' };
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { status: 'malformed' };
  }
  // A definition that names another hash would attach the wrong data to this one.
  if (!isJsonObject(value) || readHash(value, 'hash') !== hash) return { status: 'malformed' };
  return { status: 'found', value };
}

/** Looks up definitions in the original, read-only Manifest database. */
export class ManifestDefinitionRepository implements DefinitionRepository {
  constructor(private readonly reader: ManifestReader) {}

  /** Read all requested definitions with one query. Database failures reject unchanged. */
  async findDefinitions(
    table: DefinitionTable,
    hashes: readonly BungieHash[],
  ): Promise<ReadonlyMap<BungieHash, Lookup<JsonObject>>> {
    const query = LOOKUP_QUERIES.get(table);
    if (query === undefined) throw new Error('Unknown definition table.');
    const lookups = new Map<BungieHash, Lookup<JsonObject>>(
      hashes.map((hash) => [hash, { status: 'missing' }]),
    );
    if (lookups.size === 0) return lookups;

    const rows = await this.reader.readAll<{ id: unknown; json: unknown }>(
      query,
      JSON.stringify([...lookups.keys()].map(toSqliteId)),
    );
    for (const row of rows) {
      const hash = fromSqliteId(row.id);
      const current = hash === null ? undefined : lookups.get(hash);
      if (hash === null || !current) continue;
      // A second row for one id means that neither can be trusted.
      const isRepeated = current.status !== 'missing';
      lookups.set(hash, isRepeated ? { status: 'malformed' } : parseDefinition(hash, row.json));
    }
    return lookups;
  }
}
