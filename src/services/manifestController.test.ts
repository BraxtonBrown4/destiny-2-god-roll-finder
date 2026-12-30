import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { ManifestInstallation } from '../repositories/appStateRepository';
import {
  ManifestController,
  type ManifestControllerOptions,
  type ManifestState,
} from './manifestController';

type Client = ManifestControllerOptions['client'];
type Downloader = ManifestControllerOptions['downloader'];
type Store = Awaited<ReturnType<ManifestControllerOptions['openStore']>>;
type VersionResult = Awaited<ReturnType<Client['checkVersion']>>;
type Download = Awaited<ReturnType<Downloader['download']>>;
type InstallResult = Awaited<ReturnType<Store['install']>>;

const checkVersion = jest.fn<Client['checkVersion']>();
const download = jest.fn<Downloader['download']>();
const openStore = jest.fn<ManifestControllerOptions['openStore']>();
const recover = jest.fn<Store['recover']>();
const install = jest.fn<Store['install']>();
const setNewerVersion = jest.fn<Store['setNewerVersion']>();
const discard = jest.fn<() => boolean>();
const log = jest.fn();

const OLD: ManifestInstallation = {
  installationId: 1,
  manifestVersion: 'version-1',
  fileName: 'manifest-1-0.db',
  fileBytes: 10,
  installedAt: '2026-12-01T00:00:00.000Z',
  newerVersion: null,
};
const NEW: ManifestInstallation = {
  ...OLD,
  installationId: 2,
  manifestVersion: 'version-2',
  installedAt: '2026-12-30T00:00:00.000Z',
};
const installedOld = { version: OLD.manifestVersion, installedAt: OLD.installedAt };
const installedNew = { version: NEW.manifestVersion, installedAt: NEW.installedAt };
const metadata = { version: 'version-2', contentPath: '/en/two.content' };
const refreshed = { version: 'version-3', contentPath: '/en/three.content' };
const available: VersionResult = { status: 'update-available', metadata };
const current: VersionResult = { status: 'current', metadata };
const offline: VersionResult = { status: 'unavailable', reason: 'network' };
const staged: Download = { status: 'staged', uri: 'file:///cache/staged', discard };

function defer<Value>() {
  let resolve: (value: Value) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** Let every operation that is not deliberately held finish, without moving the clock. */
const settle = () => jest.advanceTimersByTimeAsync(0);

function create() {
  const controller = new ManifestController({
    client: { checkVersion },
    downloader: { download },
    openStore,
    logger: { log },
  });
  const states: ManifestState[] = [];
  const unsubscribe = controller.subscribe(() => states.push(controller.getState()));
  /** The operations published so far, without repeats from progress. */
  const operations = () =>
    states
      .map(({ operation }) => operation.name)
      .filter((name, index, names) => name !== names[index - 1]);
  return { controller, states, operations, unsubscribe };
}

/** Start with an installation and let the launch check finish. */
async function launch(check: VersionResult, installation: ManifestInstallation | null = OLD) {
  recover.mockResolvedValue(installation);
  checkVersion.mockResolvedValueOnce(check);
  const app = create();
  app.controller.start();
  await settle();
  return app;
}

const failed = (failure: string, canSkip: boolean) => ({ name: 'failed', failure, canSkip });

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  openStore.mockResolvedValue({ recover, install, setNewerVersion });
  recover.mockResolvedValue(null);
  setNewerVersion.mockResolvedValue();
  checkVersion.mockResolvedValue({ status: 'not-installed', metadata });
  download.mockResolvedValue(staged);
  install.mockResolvedValue({ status: 'installed', installation: NEW });
  discard.mockReturnValue(true);
});

afterEach(() => {
  // A finished or waiting controller leaves no timer behind.
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

describe('launch', () => {
  it('waits for start and recovers before it checks', async () => {
    const recovery = defer<ManifestInstallation | null>();
    recover.mockReturnValue(recovery.promise);
    checkVersion.mockResolvedValue(current);
    const { controller } = create();
    await settle();
    expect(openStore).not.toHaveBeenCalled();

    controller.start();
    await settle();
    expect(checkVersion).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      isOpen: false,
      freshness: 'unverified',
      operation: { name: 'starting' },
      installed: null,
    });

    recovery.resolve(OLD);
    await settle();
    expect(checkVersion.mock.calls).toEqual([['version-1']]);
  });

  it('opens with a current version', async () => {
    const { controller, operations } = await launch(current);
    expect(operations()).toEqual(['starting', 'checking', 'idle']);
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'current',
      operation: { name: 'idle' },
      installed: installedOld,
    });
    expect(setNewerVersion).not.toHaveBeenCalled();
  });

  it('checks once, however often it is started', async () => {
    const { controller } = await launch(current);
    controller.start();
    await settle();
    expect(openStore).toHaveBeenCalledTimes(1);
    expect(checkVersion).toHaveBeenCalledTimes(1);
  });

  it('offers a different version without installing it', async () => {
    const { controller } = await launch(available);
    expect(controller.getState()).toEqual({
      isOpen: false,
      freshness: 'outdated',
      operation: { name: 'update-available' },
      installed: installedOld,
    });
    expect(setNewerVersion.mock.calls).toEqual([['version-2']]);
    expect(download).not.toHaveBeenCalled();
  });

  it('installs the first Manifest without asking', async () => {
    const { controller, operations } = create();
    controller.start();
    await settle();
    expect(checkVersion.mock.calls).toEqual([[null]]);
    expect(operations()).toEqual(['starting', 'checking', 'downloading', 'processing', 'idle']);
    expect(download).toHaveBeenCalledWith(metadata, expect.any(Function));
    expect(install).toHaveBeenCalledWith(
      { uri: 'file:///cache/staged', version: 'version-2', discard },
      expect.any(Function),
    );
    expect(discard).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'current',
      operation: { name: 'idle' },
      installed: installedNew,
    });
  });

  it.each([
    { cause: 'the application database cannot open', reject: openStore, opened: 2 },
    { cause: 'recovery rejects', reject: recover, opened: 1 },
  ])('offers only Retry when $cause', async ({ reject, opened }) => {
    reject.mockRejectedValueOnce(new Error('private'));
    const { controller } = create();
    controller.start();
    await settle();
    expect(controller.getState()).toEqual({
      isOpen: false,
      freshness: 'unverified',
      operation: failed('start', false),
      installed: null,
    });
    expect(checkVersion).not.toHaveBeenCalled();
    controller.skip();
    expect(controller.getState().operation).toEqual(failed('start', false));

    recover.mockResolvedValue(OLD);
    checkVersion.mockResolvedValue(current);
    controller.retry();
    controller.retry();
    expect(controller.getState().operation).toEqual({ name: 'starting' });
    await settle();
    expect(controller.getState()).toMatchObject({ isOpen: true, freshness: 'current' });
    // Only one store may exist, so a created one is kept.
    expect(openStore).toHaveBeenCalledTimes(opened);
  });
});

describe('a failed check', () => {
  it.each([
    { result: offline, category: 'network' },
    { result: { status: 'malformed' } as const, category: 'malformed' },
  ])('offers Retry and Skip and logs $category', async ({ result, category }) => {
    const { controller } = await launch(result);
    expect(controller.getState()).toEqual({
      isOpen: false,
      freshness: 'unverified',
      operation: failed('check', true),
      installed: installedOld,
    });
    expect(log).toHaveBeenCalledWith('error', 'manifest.version', category);

    controller.skip();
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'unverified',
      operation: { name: 'idle' },
      installed: installedOld,
    });
    expect(setNewerVersion).not.toHaveBeenCalled();
  });

  it('handles a client that rejects', async () => {
    recover.mockResolvedValue(OLD);
    checkVersion.mockRejectedValue(new Error('private'));
    const { controller } = create();
    controller.start();
    await settle();
    expect(controller.getState().operation).toEqual(failed('check', true));
  });

  it('keeps a known update from an earlier launch', async () => {
    const { controller } = await launch(offline, { ...OLD, newerVersion: 'version-2' });
    expect(controller.getState()).toMatchObject({
      freshness: 'outdated',
      operation: failed('check', true),
    });
    controller.skip();
    expect(controller.getState()).toMatchObject({ isOpen: true, freshness: 'outdated' });
  });

  it('checks again on Retry, and still asks before updating', async () => {
    const { controller } = await launch(offline);
    checkVersion.mockResolvedValue(available);
    controller.retry();
    controller.retry();
    expect(controller.getState().operation).toEqual({ name: 'checking' });
    await settle();
    expect(checkVersion).toHaveBeenCalledTimes(2);
    expect(controller.getState().operation).toEqual({ name: 'update-available' });
    expect(download).not.toHaveBeenCalled();
  });

  it('offers only Retry without a Manifest, then installs', async () => {
    const { controller } = await launch(offline, null);
    expect(controller.getState()).toMatchObject({
      isOpen: false,
      operation: failed('check', false),
      installed: null,
    });
    controller.skip();
    expect(controller.getState().isOpen).toBe(false);
    controller.retry();
    await settle();
    expect(controller.getState()).toMatchObject({ isOpen: true, installed: installedNew });
  });
});

describe('an offered update', () => {
  it('is installed once, however often Update is tapped', async () => {
    const { controller, operations } = await launch(available);
    controller.update();
    controller.update();
    controller.skip();
    controller.checkForUpdates();
    expect(controller.getState().operation.name).toBe('downloading');
    await settle();
    expect(operations().slice(2)).toEqual([
      'update-available',
      'downloading',
      'processing',
      'idle',
    ]);
    expect(download).toHaveBeenCalledTimes(1);
    expect(checkVersion).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'current',
      operation: { name: 'idle' },
      installed: installedNew,
    });
    // The new installation starts without a saved newer version.
    expect(setNewerVersion).toHaveBeenCalledTimes(1);
  });

  it('is skipped without changing the installation', async () => {
    const { controller } = await launch(available);
    controller.skip();
    controller.update();
    await settle();
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'outdated',
      operation: { name: 'idle' },
      installed: installedOld,
    });
    expect(download).not.toHaveBeenCalled();
    expect(setNewerVersion).not.toHaveBeenCalledWith(null);
  });
});

describe('a later update in the same session', () => {
  it('uses the newest offer', async () => {
    const { controller } = await launch(available);
    controller.skip();
    checkVersion.mockResolvedValue({ status: 'update-available', metadata: refreshed });
    controller.checkForUpdates();
    await settle();
    controller.update();
    await settle();
    expect(download.mock.calls.map(([offer]) => offer)).toEqual([refreshed]);
  });

  it('is saved again when it has the version saved before the last installation', async () => {
    const { controller } = await launch(available);
    controller.update();
    await settle();
    checkVersion.mockResolvedValue(available);
    controller.checkForUpdates();
    await settle();
    expect(setNewerVersion.mock.calls).toEqual([['version-2'], ['version-2']]);
  });
});

describe('a failed installation', () => {
  type Step = { step: string; failure: string; discards: number; arrange: () => void };
  const steps: Step[] = [
    ...(['failed', 'busy', 'cleanup-failed'] as const).map((status) => ({
      step: `a ${status} download`,
      failure: 'download',
      discards: 0,
      arrange: () => void download.mockResolvedValueOnce({ status }),
    })),
    {
      step: 'a rejected download',
      failure: 'download',
      discards: 0,
      arrange: () => void download.mockRejectedValueOnce(new Error('private')),
    },
    // The store discards an archive that it accepted.
    ...(['invalid', 'storage'] as const).map((reason) => ({
      step: `${reason} processing`,
      failure: reason,
      discards: 0,
      arrange: () => void install.mockResolvedValueOnce({ status: 'failed', reason }),
    })),
    {
      step: 'a busy store',
      failure: 'storage',
      discards: 1,
      arrange: () => void install.mockResolvedValueOnce({ status: 'busy' }),
    },
    {
      step: 'a rejected installation',
      failure: 'storage',
      discards: 1,
      arrange: () => void install.mockRejectedValueOnce(new Error('private')),
    },
    {
      step: 'an installation that throws',
      failure: 'storage',
      discards: 1,
      arrange: () =>
        void install.mockImplementationOnce(() => {
          throw new Error('private');
        }),
    },
  ];

  it.each(steps)('keeps usable data after $step', async ({ failure, discards, arrange }) => {
    const { controller } = await launch(available);
    arrange();
    controller.update();
    await settle();
    expect(controller.getState()).toEqual({
      isOpen: false,
      freshness: 'outdated',
      operation: failed(failure, true),
      installed: installedOld,
    });
    expect(discard).toHaveBeenCalledTimes(discards);
    controller.skip();
    expect(controller.getState()).toMatchObject({
      isOpen: true,
      freshness: 'outdated',
      operation: { name: 'idle' },
      installed: installedOld,
    });
  });

  it.each(steps)('offers only Retry on first launch after $step', async ({ failure, arrange }) => {
    arrange();
    const { controller } = create();
    controller.start();
    await settle();
    controller.skip();
    expect(controller.getState()).toMatchObject({
      isOpen: false,
      operation: failed(failure, false),
      installed: null,
    });
    controller.retry();
    await settle();
    expect(controller.getState()).toMatchObject({ isOpen: true, installed: installedNew });
  });

  it.each([
    { outcome: 'returns false', act: () => false },
    {
      outcome: 'throws',
      act: () => {
        throw new Error('private');
      },
    },
  ])('logs an archive it cannot discard when discarding $outcome', async ({ act }) => {
    discard.mockImplementation(act);
    install.mockResolvedValueOnce({ status: 'busy' });
    const { controller } = await launch({ status: 'not-installed', metadata }, null);
    expect(controller.getState().operation).toEqual(failed('storage', false));
    expect(log).toHaveBeenCalledWith('error', 'manifest.process', 'storage');
  });

  it('refetches metadata on Retry and installs without asking again', async () => {
    const { controller } = await launch(available);
    download.mockResolvedValueOnce({ status: 'failed' });
    controller.update();
    await settle();

    // The metadata request can fail too. The choice to update still stands.
    checkVersion.mockResolvedValueOnce(offline);
    controller.retry();
    expect(controller.getState().operation).toEqual({ name: 'checking' });
    await settle();
    expect(controller.getState()).toMatchObject({
      freshness: 'outdated',
      operation: failed('check', true),
    });

    checkVersion.mockResolvedValueOnce({ status: 'update-available', metadata: refreshed });
    controller.retry();
    controller.retry();
    await settle();
    expect(download).toHaveBeenLastCalledWith(refreshed, expect.any(Function));
    expect(download).toHaveBeenCalledTimes(2);
    expect(install.mock.calls[0]?.[0].version).toBe('version-3');
    expect(setNewerVersion.mock.calls).toEqual([['version-2'], ['version-3']]);
    expect(controller.getState()).toMatchObject({ isOpen: true, freshness: 'current' });
  });

  it('forgets the chosen update after Skip', async () => {
    const { controller } = await launch(available);
    download.mockResolvedValueOnce({ status: 'failed' });
    controller.update();
    await settle();
    controller.skip();
    checkVersion.mockResolvedValue(available);
    controller.checkForUpdates();
    await settle();
    expect(controller.getState().operation).toEqual({ name: 'update-available' });
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe('a manual check', () => {
  it('runs one at a time and leaves the app open', async () => {
    const { controller, states } = await launch(current);
    states.length = 0;
    const check = defer<VersionResult>();
    checkVersion.mockReturnValue(check.promise);
    controller.checkForUpdates();
    controller.checkForUpdates();
    controller.update();
    controller.skip();
    controller.retry();
    controller.start();
    await settle();
    expect(checkVersion).toHaveBeenCalledTimes(2);
    expect(controller.getState().operation).toEqual({ name: 'checking' });

    check.resolve(available);
    await settle();
    controller.update();
    await settle();
    expect(controller.getState()).toMatchObject({ freshness: 'current', installed: installedNew });
    expect(states.map(({ isOpen }) => isOpen)).not.toContain(false);
  });

  it('withdraws a confirmed version when it fails, and stays open', async () => {
    const { controller } = await launch(current);
    checkVersion.mockResolvedValue(offline);
    controller.checkForUpdates();
    await settle();
    expect(controller.getState()).toEqual({
      isOpen: true,
      freshness: 'unverified',
      operation: failed('check', true),
      installed: installedOld,
    });
  });

  it('clears a known update once the installed version is confirmed', async () => {
    const { controller } = await launch(available);
    controller.skip();
    checkVersion.mockResolvedValue(current);
    controller.checkForUpdates();
    await settle();
    expect(controller.getState().freshness).toBe('current');
    expect(setNewerVersion.mock.calls).toEqual([['version-2'], [null]]);
  });

  it('is ignored before the launch has finished and while a choice is open', async () => {
    const { controller } = create();
    controller.checkForUpdates();
    controller.update();
    controller.skip();
    controller.retry();
    await settle();
    expect(checkVersion).not.toHaveBeenCalled();
    expect(controller.getState().isOpen).toBe(false);

    const offered = await launch(available);
    offered.controller.checkForUpdates();
    offered.controller.retry();
    await settle();
    expect(checkVersion).toHaveBeenCalledTimes(1);
    expect(offered.controller.getState().operation).toEqual({ name: 'update-available' });
  });
});

describe('saving a known update', () => {
  it('still reports the update after a failure, and tries again', async () => {
    setNewerVersion.mockRejectedValueOnce(new Error('private'));
    const { controller } = await launch(available);
    expect(controller.getState()).toMatchObject({
      freshness: 'outdated',
      operation: { name: 'update-available' },
    });
    controller.skip();

    checkVersion.mockResolvedValue(available);
    for (const saves of [2, 2]) {
      controller.checkForUpdates();
      await settle();
      controller.skip();
      expect(setNewerVersion).toHaveBeenCalledTimes(saves);
    }
  });

  it('still confirms the version when clearing fails, and tries again', async () => {
    setNewerVersion.mockRejectedValueOnce(new Error('private'));
    const { controller } = await launch(current, { ...OLD, newerVersion: 'version-2' });
    expect(controller.getState()).toMatchObject({ isOpen: true, freshness: 'current' });
    checkVersion.mockResolvedValue(current);
    controller.checkForUpdates();
    await settle();
    expect(setNewerVersion.mock.calls).toEqual([[null], [null]]);
  });
});

describe('progress', () => {
  type Report = Parameters<Downloader['download']>[1];
  const downloading = (completedBytes: number, totalBytes: number | null = 100) => ({
    name: 'downloading',
    completedBytes,
    totalBytes,
  });

  /** Hold a first download and an installation so that a test can report on each. */
  async function hold() {
    const heldDownload = defer<Download>();
    const heldInstall = defer<InstallResult>();
    let reportDownload: Report = () => {};
    let reportInstall: Parameters<Store['install']>[1] = () => {};
    download.mockImplementation((...args) => {
      reportDownload = args[1];
      return heldDownload.promise;
    });
    install.mockImplementation((...args) => {
      reportInstall = args[1];
      return heldInstall.promise;
    });
    const app = create();
    app.controller.start();
    await settle();
    app.states.length = 0;
    return {
      ...app,
      heldDownload,
      heldInstall,
      reportDownload: (written: number, total: number | null = 100) =>
        reportDownload({ written, total }),
      reportInstall: (completedBytes: number) => reportInstall({ completedBytes, totalBytes: 100 }),
    };
  }

  async function finish(app: Awaited<ReturnType<typeof hold>>) {
    app.heldDownload.resolve(staged);
    await settle();
    app.heldInstall.resolve({ status: 'installed', installation: NEW });
    await settle();
  }

  it('limits how often it is published and delivers the last report', async () => {
    const app = await hold();
    expect(app.controller.getState().operation).toEqual(downloading(0, null));
    for (let written = 1; written <= 50; written++) app.reportDownload(written);
    expect(app.states).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(200);
    expect(app.states.map(({ operation }) => operation)).toEqual([downloading(50)]);

    // After a quiet interval the next report appears at once.
    await jest.advanceTimersByTimeAsync(200);
    app.reportDownload(60, null);
    expect(app.controller.getState().operation).toEqual(downloading(60, null));

    app.reportDownload(100);
    app.heldDownload.resolve(staged);
    await settle();
    expect(app.states.map(({ operation }) => operation)).toEqual([
      downloading(50),
      downloading(60, null),
      downloading(100),
      { name: 'processing', completedBytes: 0, totalBytes: null },
    ]);
    app.reportInstall(40);
    await jest.advanceTimersByTimeAsync(200);
    expect(app.controller.getState().operation).toEqual({
      name: 'processing',
      completedBytes: 40,
      totalBytes: 100,
    });
    await finish(app);
  });

  it('ignores reports that arrive after their step', async () => {
    const app = await hold();
    app.heldDownload.resolve(staged);
    await settle();
    app.reportDownload(99);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(app.controller.getState().operation.name).toBe('processing');
    await finish(app);
    const finished = app.controller.getState();
    app.reportInstall(99);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(app.controller.getState()).toBe(finished);
  });
});

describe('subscriptions', () => {
  it('replaces the snapshot on a change and otherwise keeps it', async () => {
    const { controller, states } = await launch(available);
    const offered = controller.getState();
    controller.retry();
    controller.start();
    expect(controller.getState()).toBe(offered);
    const copy = structuredClone(offered);
    controller.skip();
    expect(controller.getState()).not.toBe(offered);
    expect(offered).toEqual(copy);
    expect(new Set(states).size).toBe(states.length);
  });

  it('continues without listeners and serves a later one', async () => {
    recover.mockResolvedValue(OLD);
    const check = defer<VersionResult>();
    checkVersion.mockReturnValue(check.promise);
    const { controller, states, unsubscribe } = create();
    controller.start();
    unsubscribe();
    unsubscribe();
    const seen = states.length;
    check.resolve(available);
    await settle();
    expect(states).toHaveLength(seen);
    expect(controller.getState().operation).toEqual({ name: 'update-available' });

    const listener = jest.fn();
    const first = controller.subscribe(listener);
    controller.subscribe(listener);
    first();
    controller.skip();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('survives a listener that throws', async () => {
    recover.mockResolvedValue(null);
    const { controller } = create();
    controller.subscribe(() => {
      throw new Error('private');
    });
    const later = jest.fn();
    controller.subscribe(later);
    expect(controller.start).not.toThrow();
    await settle();
    expect(controller.getState()).toMatchObject({ isOpen: true, installed: installedNew });
    expect(later).toHaveBeenCalled();
  });

  it('lets a listener start the next operation', async () => {
    recover.mockResolvedValue(OLD);
    checkVersion.mockResolvedValue(available);
    const { controller, operations } = create();
    controller.subscribe(() => controller.update());
    controller.start();
    await settle();
    expect(download).toHaveBeenCalledTimes(1);
    expect(operations()).toEqual([
      'starting',
      'checking',
      'update-available',
      'downloading',
      'processing',
      'idle',
    ]);
  });
});
