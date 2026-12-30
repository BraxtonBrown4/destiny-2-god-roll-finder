import type { ManifestReader } from '../database/manifestDatabase';

// Unverified: these names come from general knowledge of Bungie's Manifest. Confirm them privately
// against a real file before relying on them, because a wrong name rejects every Manifest.
const ITEM_TABLE = 'DestinyInventoryItemDefinition';
const REQUIRED_TABLES = [
  ITEM_TABLE,
  'DestinyPlugSetDefinition',
  'DestinySocketTypeDefinition',
  'DestinySocketCategoryDefinition',
  'DestinyStatDefinition',
  'DestinyStatGroupDefinition',
  'DestinyDamageTypeDefinition',
  'DestinySandboxPerkDefinition',
] as const;

/** Checks that a Manifest file is intact and has the structure the app reads. */
export class ManifestSchemaRepository {
  constructor(private readonly manifest: ManifestReader) {}

  /** Return false when any check fails or cannot be completed. */
  async isValid(): Promise<boolean> {
    try {
      return (await this.isIntact()) && (await this.hasRequiredTables()) && (await this.hasItems());
    } catch {
      // SQLite reports some corruption as a failed query instead of a quick_check result.
      return false;
    }
  }

  private async isIntact(): Promise<boolean> {
    // Without a schema argument this covers every attached database, including the Manifest.
    const rows = await this.manifest.readAll<{ quick_check: unknown }>(
      'SELECT quick_check FROM pragma_quick_check',
    );
    return rows.length === 1 && rows[0]?.quick_check === 'ok';
  }

  private async hasRequiredTables(): Promise<boolean> {
    const tables = await this.manifest.readAll(
      `SELECT required.value
       FROM json_each(?) AS required
       JOIN manifest.sqlite_schema AS definition
         ON definition.type = 'table' AND definition.name = required.value
       JOIN pragma_table_info(definition.name, 'manifest') AS info
         ON info.name IN ('id', 'json')
       GROUP BY required.value
       HAVING count(*) = 2`,
      JSON.stringify(REQUIRED_TABLES),
    );
    return tables.length === REQUIRED_TABLES.length;
  }

  private async hasItems(): Promise<boolean> {
    const items = await this.manifest.readAll(`SELECT 1 FROM manifest.${ITEM_TABLE} LIMIT 1`);
    return items.length === 1;
  }
}
