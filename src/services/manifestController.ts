import type { ManifestInstallation } from '../repositories/appStateRepository';
import type { DeveloperLogger } from '../utils/logger';
import type { ManifestClient, ManifestMetadata } from './manifestClient';
import type { ManifestDownloader } from './manifestDownloader';
import type { ManifestArchive, ManifestInstallFailure, ManifestStore } from './manifestStore';

const PROGRESS_INTERVAL_MS = 200;

/** Whether the installed data is known to match Bungie's version. Unverified claims neither way. */
export type ManifestFreshness = 'current' | 'outdated' | 'unverified';

/**
 * What did not work: opening the app's own data, reaching or reading Bungie's version, completing
 * the download, unusable downloaded data, or saving it, which may need free space.
 */
export type ManifestFailure = 'start' | 'check' | 'download' | ManifestInstallFailure;

/**
 * Bytes completed so far. A null total means that no percentage is known. Processing continues
 * after it reaches its total, because validation has no measurable progress.
 */
export interface ManifestOperationProgress {
  readonly completedBytes: number;
  readonly totalBytes: number | null;
}

/** What the controller is doing or waiting for. Each name permits only the commands it needs. */
export type ManifestOperation =
  | { readonly name: 'starting' | 'checking' | 'update-available' | 'idle' }
  | ({ readonly name: 'downloading' | 'processing' } & ManifestOperationProgress)
  | { readonly name: 'failed'; readonly failure: ManifestFailure; readonly canSkip: boolean };

/** An immutable snapshot, replaced on every change. */
export interface ManifestState {
  /** Whether startup has let the user into the app. Stays true once set. */
  readonly isOpen: boolean;
  readonly freshness: ManifestFreshness;
  readonly operation: ManifestOperation;
  /** The usable Manifest with its ISO 8601 installation time, or null when there is none. */
  readonly installed: { readonly version: string; readonly installedAt: string } | null;
}

/** The collaborators a controller needs. */
export interface ManifestControllerOptions {
  client: Pick<ManifestClient, 'checkVersion'>;
  downloader: Pick<ManifestDownloader, 'download'>;
  /**
   * Opens the application database and creates the app's store. Opening can fail, so it belongs to
   * startup. It is called again only after a rejection.
   */
  openStore: () => Promise<Pick<ManifestStore, 'recover' | 'install' | 'setNewerVersion'>>;
  logger: Pick<DeveloperLogger, 'log'>;
}

/** Publishes the first report at once, then at most one per interval, and always the last one. */
class ProgressReporter {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: ManifestOperationProgress | undefined;
  private isStopped = false;

  constructor(private readonly publish: (progress: ManifestOperationProgress) => void) {}

  report(progress: ManifestOperationProgress): void {
    if (this.isStopped) return;
    this.pending = progress;
    if (this.timer === undefined) this.flush();
  }

  /** Publish a waiting report and ignore any that arrive late. */
  stop(): void {
    this.isStopped = true;
    clearTimeout(this.timer);
    if (this.pending) this.publish(this.pending);
  }

  private flush(): void {
    const { pending } = this;
    this.timer = undefined;
    if (!pending) return;
    this.pending = undefined;
    this.timer = setTimeout(() => this.flush(), PROGRESS_INTERVAL_MS);
    this.publish(pending);
  }
}

/**
 * Coordinates the version check, download and installation for startup and Settings. Create one per
 * app. Commands return at once, never throw, and do nothing when the current operation does not
 * permit them, so results appear only in the state. They are bound and can be passed as handlers.
 */
export class ManifestController {
  private readonly client: ManifestControllerOptions['client'];
  private readonly downloader: ManifestControllerOptions['downloader'];
  private readonly openStore: ManifestControllerOptions['openStore'];
  private readonly logger: ManifestControllerOptions['logger'];
  private readonly listeners = new Set<() => void>();
  private state: ManifestState = {
    isOpen: false,
    freshness: 'unverified',
    operation: { name: 'starting' },
    installed: null,
  };
  private isStarted = false;
  private store: Awaited<ReturnType<ManifestControllerOptions['openStore']>> | undefined;
  /** The newer version saved with the installation, which can lag behind the state. */
  private savedNewerVersion: string | null = null;
  private available: ManifestMetadata | undefined;
  /** What Retry runs. A launch that fails to open stays on this first step. */
  private repeatOperation = () => this.open();

  constructor({ client, downloader, openStore, logger }: ManifestControllerOptions) {
    this.client = client;
    this.downloader = downloader;
    this.openStore = openStore;
    this.logger = logger;
  }

  /** The latest snapshot, which is the same object until something changes. */
  readonly getState = (): ManifestState => this.state;

  /** Call the listener after every change until the returned function is called. */
  readonly subscribe = (listener: () => void): (() => void) => {
    const entry = () => listener();
    this.listeners.add(entry);
    return () => {
      this.listeners.delete(entry);
    };
  };

  /** Recover the installed Manifest and check its version. Runs once, so remounting is safe. */
  readonly start = (): void => {
    if (this.isStarted) return;
    this.isStarted = true;
    this.run(this.repeatOperation);
  };

  /** Check again from an idle app, which stays open. */
  readonly checkForUpdates = (): void => {
    if (this.state.operation.name === 'idle') this.run(() => this.check(false));
  };

  /** Install the update that was offered. */
  readonly update = (): void => {
    const { available } = this;
    if (this.state.operation.name === 'update-available' && available) {
      this.run(() => this.install(available));
    }
  };

  /** Continue with the installed Manifest after an offer or a failure. */
  readonly skip = (): void => {
    const { operation } = this.state;
    if (operation.name === 'update-available' || (operation.name === 'failed' && operation.canSkip))
      this.publish({ isOpen: true, operation: { name: 'idle' } });
  };

  /** Repeat the failed operation. An installation gets fresh metadata first. */
  readonly retry = (): void => {
    if (this.state.operation.name === 'failed') this.run(this.repeatOperation);
  };

  /** Each operation leaves the permitted state before its first await, so only one can run. */
  private run(operation: () => Promise<void>): void {
    operation().catch(() => {
      this.logger.log('error', 'manifest.process', 'unknown');
      const { name } = this.state.operation;
      this.fail(name === 'starting' ? 'start' : name === 'checking' ? 'check' : 'download');
    });
  }

  private async open(): Promise<void> {
    this.publish({ operation: { name: 'starting' } });
    const installation = await (await this.getStore()).recover();
    if (installation) {
      this.savedNewerVersion = installation.newerVersion;
      this.publishInstallation(installation, {
        freshness: installation.newerVersion === null ? 'unverified' : 'outdated',
      });
    }
    await this.check(false);
  }

  /** Offer an update, or install it at once if the user already chose it or has no data. */
  private async check(isUpdateChosen: boolean): Promise<void> {
    this.repeatOperation = () => this.check(isUpdateChosen);
    this.publish({ operation: { name: 'checking' } });
    const result = await this.client.checkVersion(this.state.installed?.version ?? null);
    switch (result.status) {
      case 'current':
        await this.saveNewerVersion(null);
        this.publish({ isOpen: true, freshness: 'current', operation: { name: 'idle' } });
        return;
      case 'update-available':
        await this.saveNewerVersion(result.metadata.version);
        if (isUpdateChosen) return this.install(result.metadata);
        this.available = result.metadata;
        this.publish({ freshness: 'outdated', operation: { name: 'update-available' } });
        return;
      case 'not-installed':
        return this.install(result.metadata);
      case 'malformed':
      case 'unavailable':
        this.logger.log(
          'error',
          'manifest.version',
          result.status === 'malformed' ? 'malformed' : result.reason,
        );
        this.fail('check');
    }
  }

  private async install(metadata: ManifestMetadata): Promise<void> {
    this.repeatOperation = () => this.check(true);
    const download = await this.track('downloading', (report) =>
      this.downloader.download(metadata, ({ written, total }) =>
        report({ completedBytes: written, totalBytes: total }),
      ),
    );
    if (download.status !== 'staged') {
      this.logger.log(
        'error',
        'manifest.download',
        download.status === 'cleanup-failed' ? 'storage' : 'unknown',
      );
      this.fail('download');
      return;
    }

    const { uri, discard } = download;
    const archive: ManifestArchive = { uri, version: metadata.version, discard };
    const result = await this.track('processing', async (report) =>
      (await this.getStore()).install(archive, report),
    ).catch(() => ({ status: 'busy' }) as const);
    if (result.status === 'installed') {
      this.savedNewerVersion = null;
      this.publishInstallation(result.installation, {
        isOpen: true,
        freshness: 'current',
        operation: { name: 'idle' },
      });
      return;
    }
    // A store that did not take the archive leaves it here.
    if (result.status === 'busy') this.discard(archive);
    this.fail(result.status === 'failed' ? result.reason : 'storage');
  }

  private async getStore() {
    this.store ??= await this.openStore();
    return this.store;
  }

  private async track<Result>(
    name: 'downloading' | 'processing',
    operation: (report: (progress: ManifestOperationProgress) => void) => Promise<Result>,
  ): Promise<Result> {
    const reporter = new ProgressReporter((progress) =>
      this.publish({ operation: { name, ...progress } }),
    );
    reporter.report({ completedBytes: 0, totalBytes: null });
    try {
      return await operation((progress) => reporter.report(progress));
    } finally {
      reporter.stop();
    }
  }

  /** Losing this record only affects the next launch, and the next check tries again. */
  private async saveNewerVersion(version: string | null): Promise<void> {
    if (version === this.savedNewerVersion) return;
    try {
      await (await this.getStore()).setNewerVersion(version);
      this.savedNewerVersion = version;
    } catch {
      this.logger.log('warn', 'manifest.version', 'database');
    }
  }

  private discard(archive: ManifestArchive): void {
    let isDiscarded = false;
    try {
      isDiscarded = archive.discard();
    } catch {
      // Report a throwing discard in the same way as one that returns false.
    }
    this.logger.log('error', 'manifest.process', isDiscarded ? 'unknown' : 'storage');
  }

  /** A failed check withdraws a confirmed version, but not a known update. */
  private fail(failure: ManifestFailure): void {
    const { freshness, installed } = this.state;
    this.publish({
      freshness: failure === 'check' && freshness === 'current' ? 'unverified' : freshness,
      operation: { name: 'failed', failure, canSkip: installed !== null },
    });
  }

  private publishInstallation(
    { manifestVersion, installedAt }: ManifestInstallation,
    change: Partial<ManifestState>,
  ): void {
    this.publish({ ...change, installed: { version: manifestVersion, installedAt } });
  }

  /** Callers publish last, because a listener can start the next operation. */
  private publish(change: Partial<ManifestState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A failing listener must not interrupt an installation or the other listeners.
        this.logger.log('error', 'manifest.process', 'unknown');
      }
    }
  }
}
