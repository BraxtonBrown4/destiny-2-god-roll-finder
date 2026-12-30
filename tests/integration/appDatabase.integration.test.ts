import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { openAppDatabase } from '../../src/database/appDatabase';
import { migrateAppDatabase } from '../../src/database/appMigrations';
import { AppStateRepository } from '../../src/repositories/appStateRepository';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const openDatabase = jest.mocked(openDatabaseAsync);
const FIRST_INSTALLATION = {
  manifestVersion: 'version-1',
  fileName: 'manifest-1-0.db',
  fileBytes: 4096,
  installedAt: '2026-12-13T00:00:00Z',
};
const SECOND_INSTALLATION = {
  manifestVersion: "version-'2",
  fileName: 'manifest-2-0.db',
  fileBytes: 8192,
  installedAt: '2026-12-14T00:00:00Z',
};
// The schema that version 1 of the app database shipped with. Do not update it.
const SHIPPED_VERSION_1 = {
  version: 1,
  sql: `
    CREATE TABLE app_settings (entry_key TEXT NOT NULL PRIMARY KEY, entry_value TEXT NOT NULL);
    CREATE TABLE transient_state_entries (
      entry_key TEXT NOT NULL PRIMARY KEY, entry_value TEXT NOT NULL
    );
    CREATE TABLE manifest_installations (
      installation_id INTEGER PRIMARY KEY CHECK (installation_id = 1),
      manifest_version TEXT NOT NULL,
      installed_at TEXT NOT NULL
    );
  `,
};

let directory: string;
const connections = new Set<DatabaseSync>();

function connect(filename: string): SQLiteDatabase {
  const sqlite = new DatabaseSync(join(directory, filename), {
    enableForeignKeyConstraints: false,
  });
  connections.add(sqlite);
  const bridge = {
    execAsync(sql: string) {
      return Promise.resolve().then(() => sqlite.exec(sql));
    },
    getAllAsync(sql: string, ...params: (string | number)[]) {
      return Promise.resolve().then(() => sqlite.prepare(sql).all(...params));
    },
    getFirstAsync(sql: string, ...params: (string | number)[]) {
      return Promise.resolve().then(() => sqlite.prepare(sql).get(...params) ?? null);
    },
    runAsync(sql: string, ...params: (string | number)[]) {
      return Promise.resolve().then(() => {
        const { changes, lastInsertRowid } = sqlite.prepare(sql).run(...params);
        return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
      });
    },
    closeAsync() {
      return Promise.resolve().then(() => {
        sqlite.close();
        connections.delete(sqlite);
      });
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The test bridge implements the Expo methods and positional bindings used here with real SQLite.
  return bridge as SQLiteDatabase;
}

async function getVersions(database: Pick<SQLiteDatabase, 'getAllAsync'>) {
  return (
    await database.getAllAsync<{ version: number }>(
      'SELECT version FROM schema_migrations ORDER BY version',
    )
  ).map(({ version }) => version);
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'god-roll-sqlite-'));
  openDatabase.mockReset();
  openDatabase.mockImplementation((filename) => Promise.resolve().then(() => connect(filename)));
});

afterEach(() => {
  for (const sqlite of connections) sqlite.close();
  connections.clear();
  rmSync(directory, { recursive: true, force: true });
});

describe('application SQLite database', () => {
  it('initializes the file and reopens without reapplying migrations', async () => {
    const database = await openAppDatabase();
    expect(openDatabase).toHaveBeenCalledWith('app-state.db', { useNewConnection: true });
    expect(await database.getFirstAsync('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 });
    expect(await database.getFirstAsync('PRAGMA busy_timeout')).toEqual({ timeout: 5000 });
    expect(await getVersions(database)).toEqual([1, 2]);

    const repository = new AppStateRepository(database);
    expect(await repository.listManifestInstallations()).toEqual([]);
    await repository.writeEntry('settings', 'display', 'large');
    const added = await repository.addManifestInstallation(FIRST_INSTALLATION);
    expect(added).toEqual({ ...FIRST_INSTALLATION, installationId: 1, newerVersion: null });
    await database.closeAsync();

    const reopened = await openAppDatabase();
    const reopenedRepository = new AppStateRepository(reopened);
    expect(await getVersions(reopened)).toEqual([1, 2]);
    expect(await reopenedRepository.readEntry('settings', 'display')).toBe('large');
    expect(await reopenedRepository.listManifestInstallations()).toEqual([added]);
  });

  it('upgrades version 1, dropping the installation without a file and keeping everything else', async () => {
    const database = connect('app-state.db');
    await migrateAppDatabase(database, [SHIPPED_VERSION_1]);
    const repository = new AppStateRepository(database);
    await repository.writeEntry('settings', 'display', 'large');
    await repository.writeEntry('transientState', 'download', 'in progress');
    await database.runAsync(
      "INSERT INTO manifest_installations VALUES (1, 'version-0', '2026-12-12T00:00:00Z')",
    );

    // Fail after the new schema is in place but before the migration is recorded.
    const run = database.runAsync.bind(database);
    database.runAsync = () => Promise.reject(new Error('interrupted'));
    await expect(migrateAppDatabase(database)).rejects.toThrow('interrupted');
    database.runAsync = run;
    expect(await getVersions(database)).toEqual([1]);
    expect(await database.getAllAsync('SELECT * FROM manifest_installations')).toEqual([
      { installation_id: 1, manifest_version: 'version-0', installed_at: '2026-12-12T00:00:00Z' },
    ]);
    await database.closeAsync();

    const upgraded = await openAppDatabase();
    const upgradedRepository = new AppStateRepository(upgraded);
    expect(await getVersions(upgraded)).toEqual([1, 2]);
    expect(await upgradedRepository.listManifestInstallations()).toEqual([]);
    expect(await upgradedRepository.readEntry('settings', 'display')).toBe('large');
    expect(await upgradedRepository.readEntry('transientState', 'download')).toBe('in progress');
    const columns = await upgraded.getAllAsync<{ name: string }>(
      "SELECT name FROM pragma_table_info('manifest_installations') ORDER BY cid",
    );
    expect(columns.map(({ name }) => name)).toEqual([
      'installation_id',
      'manifest_version',
      'file_name',
      'file_bytes',
      'installed_at',
      'newer_version',
    ]);
  });

  it('keeps installation history newest first and changes only the selected row', async () => {
    const repository = new AppStateRepository(await openAppDatabase());
    const first = await repository.addManifestInstallation(FIRST_INSTALLATION);
    await repository.setNewerManifestVersion(first.installationId, "version-'2");
    const second = await repository.addManifestInstallation(SECOND_INSTALLATION);
    const outdated = { ...first, newerVersion: "version-'2" };
    expect(await repository.listManifestInstallations()).toEqual([second, outdated]);

    // The same version can be installed again, but two rows can never share a file.
    await expect(repository.addManifestInstallation(SECOND_INSTALLATION)).rejects.toThrow('UNIQUE');
    const repaired = await repository.addManifestInstallation({
      ...SECOND_INSTALLATION,
      fileName: 'manifest-3-0.db',
    });
    await repository.setNewerManifestVersion(first.installationId, null);
    await repository.deleteManifestInstallation(second.installationId);
    expect(await repository.listManifestInstallations()).toEqual([repaired, first]);
  });

  it('rolls back schema changes, data changes and migration records, then retries the upgrade', async () => {
    const database = connect('upgrade.db');
    const repository = new AppStateRepository(database);
    await migrateAppDatabase(database, [
      {
        version: 1,
        sql: 'CREATE TABLE app_settings (entry_key TEXT NOT NULL PRIMARY KEY, entry_value TEXT NOT NULL);',
      },
    ]);
    await repository.writeEntry('settings', 'display', 'large');

    const migrations = [
      { version: 1, sql: 'This migration was already applied.' },
      { version: 2, sql: 'ALTER TABLE app_settings ADD COLUMN updated_at TEXT;' },
      {
        version: 3,
        sql: "DELETE FROM app_settings; INSERT INTO missing_table VALUES ('failure');",
      },
    ];
    await expect(migrateAppDatabase(database, migrations)).rejects.toThrow('no such table');
    await database.closeAsync();

    const reopened = connect('upgrade.db');
    expect(await getVersions(reopened)).toEqual([1]);
    expect(
      await reopened.getFirstAsync(
        "SELECT name FROM pragma_table_info('app_settings') WHERE name = 'updated_at'",
      ),
    ).toBeNull();
    expect(await new AppStateRepository(reopened).readEntry('settings', 'display')).toBe('large');
    await expect(migrateAppDatabase(reopened, migrations.slice(0, 2))).resolves.toBeUndefined();
    expect(await getVersions(reopened)).toEqual([1, 2]);
    expect(
      await reopened.getFirstAsync(
        'SELECT updated_at FROM app_settings WHERE entry_key = ?',
        'display',
      ),
    ).toEqual({ updated_at: null });
    expect(await new AppStateRepository(reopened).readEntry('settings', 'display')).toBe('large');
  });

  it('takes a write lock before migrating and can retry after another writer releases it', async () => {
    const writer = connect('locked.db');
    const opener = connect('locked.db');
    await writer.execAsync('BEGIN IMMEDIATE');
    await expect(migrateAppDatabase(opener)).rejects.toThrow('database is locked');
    await writer.execAsync('ROLLBACK');
    await migrateAppDatabase(opener);
    expect(await getVersions(opener)).toEqual([1, 2]);
  });

  it('rejects invalid migration sequences before touching the database', async () => {
    const database = connect('invalid.db');
    await expect(migrateAppDatabase(database, [{ version: 2, sql: '' }])).rejects.toThrow(
      'consecutively',
    );
    expect(await database.getAllAsync('SELECT name FROM sqlite_schema')).toEqual([]);
  });

  it('rejects a newer schema, closes the failed connection and preserves its contents', async () => {
    const database = await openAppDatabase();
    await new AppStateRepository(database).writeEntry('settings', 'display', 'large');
    await database.runAsync('INSERT INTO schema_migrations (version) VALUES (?)', 3);
    await database.closeAsync();

    await expect(openAppDatabase()).rejects.toThrow('unsupported migration history');
    expect(connections.size).toBe(0);
    const reopened = connect('app-state.db');
    expect(await getVersions(reopened)).toEqual([1, 2, 3]);
    expect(await new AppStateRepository(reopened).readEntry('settings', 'display')).toBe('large');
  });

  it('binds entry values and keys and rejects identifiers outside the store allowlist', async () => {
    const repository = new AppStateRepository(await openAppDatabase());
    const key = "key' OR 1=1 --";
    const value = "owner's data; --";
    await repository.writeEntry('settings', key, value);
    await repository.writeEntry('transientState', key, 'step 1');
    await repository.writeEntry('transientState', key, 'step 2');
    expect(await repository.readEntry('settings', key)).toBe(value);
    expect(await repository.readEntry('settings', 'key')).toBeNull();
    expect(await repository.readEntry('transientState', key)).toBe('step 2');

    for (const store of ['schema_migrations', 'app_settings; --', 'constructor']) {
      await expect(
        // @ts-expect-error -- Exercise invalid identifiers from untyped callers.
        repository.readEntry(store, key),
      ).rejects.toThrow('Unknown application state store');
      await expect(
        // @ts-expect-error -- Exercise invalid identifiers from untyped callers.
        repository.writeEntry(store, key, value),
      ).rejects.toThrow('Unknown application state store');
    }
    expect(await repository.readEntry('settings', key)).toBe(value);
  });

  it('retains settings when a separate game data file is replaced and operation state is cleared', async () => {
    const database = await openAppDatabase();
    const repository = new AppStateRepository(database);
    await repository.writeEntry('settings', 'display', 'large');
    await repository.writeEntry('transientState', 'download', 'in progress');
    await repository.addManifestInstallation(FIRST_INSTALLATION);

    const firstManifest = connect('manifest.db');
    await firstManifest.execAsync('CREATE TABLE fixture_game_records (id INTEGER PRIMARY KEY);');
    await firstManifest.closeAsync();
    rmSync(join(directory, 'manifest.db'));
    const secondManifest = connect('manifest.db');
    await secondManifest.execAsync('CREATE TABLE fixture_game_records (id INTEGER PRIMARY KEY);');
    await secondManifest.runAsync('INSERT INTO fixture_game_records (id) VALUES (?)', 2);
    await secondManifest.closeAsync();
    const manifestBytes = readFileSync(join(directory, 'manifest.db'));

    await repository.addManifestInstallation(SECOND_INSTALLATION);
    await repository.clearTransientState();
    await database.closeAsync();
    const reopened = await openAppDatabase();
    const reopenedRepository = new AppStateRepository(reopened);
    expect((await reopenedRepository.listManifestInstallations())[0]).toMatchObject(
      SECOND_INSTALLATION,
    );
    expect(await reopenedRepository.readEntry('settings', 'display')).toBe('large');
    expect(await reopenedRepository.readEntry('transientState', 'download')).toBeNull();
    expect(await getVersions(reopened)).toEqual([1, 2]);
    expect(readFileSync(join(directory, 'manifest.db'))).toEqual(manifestBytes);
  });
});
