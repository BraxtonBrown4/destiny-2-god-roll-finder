import type { SQLiteDatabase } from 'expo-sqlite';

/** An immutable, numbered change to the application-owned schema. */
export interface AppMigration {
  readonly version: number;
  readonly sql: string;
}

const APP_MIGRATIONS: readonly AppMigration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE app_settings (
        entry_key TEXT NOT NULL PRIMARY KEY,
        entry_value TEXT NOT NULL
      );
      CREATE TABLE transient_state_entries (
        entry_key TEXT NOT NULL PRIMARY KEY,
        entry_value TEXT NOT NULL
      );
      CREATE TABLE manifest_installations (
        installation_id INTEGER PRIMARY KEY CHECK (installation_id = 1),
        manifest_version TEXT NOT NULL,
        installed_at TEXT NOT NULL
      );
    `,
  },
  {
    // A version 1 row names no file, so it cannot identify a usable Manifest. Keeping it would
    // report game data that cannot be opened. No released code wrote one.
    version: 2,
    sql: `
      DROP TABLE manifest_installations;
      CREATE TABLE manifest_installations (
        installation_id INTEGER PRIMARY KEY,
        manifest_version TEXT NOT NULL,
        file_name TEXT NOT NULL UNIQUE,
        file_bytes INTEGER NOT NULL CHECK (file_bytes > 0),
        installed_at TEXT NOT NULL,
        newer_version TEXT
      );
    `,
  },
];

/** Apply pending migrations and record their versions atomically on a dedicated connection. */
export async function migrateAppDatabase(
  database: Pick<SQLiteDatabase, 'execAsync' | 'getAllAsync' | 'runAsync'>,
  migrations = APP_MIGRATIONS,
): Promise<void> {
  if (migrations.some(({ version }, index) => version !== index + 1)) {
    throw new Error('Application migrations must be numbered consecutively starting at 1.');
  }

  // Lock before reading migration history so another opener cannot apply the same steps.
  await database.execAsync('BEGIN IMMEDIATE');
  try {
    await database.execAsync(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY CHECK (version > 0)
      );
    `);
    const applied = await database.getAllAsync<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version',
    );
    if (applied.some(({ version }, index) => version !== migrations[index]?.version)) {
      throw new Error('The application database has unsupported migration history.');
    }

    for (const migration of migrations.slice(applied.length)) {
      await database.execAsync(migration.sql);
      await database.runAsync(
        'INSERT INTO schema_migrations (version) VALUES (?)',
        migration.version,
      );
    }
    await database.execAsync('COMMIT');
  } catch (error) {
    try {
      await database.execAsync('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'Application migration and rollback failed.',
      );
    }
    throw error;
  }
}
