import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { migrateAppDatabase } from './appMigrations';

const APP_DATABASE_NAME = 'app-state.db';

/** Open and migrate the application database. The caller owns the returned connection. */
export async function openAppDatabase(): Promise<SQLiteDatabase> {
  const database = await openDatabaseAsync(APP_DATABASE_NAME, { useNewConnection: true });
  try {
    await database.execAsync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    await migrateAppDatabase(database);
    return database;
  } catch (error) {
    try {
      await database.closeAsync();
    } catch (closeError) {
      throw new AggregateError(
        [error, closeError],
        'Application database initialization and close failed.',
      );
    }
    throw error;
  }
}
