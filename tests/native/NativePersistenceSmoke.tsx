import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';

// Resolve from both this fixture and its copied location at src/app/index.tsx.
import { openAppDatabase } from '../../src/database/appDatabase';
import { ManifestDatabase, ManifestDatabaseError } from '../../src/database/manifestDatabase';
import { AppStateRepository } from '../../src/repositories/appStateRepository';

const databaseName = 'native-persistence-smoke.db';
const committedLabel = "fixture's committed value";
const rollbackLabel = 'rolled back';
const settingKey = 'native-smoke-setting';
const fileBytes = new Uint8Array([0, 1, 127, 128, 255]);

function persistenceFile() {
  return new File(Paths.document, 'native-persistence-smoke.bin');
}

async function verifyDatabase(database: SQLiteDatabase) {
  const committed = await database.getFirstAsync<{ label: string }>(
    'SELECT label FROM smoke_entries WHERE label = ?',
    committedLabel,
  );
  if (committed?.label !== committedLabel) {
    throw new Error('The committed row was missing or incorrect.');
  }

  const rolledBack = await database.getFirstAsync<{ label: string }>(
    'SELECT label FROM smoke_entries WHERE label = ?',
    rollbackLabel,
  );
  if (rolledBack !== null) {
    throw new Error('The rolled-back row was present.');
  }
}

async function seedFixture() {
  const database = await openDatabaseAsync(databaseName);
  try {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(
        'CREATE TABLE IF NOT EXISTS smoke_entries (label TEXT PRIMARY KEY NOT NULL); DELETE FROM smoke_entries;',
      );
      await transaction.runAsync('INSERT INTO smoke_entries (label) VALUES (?)', committedLabel);
    });

    const expectedRollback = new Error('Intentional rollback');
    try {
      await database.withExclusiveTransactionAsync(async (transaction) => {
        await transaction.runAsync('INSERT INTO smoke_entries (label) VALUES (?)', rollbackLabel);
        throw expectedRollback;
      });
      throw new Error('The transaction did not reject.');
    } catch (error) {
      if (error !== expectedRollback) throw error;
    }

    await verifyDatabase(database);
  } finally {
    await database.closeAsync();
  }

  const ownedDatabase = await openAppDatabase();
  try {
    await new AppStateRepository(ownedDatabase).writeEntry('settings', settingKey, committedLabel);
  } finally {
    await ownedDatabase.closeAsync();
  }

  const file = persistenceFile();
  file.create({ overwrite: true });
  await file.write(fileBytes);
}

async function verifyFixture() {
  const database = await openDatabaseAsync(databaseName);
  try {
    await verifyDatabase(database);
  } finally {
    await database.closeAsync();
  }

  const ownedDatabase = await openAppDatabase();
  try {
    const setting = await new AppStateRepository(ownedDatabase).readEntry('settings', settingKey);
    if (setting !== committedLabel) throw new Error('The application setting did not persist.');
  } finally {
    await ownedDatabase.closeAsync();
  }

  const actualBytes = await persistenceFile().bytes();
  if (
    actualBytes.length !== fileBytes.length ||
    actualBytes.some((byte, index) => byte !== fileBytes[index])
  ) {
    throw new Error('The persisted file contents differed from the fixture.');
  }
}

/** The filenames and a content hash, so changed bytes and SQLite sidecar files are both visible. */
function describeManifest(directory: Directory, file: File) {
  const names = directory
    .list()
    .map(({ name }) => name)
    .sort();
  const { md5 } = file;
  if (!md5) throw new Error('The Manifest fixture could not be hashed.');
  return JSON.stringify({ md5, names });
}

async function createManifest(directory: Directory, file: File) {
  const database = await openDatabaseAsync(file.name, { useNewConnection: true }, directory.uri);
  try {
    await database.execAsync(
      'CREATE TABLE smoke_definitions (id INTEGER PRIMARY KEY, label TEXT NOT NULL)',
    );
    await database.runAsync('INSERT INTO smoke_definitions VALUES (?, ?)', 1, committedLabel);
  } finally {
    await database.closeAsync();
  }
}

async function attemptManifestWrites(manifest: ManifestDatabase) {
  // Use the wrapped connection without query_only so that SQLite's file mode must refuse the writes.
  const connection = manifest['connection'];
  await connection.execAsync('PRAGMA query_only = OFF');
  for (const write of [
    "INSERT INTO manifest.smoke_definitions VALUES (2, 'added')",
    "UPDATE manifest.smoke_definitions SET label = 'changed'",
    'DELETE FROM manifest.smoke_definitions',
    'CREATE INDEX manifest.idx_smoke_definitions_label ON smoke_definitions (label)',
  ]) {
    const outcome = await connection.execAsync(write).then(() => 'The write succeeded.', String);
    if (!outcome.includes('attempt to write a readonly database')) {
      throw new Error(`Expected a read-only error for ${write} but got: ${outcome}`);
    }
  }
  // SQLite reports the unchanged mode instead of an error.
  const journal = await connection.getFirstAsync<{ journal_mode: string }>(
    'PRAGMA manifest.journal_mode = WAL',
  );
  if (journal?.journal_mode !== 'delete') throw new Error('The journal mode changed.');
}

async function checkManifest() {
  // The space checks that an escaped URI reaches the right file.
  const directory = new Directory(Paths.document, 'manifest smoke');
  if (directory.exists) directory.delete();
  directory.create();
  try {
    const file = new File(directory, 'fixture.content');
    await createManifest(directory, file);
    const before = describeManifest(directory, file);

    const manifest = await ManifestDatabase.open(file.uri);
    try {
      const readLabels = () =>
        manifest.readAll<{ label: string }>(
          'SELECT label FROM manifest.smoke_definitions WHERE id = ?',
          1,
        );
      if ((await readLabels())[0]?.label !== committedLabel) {
        throw new Error('The Manifest row was missing or incorrect.');
      }
      await attemptManifestWrites(manifest);
      if ((await readLabels())[0]?.label !== committedLabel) {
        throw new Error('The Manifest row changed.');
      }
    } finally {
      await manifest.close();
    }

    const missing = new File(directory, 'missing.content');
    const outcome: unknown = await ManifestDatabase.open(missing.uri).catch(
      (error: unknown) => error,
    );
    if (!(outcome instanceof ManifestDatabaseError) || outcome.reason !== 'unavailable') {
      throw new Error('Opening a missing Manifest did not fail as unavailable.');
    }

    const after = describeManifest(directory, file);
    if (after !== before) throw new Error(`The Manifest changed from ${before} to ${after}`);
  } finally {
    directory.delete();
  }
}

export default function NativePersistenceSmoke() {
  const [result, setResult] = useState('Choose a smoke step.');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function runStep(step: () => Promise<void>, success: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setResult('Running…');
    try {
      await step();
      setResult(success);
    } catch (error) {
      setResult(`FAIL: ${String(error)}`);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header">Native persistence smoke</Text>
      <Button
        title="1. Seed fixture"
        disabled={busy}
        onPress={async () =>
          await runStep(seedFixture, 'PASS: row committed, rollback verified, file written.')
        }
      />
      <Button
        title="2. Verify after relaunch"
        disabled={busy}
        onPress={async () =>
          await runStep(
            verifyFixture,
            'PASS: committed row and file bytes persisted; rollback stayed absent.',
          )
        }
      />
      <Button
        title="3. Check read-only Manifest"
        disabled={busy}
        onPress={async () =>
          await runStep(
            checkManifest,
            'PASS: Manifest read, writes refused, files unchanged, missing file not created.',
          )
        }
      />
      <Text accessibilityLiveRegion="polite">{result}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
});
