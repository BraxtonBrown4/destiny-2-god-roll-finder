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

/** One activated Manifest file. The newest installation is the active one. */
export interface ManifestInstallation {
  readonly installationId: number;
  readonly manifestVersion: string;
  /** The filename only, because the app's documents directory can move between launches. */
  readonly fileName: string;
  readonly fileBytes: number;
  /** An ISO 8601 timestamp. */
  readonly installedAt: string;
  /** A different version known to be available, or null when none is known. */
  readonly newerVersion: string | null;
}

/** The fields supplied when a Manifest is activated. */
export type NewManifestInstallation = Omit<ManifestInstallation, 'installationId' | 'newerVersion'>;

function getEntryQueries(store: AppStateStore) {
  if (!Object.hasOwn(ENTRY_QUERIES, store)) {
    throw new Error('Unknown application state store.');
  }
  return ENTRY_QUERIES[store];
}

/** Read and write owned settings and state through an initialized application connection. */
export class AppStateRepository {
  constructor(
    private readonly database: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>,
  ) {}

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

  /** List every recorded installation, newest first. */
  listManifestInstallations(): Promise<ManifestInstallation[]> {
    return this.database.getAllAsync<ManifestInstallation>(`
      SELECT installation_id AS installationId, manifest_version AS manifestVersion,
        file_name AS fileName, file_bytes AS fileBytes, installed_at AS installedAt,
        newer_version AS newerVersion
      FROM manifest_installations ORDER BY installation_id DESC
    `);
  }

  /** Activate a Manifest file by recording it. One statement keeps the change atomic. */
  async addManifestInstallation(
    installation: NewManifestInstallation,
  ): Promise<ManifestInstallation> {
    const { lastInsertRowId } = await this.database.runAsync(
      `INSERT INTO manifest_installations (manifest_version, file_name, file_bytes, installed_at)
      VALUES (?, ?, ?, ?)`,
      installation.manifestVersion,
      installation.fileName,
      installation.fileBytes,
      installation.installedAt,
    );
    return { ...installation, installationId: lastInsertRowId, newerVersion: null };
  }

  /** Remember that a newer version exists, or clear it with null. */
  async setNewerManifestVersion(installationId: number, version: string | null): Promise<void> {
    await this.database.runAsync(
      'UPDATE manifest_installations SET newer_version = ? WHERE installation_id = ?',
      version,
      installationId,
    );
  }

  /** Forget one installation. The caller removes its file. */
  async deleteManifestInstallation(installationId: number): Promise<void> {
    await this.database.runAsync(
      'DELETE FROM manifest_installations WHERE installation_id = ?',
      installationId,
    );
  }
}
