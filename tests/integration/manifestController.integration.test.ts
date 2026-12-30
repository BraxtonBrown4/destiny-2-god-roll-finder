import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { openAppDatabase } from '../../src/database/appDatabase';
import { AppStateRepository } from '../../src/repositories/appStateRepository';
import { ManifestClient } from '../../src/services/manifestClient';
import { ManifestController, type ManifestState } from '../../src/services/manifestController';
import { ManifestDownloader } from '../../src/services/manifestDownloader';
import { ManifestStore, type ManifestArchiveExtractor } from '../../src/services/manifestStore';

// The network, the native bridges and the extractor are replaced. The client, downloader, store,
// repositories, files and SQLite are real.
const mockRoot = { path: '' };

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-file-system', () => {
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const url = jest.requireActual<typeof import('node:url')>('node:url');

  class Entry {
    readonly path: string;
    constructor(...parts: (string | Entry)[]) {
      this.path = path.join(...parts.map((part) => (typeof part === 'string' ? part : part.path)));
    }
    get uri() {
      return url.pathToFileURL(this.path).href;
    }
    get name() {
      return path.basename(this.path);
    }
    get exists() {
      return fs.existsSync(this.path);
    }
    delete() {
      fs.rmSync(this.path);
    }
  }
  class File extends Entry {
    get size() {
      return fs.statSync(this.path, { throwIfNoEntry: false })?.size ?? 0;
    }
    create() {
      fs.writeFileSync(this.path, '', { flag: 'wx' });
    }
    open() {
      const descriptor = fs.openSync(this.path, 'r+');
      return {
        offset: 0,
        get size() {
          return fs.fstatSync(descriptor).size;
        },
        readBytesSync(length: number) {
          const bytes = new Uint8Array(length);
          const count = fs.readSync(descriptor, bytes, 0, length, this.offset);
          this.offset += count;
          return bytes.subarray(0, count);
        },
        writeBytesSync(bytes: Uint8Array) {
          this.offset += fs.writeSync(descriptor, bytes, 0, bytes.length, this.offset);
        },
        close: () => fs.closeSync(descriptor),
      };
    }
  }
  class Directory extends Entry {
    create() {
      fs.mkdirSync(this.path, { recursive: true });
    }
    list() {
      return fs.readdirSync(this.path).map((name) => new File(this, name));
    }
  }
  return {
    File,
    Directory,
    Paths: {
      get document() {
        return new Directory(mockRoot.path, 'Documents');
      },
      get cache() {
        return new Directory(mockRoot.path, 'Caches');
      },
    },
  };
});

const { fetch: mockFetch } = jest.requireMock<{
  fetch: jest.Mock<(url: string) => Promise<unknown>>;
}>('expo/fetch');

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
const LOCAL_HEADER_BYTES = 30;
const DIRECTORY_BYTES = 46;
const DIRECTORY_END_BYTES = 22;

const connections = new Set<DatabaseSync>();
const inRoot = (...parts: string[]) => join(mockRoot.path, ...parts);

function connect(filename: string): SQLiteDatabase {
  const sqlite = new DatabaseSync(
    filename === ':memory:' ? filename : inRoot('Documents', filename),
  );
  sqlite.exec('PRAGMA synchronous = OFF');
  connections.add(sqlite);
  type Values = (string | number)[];
  const run = <T>(action: () => T) => Promise.resolve().then(action);
  const bridge = {
    execAsync: (sql: string) => run(() => sqlite.exec(sql)),
    getAllAsync: (sql: string, ...values: Values) => run(() => sqlite.prepare(sql).all(...values)),
    getFirstAsync: (sql: string, ...values: Values) =>
      run(() => sqlite.prepare(sql).get(...values) ?? null),
    runAsync: (sql: string, ...values: Values) =>
      run(() => {
        const { changes, lastInsertRowid } = sqlite.prepare(sql).run(...values);
        return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
      }),
    closeAsync: () =>
      run(() => {
        sqlite.close();
        connections.delete(sqlite);
      }),
  };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The test bridge implements the Expo methods and positional bindings used here with real SQLite.
  return bridge as unknown as SQLiteDatabase;
}

/** Build a synthetic database inside ZIP framing. The payload is stored without compression. */
function createArchive(version: string): Uint8Array<ArrayBuffer> {
  const path = inRoot('source.db');
  const sqlite = new DatabaseSync(path);
  sqlite.exec(
    TABLES.map((name) => `CREATE TABLE ${name} (id INTEGER PRIMARY KEY, json BLOB);`).join(''),
  );
  sqlite.prepare(`INSERT INTO ${TABLES[0]} VALUES (1, ?)`).run(version);
  sqlite.close();
  const database = readFileSync(path);
  rmSync(path);

  const directory = LOCAL_HEADER_BYTES + database.length;
  const end = directory + DIRECTORY_BYTES;
  const archive = new Uint8Array(end + DIRECTORY_END_BYTES);
  archive.set(database, LOCAL_HEADER_BYTES);
  const view = new DataView(archive.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint32(directory, 0x02014b50, true);
  view.setUint32(end, 0x06054b50, true);
  view.setUint16(end + 10, 1, true);
  view.setUint32(end + 12, DIRECTORY_BYTES, true);
  view.setUint32(end + 16, directory, true);
  return archive;
}

const extractor: ManifestArchiveExtractor = {
  extract(archiveUri, targetUri, onProgress) {
    const bytes = readFileSync(fileURLToPath(archiveUri)).subarray(
      LOCAL_HEADER_BYTES,
      -(DIRECTORY_BYTES + DIRECTORY_END_BYTES),
    );
    writeFileSync(fileURLToPath(targetUri), bytes, { flag: 'wx' });
    onProgress({ completedBytes: bytes.length, totalBytes: bytes.length });
    return Promise.resolve({ status: 'extracted', bytes: bytes.length });
  },
};

/** What Bungie would answer now. Null means that the request fails. */
const remote: { version: string | null; archive: Uint8Array<ArrayBuffer> | null } = {
  version: null,
  archive: null,
};

function publishRemote(version: string) {
  remote.version = version;
  remote.archive = createArchive(version);
}

function requestMetadata() {
  const { version } = remote;
  return Promise.resolve({
    ok: true,
    status: 200,
    headers: { has: () => false },
    text: () =>
      version === null
        ? Promise.reject(new Error('Synthetic connection failure.'))
        : Promise.resolve(
            JSON.stringify({
              ErrorCode: 1,
              Response: { version, mobileWorldContentPaths: { en: `/en/${version}.content` } },
            }),
          ),
  });
}

function requestArchive() {
  const { archive } = remote;
  if (!archive) return Promise.reject(new Error('Synthetic connection failure.'));
  const half = Math.floor(archive.length / 2);
  const chunks = [archive.subarray(0, half), archive.subarray(half)];
  return Promise.resolve({
    status: 200,
    headers: new Map([['Content-Length', String(archive.length)]]),
    body: {
      getReader: () => ({
        read: () => {
          const value = chunks.shift();
          return Promise.resolve({ done: value === undefined, value });
        },
      }),
    },
  });
}

const log = jest.fn();

/** Start the app on the files that the previous launch left. */
function launch() {
  for (const sqlite of connections) sqlite.close();
  connections.clear();
  let store: ManifestStore | undefined;
  const controller = new ManifestController({
    client: new ManifestClient({ apiKey: 'synthetic', request: requestMetadata }),
    downloader: new ManifestDownloader(),
    openStore: async () => {
      const appState = new AppStateRepository(await openAppDatabase());
      store = new ManifestStore({ appState, extractor, logger: { log } });
      return store;
    },
    logger: { log },
  });
  /** Resolve once the controller waits for the user. */
  const rest = () =>
    new Promise<ManifestState>((resolve) => {
      const check = () => {
        const state = controller.getState();
        if (!['idle', 'update-available', 'failed'].includes(state.operation.name)) return;
        unsubscribe();
        resolve(state);
      };
      const unsubscribe = controller.subscribe(check);
      check();
    });
  const act = (command: () => void) => {
    command();
    return rest();
  };
  const readVersion = async () =>
    (await store?.readAll<{ json: string }>(`SELECT json FROM ${TABLES[0]}`))?.[0]?.json;
  return { controller, act, readVersion };
}

/** Install version 1 on a first launch. */
async function installFirst() {
  publishRemote('version-1');
  const { controller, act } = launch();
  return act(controller.start);
}

const archives = () => readdirSync(inRoot('Caches'));
const databases = () => readdirSync(inRoot('Documents/manifests'));

beforeEach(() => {
  mockRoot.path = mkdtempSync(join(tmpdir(), 'god-roll-controller-'));
  mkdirSync(inRoot('Documents'));
  mkdirSync(inRoot('Caches'));
  remote.version = null;
  remote.archive = null;
  mockFetch.mockReset().mockImplementation(requestArchive);
  jest
    .mocked(openDatabaseAsync)
    .mockReset()
    .mockImplementation((filename) => Promise.resolve().then(() => connect(filename)));
});

afterEach(() => {
  for (const sqlite of connections) sqlite.close();
  connections.clear();
  rmSync(mockRoot.path, { recursive: true, force: true });
});

describe('Manifest startup', () => {
  it('installs on the first launch and is current on the next', async () => {
    const first = await installFirst();
    expect(first).toMatchObject({
      isOpen: true,
      freshness: 'current',
      operation: { name: 'idle' },
      installed: { version: 'version-1' },
    });
    expect(archives()).toEqual([]);

    const { controller, act, readVersion } = launch();
    expect(await act(controller.start)).toEqual(first);
    expect(await readVersion()).toBe('version-1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('keeps a skipped update known offline, then installs it', async () => {
    const { installed } = await installFirst();
    publishRemote('version-2');
    const second = launch();
    expect(await second.act(second.controller.start)).toMatchObject({
      isOpen: false,
      freshness: 'outdated',
      operation: { name: 'update-available' },
    });
    expect(await second.act(second.controller.skip)).toMatchObject({ isOpen: true, installed });
    expect(await second.readVersion()).toBe('version-1');

    remote.version = null;
    const third = launch();
    expect(await third.act(third.controller.start)).toEqual({
      isOpen: false,
      freshness: 'outdated',
      operation: { name: 'failed', failure: 'check', canSkip: true },
      installed,
    });

    publishRemote('version-2');
    expect((await third.act(third.controller.retry)).operation.name).toBe('update-available');
    expect(await third.act(third.controller.update)).toMatchObject({
      isOpen: true,
      freshness: 'current',
      installed: { version: 'version-2' },
    });
    expect(await third.readVersion()).toBe('version-2');

    // Nothing says outdated after the update, even when the next check fails.
    remote.version = null;
    const fourth = launch();
    expect(await fourth.act(fourth.controller.start)).toMatchObject({
      freshness: 'unverified',
      installed: { version: 'version-2' },
    });
    expect(databases()).toHaveLength(1);
  });

  it('keeps working data through a failed download and invalid content', async () => {
    const { installed } = await installFirst();
    publishRemote('version-2');
    const { archive } = remote;
    const { controller, act, readVersion } = launch();
    await act(controller.start);

    remote.archive = null;
    expect((await act(controller.update)).operation).toMatchObject({ failure: 'download' });
    remote.archive = archive?.slice() ?? null;
    remote.archive?.fill(0, LOCAL_HEADER_BYTES, LOCAL_HEADER_BYTES + 100);
    expect(await act(controller.retry)).toMatchObject({
      freshness: 'outdated',
      operation: { name: 'failed', failure: 'invalid', canSkip: true },
      installed,
    });
    expect(await readVersion()).toBe('version-1');
    expect(archives()).toEqual([]);
    expect(databases()).toHaveLength(1);

    remote.archive = archive;
    expect(await act(controller.retry)).toMatchObject({
      isOpen: true,
      freshness: 'current',
      installed: { version: 'version-2' },
    });
    expect(await readVersion()).toBe('version-2');
  });

  it('retries opening the application database', async () => {
    const { installed } = await installFirst();
    const { controller, act } = launch();
    jest.mocked(openDatabaseAsync).mockRejectedValueOnce(new Error('Synthetic open failure.'));
    expect(await act(controller.start)).toEqual({
      isOpen: false,
      freshness: 'unverified',
      operation: { name: 'failed', failure: 'start', canSkip: false },
      installed: null,
    });
    expect(await act(controller.retry)).toMatchObject({
      isOpen: true,
      freshness: 'current',
      installed,
    });
  });
});
