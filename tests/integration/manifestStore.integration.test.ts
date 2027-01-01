import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { zipSync } from 'fflate';
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { openAppDatabase } from '../../src/database/appDatabase';
import { AppStateRepository } from '../../src/repositories/appStateRepository';
import { ManifestExtractor } from '../../src/services/manifestExtractor';
import { ManifestStore, type ManifestArchive } from '../../src/services/manifestStore';

interface Fault {
  /** The 1-based native operation to interrupt, or the start of its name. */
  readonly at: number | string;
  /** Whether the operation takes effect before the error. */
  readonly when: 'before' | 'after';
  /** Whether every later operation fails too, as if the process had ended. */
  readonly isCrash: boolean;
}

// Only the native bridges are replaced. They use real files and real SQLite, and every operation
// that can fail passes through step() so that a test can interrupt it.
const mockNative = {
  root: '',
  steps: [] as string[],
  faults: [] as Fault[],
  isDead: false,
  availableDiskSpace: 0,
  openFiles: new Set<number>(),
  step<T>(name: string, action: () => T): T {
    if (this.isDead) throw new Error('The process has ended.');
    this.steps.push(name);
    const index = this.faults.findIndex(({ at }) =>
      typeof at === 'number' ? at === this.steps.length : name.startsWith(at),
    );
    const fault = this.faults[index];
    if (!fault) return action();
    this.faults.splice(index, 1);
    this.isDead = fault.isCrash;
    try {
      if (fault.when === 'after') action();
    } catch {
      // The interruption also hides an error that the operation would have reported.
    }
    throw new Error(`Interrupted: ${name}`);
  },
};

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-file-system', () => {
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const url = jest.requireActual<typeof import('node:url')>('node:url');

  class Entry {
    readonly path: string;
    constructor(...parts: (string | Entry)[]) {
      const [first, ...rest] = parts.map((part) => (typeof part === 'string' ? part : part.path));
      const base = first?.startsWith('file:') ? url.fileURLToPath(first) : (first ?? '');
      this.path = path.join(base, ...rest);
    }
    get uri() {
      return url.pathToFileURL(this.path).href;
    }
    get name() {
      return path.basename(this.path);
    }
    get stats() {
      return fs.statSync(this.path, { throwIfNoEntry: false });
    }
    delete() {
      mockNative.step(`delete ${this.name}`, () => fs.rmSync(this.path));
    }
  }
  class File extends Entry {
    get exists() {
      return this.stats?.isFile() ?? false;
    }
    get size() {
      return this.stats?.size ?? 0;
    }
    create() {
      mockNative.step(`create ${this.name}`, () => fs.writeFileSync(this.path, '', { flag: 'wx' }));
    }
    open(mode: string) {
      return mockNative.step(`open ${this.name}`, () => {
        const descriptor = fs.openSync(this.path, mode);
        mockNative.openFiles.add(descriptor);
        return new Handle(descriptor, this.name);
      });
    }
  }
  class Handle {
    offset = 0;
    constructor(
      readonly descriptor: number,
      readonly name: string,
    ) {}
    get size() {
      return fs.fstatSync(this.descriptor).size;
    }
    async readBytes(length: number) {
      await Promise.resolve();
      return mockNative.step(`read ${this.name}`, () => {
        const bytes = new Uint8Array(length);
        const count = fs.readSync(this.descriptor, bytes, 0, length, this.offset);
        this.offset += count;
        return bytes.slice(0, count);
      });
    }
    async writeBytes(bytes: Uint8Array) {
      await Promise.resolve();
      mockNative.step(`write ${this.name}`, () => {
        this.offset += fs.writeSync(this.descriptor, bytes, 0, bytes.length, this.offset);
      });
    }
    close() {
      mockNative.step(`close ${this.name}`, () => {
        fs.closeSync(this.descriptor);
        mockNative.openFiles.delete(this.descriptor);
      });
    }
  }
  class Directory extends Entry {
    get exists() {
      return this.stats?.isDirectory() ?? false;
    }
    create() {
      mockNative.step(`create ${this.name}`, () => fs.mkdirSync(this.path, { recursive: true }));
    }
    list() {
      return mockNative.step(`list ${this.name}`, () =>
        fs
          .readdirSync(this.path, { withFileTypes: true })
          .map((entry) => new (entry.isDirectory() ? Directory : File)(this, entry.name)),
      );
    }
  }
  return {
    File,
    FileMode: { ReadOnly: 'r', WriteOnly: 'r+' },
    Directory,
    Paths: {
      get availableDiskSpace() {
        return mockNative.availableDiskSpace;
      },
      info: (uri: string) => ({ exists: fs.existsSync(url.fileURLToPath(uri)) }),
      get document() {
        return new Directory(mockNative.root, 'Documents');
      },
      get cache() {
        return new Directory(mockNative.root, 'Caches');
      },
    },
  };
});

const TABLES = [
  'InventoryItem',
  'PlugSet',
  'SocketType',
  'SocketCategory',
  'Stat',
  'StatGroup',
  'DamageType',
  'SandboxPerk',
].map((name) => `Destiny${name}Definition`);
const ITEM_QUERY = `SELECT json FROM ${TABLES[0]} WHERE id = ?`;
const FOREIGN_FILES = [
  'Documents/manifests/manifest-1-1.db-journal',
  'Documents/manifests/notes.txt',
  'Documents/manifest-1-1.db',
  'Caches/manifest-1-1.db',
  'Caches/other.content',
];

const connections = new Set<DatabaseSync>();
const roots: string[] = [];
let archiveNumber = 0;

// A deterministic sequence that deflate cannot shrink.
const FILLER = new Uint8Array(40_000);
for (let i = 0, state = 35; i < FILLER.length; i++) {
  state = Math.imul(state, 1664525) + 1013904223;
  FILLER[i] = state >>> 24;
}

const inRoot = (...parts: string[]) => join(mockNative.root, ...parts);
const databaseFiles = () =>
  readdirSync(inRoot('Documents/manifests')).filter((name) => /^manifest-\d+-\d+\.db$/.test(name));

function connect(filename: string): SQLiteDatabase {
  const sqlite = new DatabaseSync(
    filename === ':memory:' ? filename : inRoot('Documents', filename),
  );
  // Tests end processes, not the power supply, so waiting for the disk only slows them.
  sqlite.exec('PRAGMA synchronous = OFF');
  connections.add(sqlite);
  const run = <T>(name: string, sql: string, action: () => T) =>
    Promise.resolve().then(() =>
      mockNative.step(`${name} ${sql.trim().replace(/\s+/g, ' ')}`, action),
    );
  type Values = (string | number)[];
  const bridge = {
    execAsync: (sql: string) => run('exec', sql, () => sqlite.exec(sql)),
    getAllAsync: (sql: string, ...values: Values) =>
      run('query', sql, () => sqlite.prepare(sql).all(...values)),
    getFirstAsync: (sql: string, ...values: Values) =>
      run('query', sql, () => sqlite.prepare(sql).get(...values) ?? null),
    runAsync: (sql: string, ...values: Values) =>
      run('run', sql, () => {
        const { changes, lastInsertRowid } = sqlite.prepare(sql).run(...values);
        return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
      }),
    closeAsync: () =>
      run('close', filename, () => {
        sqlite.close();
        connections.delete(sqlite);
      }),
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The test bridge implements the Expo methods and positional bindings used here with real SQLite.
  return bridge as unknown as SQLiteDatabase;
}

/** Build a synthetic Manifest. The filler does not compress, so its archive needs several chunks. */
function createDatabase(version: string, sql = '') {
  const path = inRoot('fixture.db');
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA synchronous = OFF');
  sqlite.exec(
    TABLES.map((name) => `CREATE TABLE ${name} (id INTEGER PRIMARY KEY, json BLOB);`).join(''),
  );
  sqlite.prepare(`INSERT INTO ${TABLES[0]} VALUES (1, ?), (2, ?)`).run(version, FILLER);
  sqlite.exec(sql);
  sqlite.close();
  const bytes = readFileSync(path);
  rmSync(path);
  return bytes;
}

/** Stage a file as the downloader would. */
function stageFile(version: string, bytes: Uint8Array): ManifestArchive & { path: string } {
  const path = inRoot(`Caches/manifest-1-${archiveNumber++}.content`);
  writeFileSync(path, bytes);
  const discard = () => {
    try {
      mockNative.step('discard', () => rmSync(path));
      return true;
    } catch {
      return false;
    }
  };
  return { path, uri: pathToFileURL(path).href, version, discard };
}

/** Stage a real ZIP archive that contains the given file, or a synthetic Manifest. */
const stage = (version: string, content: Uint8Array = createDatabase(version)) =>
  stageFile(version, zipSync({ 'fixture.content': content }));

const extractor = new ManifestExtractor();
const log = jest.fn();
const ignoreProgress = () => {};

async function launch() {
  const appState = new AppStateRepository(await openAppDatabase());
  return { appState, store: new ManifestStore({ appState, extractor, logger: { log } }) };
}

/** End the process: its connections disappear and only the files remain. */
function terminate() {
  for (const sqlite of connections) sqlite.close();
  connections.clear();
  for (const descriptor of mockNative.openFiles) closeSync(descriptor);
  mockNative.openFiles.clear();
  mockNative.isDead = false;
  mockNative.faults = [];
  mockNative.steps = [];
}

async function relaunch() {
  terminate();
  const app = await launch();
  return { ...app, installation: await app.store.recover() };
}

async function readItem(store: ManifestStore) {
  return (await store.readAll<{ json: string }>(ITEM_QUERY, 1))[0]?.json;
}

function createRoot() {
  mockNative.root = mkdtempSync(join(tmpdir(), 'god-roll-store-'));
  roots.push(mockNative.root);
  mkdirSync(inRoot('Documents/manifests/manifest-1-2.db'), { recursive: true });
  mkdirSync(inRoot('Caches'));
  for (const name of FOREIGN_FILES) writeFileSync(inRoot(name), name);
}

function expectForeignFilesUntouched() {
  for (const name of FOREIGN_FILES) expect(readFileSync(inRoot(name), 'utf8')).toBe(name);
  // A directory with a matching name is not one of the store's files either.
  expect(existsSync(inRoot('Documents/manifests/manifest-1-2.db'))).toBe(true);
}

/** Every database file, excluding the foreign directory whose name also matches. */
const ownedFiles = () => databaseFiles().filter((name) => name !== 'manifest-1-2.db');
const leftoverArchives = () =>
  readdirSync(inRoot('Caches')).filter((name) => /^manifest-\d+-\d+\.content$/.test(name));

/** Install a version, end the process and open the app again. */
async function installAndRelaunch(version: string) {
  const { store } = await launch();
  await store.recover();
  expect(await store.install(stage(version), ignoreProgress)).toMatchObject({
    status: 'installed',
  });
  return relaunch();
}

beforeEach(() => {
  createRoot();
  mockNative.availableDiskSpace = 2 ** 40;
  log.mockClear();
  jest
    .mocked(openDatabaseAsync)
    .mockReset()
    .mockImplementation((filename) =>
      Promise.resolve().then(() => mockNative.step(`open ${filename}`, () => connect(filename))),
    );
});

afterEach(() => {
  terminate();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('Manifest store', () => {
  it('installs, serves and recovers the first Manifest', async () => {
    const { store } = await launch();
    expect(await store.recover()).toBeNull();
    await expect(store.readAll('SELECT 1')).rejects.toMatchObject({ reason: 'unavailable' });

    const bytes = createDatabase('version-1');
    const archive = stage('version-1', bytes);
    const progress = jest.fn();
    const startedAt = Date.now();
    const result = await store.install(archive, progress);
    if (result.status !== 'installed') throw new Error('Expected an installation.');
    const { installation } = result;
    expect(installation).toMatchObject({
      manifestVersion: 'version-1',
      fileBytes: bytes.length,
      newerVersion: null,
    });
    expect(Date.parse(installation.installedAt)).toBeGreaterThanOrEqual(startedAt);
    expect(progress).toHaveBeenLastCalledWith({
      completedBytes: bytes.length,
      totalBytes: bytes.length,
    });
    expect(await readItem(store)).toBe('version-1');
    expect(ownedFiles()).toEqual([installation.fileName]);
    expect(readFileSync(inRoot('Documents/manifests', installation.fileName))).toEqual(bytes);
    expect(leftoverArchives()).toEqual([]);

    const next = await relaunch();
    expect(next.installation).toEqual(installation);
    expect(await readItem(next.store)).toBe('version-1');
    expectForeignFilesUntouched();
  });

  it('keeps the previous file until the new one opens on the next launch', async () => {
    const { store, installation: first } = await installAndRelaunch('version-1');
    const second = await store.install(stage('version-2'), ignoreProgress);
    if (second.status !== 'installed') throw new Error('Expected an installation.');
    expect(await readItem(store)).toBe('version-2');
    expect(ownedFiles()).toEqual([first?.fileName, second.installation.fileName]);

    const next = await relaunch();
    expect(next.installation).toEqual(second.installation);
    expect(ownedFiles()).toEqual([second.installation.fileName]);
    expect(await next.appState.listManifestInstallations()).toEqual([second.installation]);
  });

  it('keeps the file that survived a launch when one session updates twice', async () => {
    const { store, appState, installation: first } = await installAndRelaunch('version-1');
    await store.install(stage('version-2'), ignoreProgress);
    // The same version can be installed again, for example to repair it.
    const last = await store.install(stage('version-2'), ignoreProgress);
    if (last.status !== 'installed') throw new Error('Expected an installation.');
    expect(await appState.listManifestInstallations()).toEqual([last.installation, first]);
    expect(ownedFiles()).toEqual([first?.fileName, last.installation.fileName]);
    expect((await relaunch()).installation).toEqual(last.installation);
  });

  it.each([
    {
      problem: 'corrupt',
      reason: 'invalid',
      failure: 'malformed',
      stageProblem: () => {
        const archive = stage('version-2');
        const bytes = readFileSync(archive.path);
        bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 1;
        writeFileSync(archive.path, bytes);
        return archive;
      },
    },
    {
      problem: 'truncated',
      reason: 'invalid',
      failure: 'malformed',
      stageProblem: () => {
        const archive = stage('version-2');
        writeFileSync(archive.path, readFileSync(archive.path).subarray(0, -1));
        return archive;
      },
    },
    {
      problem: 'not an archive',
      reason: 'invalid',
      failure: 'malformed',
      stageProblem: () => stageFile('version-2', createDatabase('version-2')),
    },
    {
      problem: 'larger than the free space',
      reason: 'storage',
      failure: 'storage',
      stageProblem: () => {
        mockNative.availableDiskSpace = 1;
        return stage('version-2');
      },
    },
  ])(
    'keeps the old version when the new archive is $problem',
    async ({ reason, failure, stageProblem }) => {
      const { store, installation } = await installAndRelaunch('version-1');
      const archive = stageProblem();
      expect(await store.install(archive, ignoreProgress)).toEqual({ status: 'failed', reason });
      expect(log.mock.calls).toEqual([['error', 'manifest.process', failure]]);
      expect(await readItem(store)).toBe('version-1');
      expect(ownedFiles()).toEqual([installation?.fileName]);
      expect(existsSync(archive.path)).toBe(false);
      expect((await relaunch()).installation).toEqual(installation);
    },
  );

  it('treats an extractor that rejects as a storage failure', async () => {
    const { store, installation } = await installAndRelaunch('version-1');
    const spy = jest.spyOn(extractor, 'extract').mockRejectedValueOnce(new Error('private'));
    expect(await store.install(stage('version-2'), ignoreProgress)).toEqual({
      status: 'failed',
      reason: 'storage',
    });
    spy.mockRestore();
    expect(await readItem(store)).toBe('version-1');
    expect(ownedFiles()).toEqual([installation?.fileName]);
  });

  it.each([
    { problem: 'is not a database', content: () => Buffer.from('Synthetic text. '.repeat(500)) },
    {
      problem: 'lacks a required table',
      content: () => createDatabase('version-2', `DROP TABLE ${TABLES[1]}`),
    },
  ])('rejects an archive whose content $problem', async ({ content }) => {
    const { store, installation } = await installAndRelaunch('version-1');
    expect(await store.install(stage('version-2', content()), ignoreProgress)).toEqual({
      status: 'failed',
      reason: 'invalid',
    });
    expect(await readItem(store)).toBe('version-1');
    expect(ownedFiles()).toEqual([installation?.fileName]);
    expect((await relaunch()).installation).toEqual(installation);
  });

  it('rejects a file whose size differs from the reported one', async () => {
    const { store } = await launch();
    const extract = extractor.extract.bind(extractor);
    const spy = jest.spyOn(extractor, 'extract').mockImplementationOnce(async (...args) => {
      await extract(...args);
      return { status: 'extracted', bytes: 1 };
    });
    expect(await store.install(stage('version-1'), ignoreProgress)).toEqual({
      status: 'failed',
      reason: 'invalid',
    });
    spy.mockRestore();
    expect(ownedFiles()).toEqual([]);
  });
});

describe('Manifest recovery', () => {
  /** Record two installations, then end the process before a launch can remove the older one. */
  async function installTwo() {
    const { store, installation: first } = await installAndRelaunch('version-1');
    await store.setNewerVersion('version-2');
    const result = await store.install(stage('version-2'), ignoreProgress);
    if (!first || result.status !== 'installed') throw new Error('Expected two installations.');
    terminate();
    return { first: { ...first, newerVersion: 'version-2' }, second: result.installation };
  }
  const pathOf = ({ fileName }: { fileName: string }) => inRoot('Documents/manifests', fileName);

  it.each([
    {
      problem: 'damaged',
      damage: (path: string) => writeFileSync(path, readFileSync(path).fill(0xff, 4096)),
    },
    {
      problem: 'truncated',
      damage: (path: string) => writeFileSync(path, readFileSync(path).subarray(0, 4096)),
    },
    { problem: 'missing', damage: (path: string) => rmSync(path) },
  ])('falls back when the newest file is $problem, then repairs it', async ({ damage }) => {
    const { first, second } = await installTwo();
    damage(pathOf(second));
    const { store, appState, installation } = await relaunch();
    // The fallback still knows that it is outdated.
    expect(installation).toEqual(first);
    expect(await readItem(store)).toBe('version-1');
    expect(await appState.listManifestInstallations()).toEqual([second, first]);

    const repaired = await store.install(stage('version-2'), ignoreProgress);
    if (repaired.status !== 'installed') throw new Error('Expected an installation.');
    expect(ownedFiles()).toEqual([first.fileName, repaired.installation.fileName]);
    expect((await relaunch()).installation).toEqual(repaired.installation);
    expect(ownedFiles()).toEqual([repaired.installation.fileName]);
  });

  it('returns to the newest file when it failed to open only once', async () => {
    const { first, second } = await installTwo();
    const app = await launch();
    mockNative.faults = [{ at: 'run ATTACH', when: 'before', isCrash: false }];
    expect(await app.store.recover()).toEqual(first);
    expect(ownedFiles()).toEqual([first.fileName, second.fileName]);
    expect((await relaunch()).installation).toEqual(second);
  });

  it('keeps both files when neither is usable and installs a replacement', async () => {
    const { first, second } = await installTwo();
    for (const installation of [first, second]) {
      writeFileSync(pathOf(installation), 'x'.repeat(installation.fileBytes));
    }
    const { store, appState, installation } = await relaunch();
    expect(installation).toBeNull();
    expect(ownedFiles()).toEqual([first.fileName, second.fileName]);
    await appState.writeEntry('settings', 'display', 'large');

    const result = await store.install(stage('version-3'), ignoreProgress);
    if (result.status !== 'installed') throw new Error('Expected an installation.');
    expect(await readItem(store)).toBe('version-3');
    const next = await relaunch();
    expect(next.installation).toEqual(result.installation);
    expect(ownedFiles()).toEqual([result.installation.fileName]);
    expect(await next.appState.readEntry('settings', 'display')).toBe('large');
  });

  it('clears files without a row and leftover archives, but nothing else', async () => {
    const { installation } = await installAndRelaunch('version-1');
    terminate();
    writeFileSync(inRoot('Documents/manifests/manifest-9-9.db'), 'orphan');
    stage('interrupted');
    expect((await relaunch()).installation).toEqual(installation);
    expect(ownedFiles()).toEqual([installation?.fileName]);
    expect(leftoverArchives()).toEqual([]);
    expectForeignFilesUntouched();
  });

  it('clears archives only on the first recovery, so a later download is safe', async () => {
    const { store } = await launch();
    await store.recover();
    const archive = stage('version-1');
    expect(await store.recover()).toBeNull();
    expect(existsSync(archive.path)).toBe(true);
    expect(await store.install(archive, ignoreProgress)).toMatchObject({ status: 'installed' });
  });

  it('deletes no installed file when the application database cannot be read', async () => {
    const { second } = await installTwo();
    const { store } = await launch();
    mockNative.faults = [{ at: 'query SELECT installation_id', when: 'before', isCrash: false }];
    await expect(store.recover()).rejects.toThrow('The installed Manifest could not be read.');
    expect(ownedFiles()).toHaveLength(2);
    expect(await store.recover()).toEqual(second);
  });

  it('keeps the file of a superseded row that could not be removed', async () => {
    const { first, second } = await installTwo();
    const { store } = await launch();
    mockNative.faults = [
      { at: 'run DELETE FROM manifest_installations', when: 'before', isCrash: false },
    ];
    expect(await store.recover()).toEqual(second);
    expect(ownedFiles()).toEqual([first.fileName, second.fileName]);
    expect((await relaunch()).installation).toEqual(second);
    expect(ownedFiles()).toEqual([second.fileName]);
  });

  it('never opens or deletes a file that a row names outside its own naming', async () => {
    const { store, appState } = await launch();
    // This is a valid Manifest, so only its name and location can rule it out.
    const outside = inRoot('Documents/outside.db');
    writeFileSync(outside, createDatabase('outside'));
    const { length: fileBytes } = readFileSync(outside);
    await appState.addManifestInstallation({
      manifestVersion: 'version-1',
      fileName: '../outside.db',
      fileBytes,
      installedAt: '2026-12-13T00:00:00Z',
    });
    expect(await store.recover()).toBeNull();
    await store.install(stage('version-2'), ignoreProgress);
    const next = await relaunch();
    expect(next.installation?.manifestVersion).toBe('version-2');
    expect(await next.appState.listManifestInstallations()).toHaveLength(1);
    expect(readFileSync(outside)).toHaveLength(fileBytes);
    expectForeignFilesUntouched();
  });
});

describe('Manifest store concurrency', () => {
  it('runs one operation at a time and leaves a refused archive alone', async () => {
    const { store } = await launch();
    const recovering = store.recover();
    expect(store.recover()).toBe(recovering);
    const refused = stage('version-1');
    expect(await store.install(refused, ignoreProgress)).toEqual({ status: 'busy' });
    expect(await recovering).toBeNull();

    const installing = store.install(stage('version-2'), ignoreProgress);
    expect(await store.install(refused, ignoreProgress)).toEqual({ status: 'busy' });
    // Recovery waits instead of deleting the file that is being written.
    const waiting = store.recover();
    const result = await installing;
    if (result.status !== 'installed') throw new Error('Expected an installation.');
    expect(await waiting).toEqual(result.installation);
    expect(existsSync(refused.path)).toBe(true);
    expect(await store.install(refused, ignoreProgress)).toMatchObject({ status: 'installed' });
  });

  it('recovers first when an installation is requested before recovery', async () => {
    const { installation } = await installAndRelaunch('version-1');
    terminate();
    const { store } = await launch();
    writeFileSync(inRoot('Documents/manifests/manifest-9-9.db'), 'orphan');
    const installing = store.install(stage('version-2'), ignoreProgress);
    const waiting = store.recover();
    expect(await installing).toMatchObject({ status: 'installed' });
    expect((await waiting)?.manifestVersion).toBe('version-2');
    expect(ownedFiles()).toHaveLength(2);
    expect(ownedFiles()).toContain(installation?.fileName);
  });

  it('finishes active reads on the old file while new reads use the new one', async () => {
    const { store, installation } = await installAndRelaunch('version-1');
    // The old connection was opened last. Hold its next query until the test releases it.
    const gate = Promise.withResolvers<undefined>();
    const old = store['active']?.database['connection'];
    if (!old) throw new Error('Expected an open Manifest.');
    const getAll = old.getAllAsync.bind(old);
    jest.spyOn(old, 'getAllAsync').mockImplementationOnce(async (sql: string, ...values) => {
      await gate.promise;
      return getAll(sql, ...values);
    });
    const oldRead = readItem(store);

    let isInstalled = false;
    const installing = store.install(stage('version-2'), ignoreProgress).then((result) => {
      isInstalled = true;
      return result;
    });
    while (store['active']?.installation.manifestVersion !== 'version-2') {
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(await readItem(store)).toBe('version-2');
    expect(isInstalled).toBe(false);
    gate.resolve(undefined);
    expect(await oldRead).toBe('version-1');
    expect(await installing).toMatchObject({ status: 'installed' });
    expect(ownedFiles()).toContain(installation?.fileName);
  });
});

describe('known newer version', () => {
  it('survives a relaunch and clears when verified as current or updated', async () => {
    const { store } = await launch();
    await expect(store.setNewerVersion('version-2')).resolves.toBeUndefined();
    await store.recover();
    await store.install(stage('version-1'), ignoreProgress);
    await store.setNewerVersion('version-2');
    expect((await store.recover())?.newerVersion).toBe('version-2');

    let next = await relaunch();
    expect(next.installation).toMatchObject({
      manifestVersion: 'version-1',
      newerVersion: 'version-2',
    });
    // Overlapping changes apply in order.
    await Promise.all([
      next.store.setNewerVersion('version-3'),
      next.store.setNewerVersion('version-1'),
    ]);
    expect((await next.store.recover())?.newerVersion).toBeNull();
    next = await relaunch();
    expect(next.installation?.newerVersion).toBeNull();

    await next.store.setNewerVersion('version-2');
    await next.store.setNewerVersion(null);
    expect((await relaunch()).installation?.newerVersion).toBeNull();

    next = await relaunch();
    await next.store.setNewerVersion('version-2');
    expect(await next.store.install(stage('version-2'), ignoreProgress)).toMatchObject({
      installation: { manifestVersion: 'version-2', newerVersion: null },
    });
    expect((await relaunch()).installation?.newerVersion).toBeNull();
  });

  it('stays known after a failed update and reports a failed save', async () => {
    const { store } = await installAndRelaunch('version-1');
    await store.setNewerVersion('version-2');
    const archive = stage('version-2', createDatabase('version-2', `DELETE FROM ${TABLES[0]}`));
    expect(await store.install(archive, ignoreProgress)).toMatchObject({ status: 'failed' });

    mockNative.faults = [{ at: 'run UPDATE', when: 'before', isCrash: false }];
    await expect(store.setNewerVersion(null)).rejects.toThrow(
      'The Manifest update status could not be saved.',
    );
    expect((await store.recover())?.newerVersion).toBe('version-2');
    expect((await relaunch()).installation?.newerVersion).toBe('version-2');
  });
});

describe('interrupted operations', () => {
  it('activates a row that was committed even though the commit reported an error', async () => {
    const { store } = await installAndRelaunch('version-1');
    mockNative.faults = [{ at: 'run INSERT', when: 'after', isCrash: false }];
    expect(await store.install(stage('version-2'), ignoreProgress)).toMatchObject({
      status: 'installed',
    });
    expect(await readItem(store)).toBe('version-2');
  });

  it('removes the file when the commit did not happen', async () => {
    const { store, installation } = await installAndRelaunch('version-1');
    mockNative.faults = [{ at: 'run INSERT', when: 'before', isCrash: false }];
    expect(await store.install(stage('version-2'), ignoreProgress)).toEqual({
      status: 'failed',
      reason: 'storage',
    });
    expect(ownedFiles()).toEqual([installation?.fileName]);
  });

  it.each([
    ['before', 'version-1'],
    ['after', 'version-2'],
  ] as const)(
    'keeps the file when the commit outcome is unknown and it failed %s taking effect',
    async (when, expected) => {
      const { store } = await installAndRelaunch('version-1');
      mockNative.faults = [
        { at: 'run INSERT', when, isCrash: false },
        { at: 'query SELECT installation_id', when: 'before', isCrash: false },
      ];
      expect(await store.install(stage('version-2'), ignoreProgress)).toEqual({
        status: 'failed',
        reason: 'storage',
      });
      expect(await readItem(store)).toBe('version-1');
      expect(ownedFiles()).toHaveLength(2);
      const next = await relaunch();
      expect(next.installation?.manifestVersion).toBe(expected);
      expect(ownedFiles()).toEqual([next.installation?.fileName]);
    },
  );

  it('keeps a file that could not be closed until the next launch', async () => {
    const { store } = await launch();
    await store.recover();
    const failedClose = { at: 'close :memory:', when: 'before', isCrash: false } as const;
    mockNative.faults = [failedClose, failedClose];
    const invalid = stage('version-1', createDatabase('version-1', `DELETE FROM ${TABLES[0]}`));
    expect(await store.install(invalid, ignoreProgress)).toMatchObject({ reason: 'invalid' });
    expect(ownedFiles()).toHaveLength(1);
    // Recovery in the same process must not delete a file that may still be open.
    expect(await store.recover()).toBeNull();
    expect(ownedFiles()).toHaveLength(1);
    expect((await relaunch()).installation).toBeNull();
    expect(ownedFiles()).toEqual([]);
  });

  /**
   * Run an operation once to list its native steps, then once for each way to interrupt each step.
   * Every run starts from a copy of the files that the test prepared.
   */
  async function interruptEachStep(
    begin: () => Promise<ManifestStore>,
    operate: (store: ManifestStore) => Promise<unknown>,
    verify: (
      result: unknown,
      fault: Fault & { at: number },
      steps: readonly string[],
      store: ManifestStore,
    ) => Promise<void>,
  ) {
    terminate();
    const prepared = mockNative.root;
    const start = async () => {
      terminate();
      mockNative.root = mkdtempSync(join(tmpdir(), 'god-roll-store-'));
      roots.push(mockNative.root);
      cpSync(prepared, mockNative.root, { recursive: true });
      const store = await begin();
      mockNative.steps = [];
      return store;
    };
    await operate(await start());
    const steps = [...mockNative.steps];
    // A crash before one step leaves the same files as a crash after the previous one.
    const modes = [
      { when: 'after', isCrash: true },
      { when: 'before', isCrash: false },
      { when: 'after', isCrash: false },
    ] as const;
    for (const mode of modes) {
      for (const [index, step] of steps.entries()) {
        const store = await start();
        const fault = { ...mode, at: index + 1 };
        mockNative.faults = [fault];
        const result = await operate(store).catch(() => 'rejected');
        try {
          await verify(result, fault, steps, store);
        } catch (cause) {
          const kind = mode.isCrash ? 'a crash' : 'an error';
          throw new Error(`Failed for ${kind} ${mode.when} "${step}".`, { cause });
        }
      }
    }
    return steps;
  }

  async function saveSetting() {
    const { appState } = await launch();
    await appState.writeEntry('settings', 'display', 'large');
  }

  /** Relaunch after an interruption and check everything that must hold regardless of the step. */
  async function verifyRelaunch(expected: string | undefined) {
    const next = await relaunch();
    expect(next.installation?.manifestVersion).toBe(expected);
    if (expected) expect(await readItem(next.store)).toBe(expected);
    expect(ownedFiles()).toEqual(next.installation ? [next.installation.fileName] : []);
    expect(leftoverArchives()).toEqual([]);
    expect(await next.appState.readEntry('settings', 'display')).toBe('large');
    expectForeignFilesUntouched();
    expect(await next.store.install(stage('version-9'), ignoreProgress)).toMatchObject({
      status: 'installed',
    });
    expect(await readItem(next.store)).toBe('version-9');
  }

  it.each([undefined, 'version-1'])(
    'leaves a usable state wherever an installation over %s stops',
    async (previous) => {
      await saveSetting();
      const kept = previous && (await installAndRelaunch(previous)).installation?.fileName;
      const steps = await interruptEachStep(
        async () => {
          const { store } = await launch();
          await store.recover();
          return store;
        },
        (store) => store.install(stage('version-2'), ignoreProgress),
        async (result, { at, when, isCrash }, names, store) => {
          const commit = names.findIndex((name) => name.startsWith('run INSERT')) + 1;
          const isCommitted = at > commit || (at === commit && when === 'after');
          const expected = isCommitted ? 'version-2' : previous;
          if (!isCrash) {
            expect(result).toMatchObject({ status: isCommitted ? 'installed' : 'failed' });
            expect(await readItem(store).catch(() => undefined)).toBe(expected);
          }
          // No step may cost the file that opened on this launch.
          if (kept) expect(ownedFiles()).toContain(kept);
          await verifyRelaunch(expected);
        },
      );
      for (const name of ['create', 'read', 'open', 'query SELECT quick_check', 'run INSERT']) {
        expect(steps.some((step) => step.startsWith(name))).toBe(true);
      }
      // Several writes let an interruption leave a partly extracted file.
      expect(steps.filter((step) => step.startsWith('write')).length).toBeGreaterThan(2);
    },
    120_000,
  );

  it('leaves the newest installation wherever recovery stops', async () => {
    await saveSetting();
    const { store: installer } = await installAndRelaunch('version-1');
    await installer.install(stage('version-2'), ignoreProgress);
    writeFileSync(inRoot('Documents/manifests/manifest-9-9.db'), 'orphan');
    stage('interrupted');
    const steps = await interruptEachStep(
      async () => (await launch()).store,
      (store) => store.recover(),
      async (result, { isCrash }) => {
        if (!isCrash && result !== 'rejected') {
          expect(JSON.stringify(result)).toMatch(/"manifestVersion":"version-[12]"/);
        }
        await verifyRelaunch('version-2');
      },
    );
    for (const name of ['list Caches', 'list manifests', 'run DELETE', 'delete manifest-9-9.db']) {
      expect(steps.some((step) => step.startsWith(name))).toBe(true);
    }
  }, 120_000);
});
