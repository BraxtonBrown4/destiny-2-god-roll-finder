import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { ManifestDatabase, ManifestDatabaseError } from '../../src/database/manifestDatabase';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

const openDatabase = jest.mocked(openDatabaseAsync);
const FIRST_NAME = "Fixture's first; --";
const WRITES = [
  'INSERT INTO manifest."Fixture""Items" VALUES (3, \'added\')',
  'UPDATE manifest."Fixture""Items" SET json = NULL',
  'DELETE FROM manifest."Fixture""Items"',
  'CREATE INDEX manifest.idx_fixture ON "Fixture""Items" (json)',
  'PRAGMA manifest.user_version = 7',
];

let root: string;
let directory: string;
let manifestUri: string;
let attachedUris: string[];
const connections = new Set<DatabaseSync>();

function onlyConnection() {
  const [connection] = connections;
  if (!connection || connections.size !== 1) throw new Error('Expected one open connection.');
  return connection;
}

// Only the Expo bridge is replaced. Every statement runs in real SQLite.
function connect(filename: string): SQLiteDatabase {
  const sqlite = new DatabaseSync(filename);
  connections.add(sqlite);
  const bridge = {
    execAsync: (sql: string) => Promise.resolve().then(() => sqlite.exec(sql)),
    getAllAsync: (sql: string, ...values: (string | number)[]) =>
      Promise.resolve().then(() => sqlite.prepare(sql).all(...values)),
    getFirstAsync: (sql: string, ...values: (string | number)[]) =>
      Promise.resolve().then(() => sqlite.prepare(sql).get(...values) ?? null),
    runAsync: (sql: string, ...values: (string | number)[]) =>
      Promise.resolve().then(() => {
        if (sql.startsWith('ATTACH')) attachedUris.push(...values.map(String));
        return sqlite.prepare(sql).run(...values);
      }),
    closeAsync: () =>
      Promise.resolve().then(() => {
        sqlite.close();
        connections.delete(sqlite);
      }),
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The test bridge implements the Expo methods and positional bindings used here with real SQLite.
  return bridge as unknown as SQLiteDatabase;
}

/** Drop the read-only options from the URI, as if the native build had ignored them. */
function connectIgnoringReadOnly(filename: string): SQLiteDatabase {
  const bridge = connect(filename);
  const run = bridge.runAsync.bind(bridge);
  bridge.runAsync = (sql: string, ...values: unknown[]) =>
    run(sql, ...values.map((value) => String(value).replace(/\?.*$/, '')));
  return bridge;
}

function createManifest(filename: string, journalMode = 'DELETE') {
  const sqlite = new DatabaseSync(join(directory, filename));
  sqlite.exec(`PRAGMA journal_mode = ${journalMode};
    CREATE VIEW fixture_view AS SELECT 1 AS id;
    CREATE TABLE "Fixture""Items" (id INTEGER PRIMARY KEY, json TEXT);`);
  const insert = sqlite.prepare('INSERT INTO "Fixture""Items" VALUES (?, ?)');
  insert.run(1, FIRST_NAME);
  insert.run(2, 'Fixture second');
  sqlite.close();
  return pathToFileURL(join(directory, filename)).href;
}

/** Every filename and its bytes, so sidecar files and content changes are both visible. */
function snapshot() {
  return readdirSync(directory)
    .sort()
    .map((name) => [name, readFileSync(join(directory, name)).toString('hex')]);
}

async function failure(operation: Promise<unknown>) {
  const error = await operation.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ManifestDatabaseError)) throw new Error('Expected a Manifest failure.');
  expect(error.cause).toBeUndefined();
  expect(error.message).not.toMatch(/file:|\/|SELECT|readonly|Fixture/);
  return error.reason;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'god-roll-manifest-'));
  // A space, percent sign, hash and question mark must survive the URI round trip.
  directory = join(root, 'space 100%25 #1?mode=rw');
  mkdirSync(directory);
  manifestUri = createManifest('manifest.content');
  attachedUris = [];
  openDatabase.mockReset();
  openDatabase.mockImplementation((filename) => Promise.resolve().then(() => connect(filename)));
});

afterEach(() => {
  for (const sqlite of connections) sqlite.close();
  connections.clear();
  rmSync(root, { recursive: true, force: true });
});

describe('read-only Manifest database', () => {
  it('reads rows with bound values through a separate in-memory connection', async () => {
    const manifest = await ManifestDatabase.open(manifestUri);
    expect(openDatabase).toHaveBeenCalledWith(':memory:', { useNewConnection: true });
    // Node's SQLite never creates an immutable file, so only this assertion covers mode=ro. The
    // SQLite in Expo does create one without it, which the native smoke checks.
    expect(attachedUris).toEqual([`${manifestUri}?mode=ro&immutable=1`]);
    expect(
      await manifest.readAll('SELECT id FROM manifest."Fixture""Items" WHERE json = ?', FIRST_NAME),
    ).toEqual([{ id: 1 }]);
    expect(
      await manifest.readAll(
        ' with ids AS (SELECT ? AS id) SELECT json FROM "Fixture""Items" JOIN ids USING (id)',
        2,
      ),
    ).toEqual([{ json: 'Fixture second' }]);
    expect(
      await manifest.readAll('SELECT id FROM "Fixture""Items" WHERE json = ?', "' OR 1=1 --"),
    ).toEqual([]);
    await manifest.close();
  });

  it.each(['DELETE', 'WAL'])(
    'leaves a file created in %s mode unchanged when writes bypass the wrapper',
    async (journalMode) => {
      const uri = createManifest('subject.content', journalMode);
      const before = snapshot();
      const manifest = await ManifestDatabase.open(uri);
      const sqlite = onlyConnection();
      expect(sqlite.prepare('PRAGMA query_only').get()).toEqual({ query_only: 1 });

      // Turn off the advisory layer to show that the file mode alone refuses the writes.
      sqlite.exec('PRAGMA query_only = OFF');
      for (const write of WRITES) {
        expect(() => sqlite.exec(write)).toThrow('attempt to write a readonly database');
      }
      expect(sqlite.prepare('PRAGMA manifest.journal_mode = WAL').get()).toEqual({
        journal_mode: 'delete',
      });
      expect(await manifest.readAll('SELECT id FROM "Fixture""Items"')).toHaveLength(2);
      expect(snapshot()).toEqual(before);
      await manifest.close();
      expect(snapshot()).toEqual(before);
    },
  );

  it('accepts only queries, so callers cannot replace or reconfigure the attachment', async () => {
    const before = snapshot();
    const manifest = await ManifestDatabase.open(manifestUri);
    for (const sql of [
      ...WRITES,
      `ATTACH DATABASE '${manifestUri}' AS other`,
      'DETACH DATABASE manifest',
      'PRAGMA query_only = OFF',
      'PRAGMA manifest.journal_mode = WAL',
      '/* comment */ DETACH DATABASE manifest',
      'WITH ids AS (SELECT 1 AS id) DELETE FROM manifest."Fixture""Items"',
      'WITH ids AS (SELECT 1 AS id) INSERT INTO temp.other SELECT id FROM ids',
      'SELECT missing FROM "Fixture""Items"',
      '',
    ]) {
      expect(await failure(manifest.readAll(sql))).toBe('query');
    }
    await manifest.readAll('SELECT 1; PRAGMA query_only = OFF');
    await manifest.readAll('SELECT 1; DETACH DATABASE manifest');
    expect(await manifest.readAll('SELECT query_only FROM pragma_query_only')).toEqual([
      { query_only: 1 },
    ]);
    expect(await manifest.readAll('SELECT id FROM manifest."Fixture""Items"')).toHaveLength(2);
    await manifest.close();
    expect(snapshot()).toEqual(before);
  });

  it('rejects missing, empty and malformed files without creating or changing any', async () => {
    writeFileSync(join(directory, 'empty.content'), '');
    writeFileSync(join(directory, 'malformed.content'), 'Synthetic text. '.repeat(100));
    const before = snapshot();
    for (const name of ['missing.content', 'empty.content', 'malformed.content']) {
      const uri = pathToFileURL(join(directory, name)).href;
      expect(await failure(ManifestDatabase.open(uri))).toBe('unavailable');
      expect(connections.size).toBe(0);
    }
    expect(snapshot()).toEqual(before);
  });

  it('rejects anything except a plain absolute file URI before opening a connection', async () => {
    for (const uri of [
      '',
      ':memory:',
      '/manifest.content',
      'manifest.content',
      'file:manifest.content',
      'file:///',
      'file://host/manifest.content',
      'FILE:///manifest.content',
      'https://example.invalid/manifest.content',
      ' file:///manifest.content',
      'file:///manifest.content?mode=rw',
      'file:///manifest.content?',
      'file:///manifest.content#fragment',
      'file:///manifest.content%00.db',
      'file:///manifest.content\0.db',
      'file:///100%.content',
      'file:///100%zz.content',
    ]) {
      expect(await failure(ManifestDatabase.open(uri))).toBe('unavailable');
    }
    expect(openDatabase).not.toHaveBeenCalled();
  });

  it('fails closed without changing the file when the attachment is writable', async () => {
    openDatabase.mockImplementation((filename) =>
      Promise.resolve(connectIgnoringReadOnly(filename)),
    );
    const before = snapshot();
    expect(await failure(ManifestDatabase.open(manifestUri))).toBe('not-read-only');
    expect(connections.size).toBe(0);
    expect(snapshot()).toEqual(before);
  });

  it('fails closed when the write probe reports a different SQLite error', async () => {
    openDatabase.mockImplementation((filename) =>
      Promise.resolve(connectIgnoringReadOnly(filename)),
    );
    // The writer's lock allows reads, so only the probe fails, with "database is locked".
    const writer = new DatabaseSync(new URL(manifestUri));
    try {
      writer.exec('BEGIN IMMEDIATE');
      expect(await failure(ManifestDatabase.open(manifestUri))).toBe('not-read-only');
      expect(connections.size).toBe(0);
    } finally {
      writer.close();
    }
  });

  it('reports a connection that cannot be opened, configured or closed after a failure', async () => {
    openDatabase.mockRejectedValueOnce(new Error('native /path'));
    expect(await failure(ManifestDatabase.open(manifestUri))).toBe('unavailable');

    openDatabase.mockImplementationOnce((filename) => {
      const bridge = connect(filename);
      bridge.execAsync = () => Promise.reject(new Error('native /path'));
      bridge.closeAsync = () => Promise.reject(new Error('native /path'));
      return Promise.resolve(bridge);
    });
    const opening = ManifestDatabase.open(manifestUri);
    expect(await failure(opening)).toBe('unavailable');
    await expect(opening).rejects.toThrow('Closing its connection failed.');
  });

  it('finishes active reads before closing, then refuses further reads', async () => {
    const manifest = await ManifestDatabase.open(manifestUri);
    const events: string[] = [];
    const succeeding = manifest
      .readAll('SELECT id FROM "Fixture""Items"')
      .then((rows) => events.push(`read ${rows.length}`));
    const failing = failure(manifest.readAll('SELECT missing')).then((reason) =>
      events.push(reason),
    );
    const closing = manifest.close().then(() => events.push('closed'));
    expect(manifest.close()).toBe(manifest.close());
    expect(await failure(manifest.readAll('SELECT 1'))).toBe('closed');
    await Promise.all([succeeding, failing, closing]);
    expect(events.at(-1)).toBe('closed');
    expect(events).toEqual(expect.arrayContaining(['read 2', 'query']));
    expect(connections.size).toBe(0);
    await expect(manifest.close()).resolves.toBeUndefined();
    expect(await failure(manifest.readAll('SELECT 1'))).toBe('closed');
  });

  it('keeps refusing reads after a failed close and lets the caller retry it', async () => {
    let bridge: SQLiteDatabase | undefined;
    openDatabase.mockImplementation((filename) => {
      bridge = connect(filename);
      return Promise.resolve(bridge);
    });
    const manifest = await ManifestDatabase.open(manifestUri);
    if (!bridge) throw new Error('Expected a connection.');
    jest.spyOn(bridge, 'closeAsync').mockRejectedValueOnce(new Error('native /path'));
    expect(await failure(manifest.close())).toBe('unavailable');
    expect(connections.size).toBe(1);
    expect(await failure(manifest.readAll('SELECT 1'))).toBe('closed');
    await manifest.close();
    expect(connections.size).toBe(0);
  });
});
