import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { DEFINITION_TABLES } from '../../../src/constants/manifestSchema';
import { ManifestDatabase } from '../../../src/database/manifestDatabase';
import { toSqliteId } from '../../../src/utils/bungieHash';
import type { FixtureRow } from './definitionBuilders';

/** Increase when a change to the rows or expected results could change what a test proves. */
export const FIXTURE_VERSION = 1;

/** How the `json` column is stored. The real storage class is unverified, so tests cover both. */
export type JsonStorage = 'text' | 'blob';

export interface ManifestFixture {
  readonly manifest: ManifestDatabase;
  readonly uri: string;
  /** Close the database and delete its temporary folder. */
  dispose(): Promise<void>;
}

function writeDatabase(path: string, rows: readonly FixtureRow[], storage: JsonStorage) {
  const sqlite = new DatabaseSync(path);
  try {
    sqlite.exec(`PRAGMA user_version = ${FIXTURE_VERSION}; BEGIN`);
    for (const table of DEFINITION_TABLES) {
      sqlite.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY NOT NULL, json BLOB)`);
    }
    for (const { table, hash, content } of rows) {
      const json = content !== null && storage === 'blob' ? Buffer.from(content) : content;
      sqlite.prepare(`INSERT INTO ${table} VALUES (?, ?)`).run(toSqliteId(hash), json);
    }
    sqlite.exec('COMMIT');
  } finally {
    sqlite.close();
  }
}

/**
 * Build a synthetic Manifest in a new temporary folder and open it through ManifestDatabase. The
 * test file must replace `expo-sqlite` with `nodeSqlite`.
 */
export async function openManifestFixture(
  rows: readonly FixtureRow[],
  storage: JsonStorage = 'blob',
): Promise<ManifestFixture> {
  const directory = mkdtempSync(join(tmpdir(), 'god-roll-fixture-'));
  const removeDirectory = () => rmSync(directory, { recursive: true, force: true });
  try {
    const path = join(directory, 'manifest.content');
    writeDatabase(path, rows, storage);
    const uri = pathToFileURL(path).href;
    const manifest = await ManifestDatabase.open(uri);
    return {
      manifest,
      uri,
      dispose: async () => {
        try {
          await manifest.close();
        } finally {
          removeDirectory();
        }
      },
    };
  } catch (error) {
    removeDirectory();
    throw error;
  }
}
