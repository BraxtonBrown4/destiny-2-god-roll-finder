import { File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';

// Resolve from both this fixture and its copied location at src/app/index.tsx.
import { openAppDatabase } from '../../src/database/appDatabase';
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
      <Text accessibilityLiveRegion="polite">{result}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
});
