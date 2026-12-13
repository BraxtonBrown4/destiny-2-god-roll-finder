import type { SQLiteDatabase } from 'expo-sqlite';

// Select whole statements so callers cannot supply a SQL identifier.
const ENTRY_QUERIES = {
  settings: {
    read: 'SELECT entry_value AS value FROM app_settings WHERE entry_key = ?',
    write: `INSERT INTO app_settings (entry_key, entry_value) VALUES (?, ?)
      ON CONFLICT (entry_key) DO UPDATE SET entry_value = excluded.entry_value`,
  },
  transientState: {
    read: 'SELECT entry_value AS value FROM transient_state_entries WHERE entry_key = ?',
    write: `INSERT INTO transient_state_entries (entry_key, entry_value) VALUES (?, ?)
      ON CONFLICT (entry_key) DO UPDATE SET entry_value = excluded.entry_value`,
  },
} as const;

/** The allowed stores for durable preferences and disposable operation state. */
export type AppStateStore = keyof typeof ENTRY_QUERIES;

/** Metadata for the last successfully activated Manifest, with an ISO 8601 timestamp. */
export interface ManifestInstallation {
  readonly manifestVersion: string;
  readonly installedAt: string;
}

function getEntryQueries(store: AppStateStore) {
  if (!Object.hasOwn(ENTRY_QUERIES, store)) {
    throw new Error('Unknown application state store.');
  }
  return ENTRY_QUERIES[store];
}

/** Read and write owned settings and state through an initialized application connection. */
export class AppStateRepository {
  constructor(private readonly database: Pick<SQLiteDatabase, 'getFirstAsync' | 'runAsync'>) {}

  /** Read an entry, returning null when the key is absent. */
  async readEntry(store: AppStateStore, key: string): Promise<string | null> {
    const row = await this.database.getFirstAsync<{ value: string }>(
      getEntryQueries(store).read,
      key,
    );
    return row?.value ?? null;
  }

  /** Insert or replace a single entry in the selected store. */
  async writeEntry(store: AppStateStore, key: string, value: string): Promise<void> {
    await this.database.runAsync(getEntryQueries(store).write, key, value);
  }

  /** Discard operation state after recovery or completion. */
  async clearTransientState(): Promise<void> {
    await this.database.runAsync('DELETE FROM transient_state_entries');
  }

  /** Read the last recorded successful installation, if one exists. */
  getManifestInstallation(): Promise<ManifestInstallation | null> {
    return this.database.getFirstAsync<ManifestInstallation>(`
      SELECT manifest_version AS manifestVersion, installed_at AS installedAt
      FROM manifest_installations WHERE installation_id = 1
    `);
  }

  /** Record the version and timestamp after the caller successfully activates game data. */
  async recordManifestInstallation(installation: ManifestInstallation): Promise<void> {
    await this.database.runAsync(
      `INSERT INTO manifest_installations (installation_id, manifest_version, installed_at) VALUES (1, ?, ?)
      ON CONFLICT (installation_id) DO UPDATE SET
        manifest_version = excluded.manifest_version, installed_at = excluded.installed_at`,
      installation.manifestVersion,
      installation.installedAt,
    );
  }
}
