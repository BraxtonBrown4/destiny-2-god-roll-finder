import { Directory, File, Paths } from 'expo-file-system';

import {
  ManifestDatabase,
  ManifestDatabaseError,
  type ManifestReader,
} from '../database/manifestDatabase';
import type {
  AppStateRepository,
  ManifestInstallation,
  NewManifestInstallation,
} from '../repositories/appStateRepository';
import { ManifestSchemaRepository } from '../repositories/manifestSchemaRepository';
import type { DeveloperLogger } from '../utils/logger';

// Only names in these forms are ever deleted. The second is ManifestDownloader's.
const DATABASE_NAME = /^manifest-\d+-\d+\.db$/;
const ARCHIVE_NAME = /^manifest-\d+-\d+\.content$/;

/** Why an installation failed. Invalid data needs a new download, storage may need free space. */
export type ManifestInstallFailure = 'invalid' | 'storage';

/** Bytes extracted so far. Validation follows the last report and has no measurable progress. */
export interface ManifestInstallProgress {
  completedBytes: number;
  totalBytes: number;
}

/** The outcome of an extraction. Failures contain no native details. */
export type ManifestExtraction =
  { status: 'extracted'; bytes: number } | { status: 'failed'; reason: ManifestInstallFailure };

/**
 * Unpacks the one database in an archive to a file that does not exist yet. The caller owns the
 * archive and, after success, the target. A failure removes only a target created by that call.
 */
export interface ManifestArchiveExtractor {
  extract(
    archiveUri: string,
    targetUri: string,
    onProgress: (progress: ManifestInstallProgress) => void,
  ): Promise<ManifestExtraction>;
}

/** A staged download with the version it was requested for. */
export interface ManifestArchive {
  readonly uri: string;
  readonly version: string;
  discard(): boolean;
}

/** The outcome of an installation. A busy store leaves the archive with the caller. */
export type ManifestInstallResult =
  | { status: 'installed'; installation: ManifestInstallation }
  | { status: 'busy' }
  | { status: 'failed'; reason: ManifestInstallFailure };

/** The collaborators a store needs. */
export interface ManifestStoreOptions {
  appState: Pick<
    AppStateRepository,
    | 'listManifestInstallations'
    | 'addManifestInstallation'
    | 'setNewerManifestVersion'
    | 'deleteManifestInstallation'
  >;
  extractor: ManifestArchiveExtractor;
  logger: Pick<DeveloperLogger, 'log'>;
}

interface ActiveManifest {
  installation: ManifestInstallation;
  readonly database: ManifestDatabase;
}

/**
 * Owns the installed Manifest files and the open one. Files are never swapped: each attempt writes
 * a new file, and recording it in the application database activates it. Create one store per app.
 */
export class ManifestStore implements ManifestReader {
  private readonly directory = new Directory(Paths.document, 'manifests');
  private readonly appState: ManifestStoreOptions['appState'];
  private readonly extractor: ManifestArchiveExtractor;
  private readonly logger: ManifestStoreOptions['logger'];
  private readonly unclosedFiles = new Set<string>();
  private sequence = 0;
  private active: ActiveManifest | undefined;
  /** The installation that recovery opened, which has therefore survived a launch. */
  private recoveredId: number | undefined;
  private isStarted = false;
  private isRecovered = false;
  private recovery: Promise<ManifestInstallation | null> | undefined;
  private installing: Promise<ManifestInstallResult> | undefined;

  constructor({ appState, extractor, logger }: ManifestStoreOptions) {
    this.appState = appState;
    this.extractor = extractor;
    this.logger = logger;
  }

  /** Read from the active Manifest. A read that has started finishes on the file it started on. */
  async readAll<Row>(sql: string, ...values: readonly (string | number)[]): Promise<Row[]> {
    if (!this.active) throw new ManifestDatabaseError('unavailable');
    return this.active.database.readAll<Row>(sql, ...values);
  }

  /**
   * Open the newest usable installation, or resolve to null when there is none. Call this before
   * downloading, because the first call clears leftover archives. Rejects without deleting
   * installed files when the application database cannot be read, and can then be retried.
   */
  recover(): Promise<ManifestInstallation | null> {
    this.recovery ??= this.runRecovery().finally(() => {
      this.recovery = undefined;
    });
    return this.recovery;
  }

  /** Validate and activate an archive, then discard it. Failures keep the active Manifest. */
  async install(
    archive: ManifestArchive,
    onProgress: (progress: ManifestInstallProgress) => void,
  ): Promise<ManifestInstallResult> {
    if (this.recovery || this.installing) return { status: 'busy' };
    this.isStarted = true;
    this.installing = this.runInstall(archive, onProgress).finally(() => {
      this.installing = undefined;
    });
    return this.installing;
  }

  /**
   * Remember a newer version across launches. Pass null once the active version is confirmed as
   * current. Installing clears it. Does nothing without an active Manifest.
   */
  async setNewerVersion(version: string | null): Promise<void> {
    const { active } = this;
    if (!active) return;
    const { installationId, manifestVersion } = active.installation;
    const newerVersion = version === manifestVersion ? null : version;
    try {
      await this.appState.setNewerManifestVersion(installationId, newerVersion);
    } catch {
      this.logger.log('error', 'manifest.version', 'database');
      throw new Error('The Manifest update status could not be saved.');
    }
    active.installation = { ...active.installation, newerVersion };
  }

  private async runRecovery(): Promise<ManifestInstallation | null> {
    if (!this.isStarted) {
      // This runs before the first await, so it cannot reach an archive from a later download.
      this.isStarted = true;
      this.deleteMatchingFiles(Paths.cache, ARCHIVE_NAME);
    }
    if (!this.active) await this.installing;
    return this.active?.installation ?? this.openNewestUsable();
  }

  private async openNewestUsable(): Promise<ManifestInstallation | null> {
    let installations: ManifestInstallation[];
    try {
      installations = await this.appState.listManifestInstallations();
    } catch {
      this.logger.log('error', 'manifest.process', 'database');
      throw new Error('The installed Manifest could not be read.');
    }
    // A file without a row was never activated.
    this.deleteMatchingFiles(
      this.directory,
      DATABASE_NAME,
      new Set(installations.map(({ fileName }) => fileName)),
    );
    for (const [index, installation] of installations.entries()) {
      const database = await this.openUsable(installation);
      if (database) {
        this.active = { installation, database };
        this.recoveredId = installation.installationId;
        // Keep newer installations that failed. The cause may be temporary, so the next launch
        // tries them again, and a later installation replaces them.
        await this.remove(installations.slice(index + 1));
        break;
      }
    }
    this.isRecovered = true;
    return this.active?.installation ?? null;
  }

  private async runInstall(
    archive: ManifestArchive,
    onProgress: (progress: ManifestInstallProgress) => void,
  ): Promise<ManifestInstallResult> {
    try {
      if (!this.isRecovered) await this.openNewestUsable();
      return await this.installArchive(archive, onProgress);
    } catch {
      this.logger.log('error', 'manifest.process', 'storage');
      return { status: 'failed', reason: 'storage' };
    } finally {
      this.discard(archive);
    }
  }

  private async installArchive(
    archive: ManifestArchive,
    onProgress: (progress: ManifestInstallProgress) => void,
  ): Promise<ManifestInstallResult> {
    this.directory.create({ intermediates: true, idempotent: true });
    const file = this.createTarget();
    const fileName = file.name;
    const extraction = await this.extractor
      .extract(archive.uri, file.uri, onProgress)
      .catch(() => ({ status: 'failed', reason: 'storage' }) as const);
    if (extraction.status === 'failed') {
      const failure = extraction.reason === 'invalid' ? 'malformed' : 'storage';
      this.logger.log('error', 'manifest.process', failure);
      this.deleteDatabaseFile(fileName);
      return { status: 'failed', reason: extraction.reason };
    }

    const staged = { fileName, fileBytes: extraction.bytes };
    const database = await this.openUsable(staged);
    if (!database) {
      this.deleteDatabaseFile(fileName);
      return { status: 'failed', reason: 'invalid' };
    }

    const commit = await this.commit({
      ...staged,
      manifestVersion: archive.version,
      installedAt: new Date().toISOString(),
    });
    if (commit.status !== 'committed') {
      await this.close(fileName, database);
      // A row that may exist needs its file, so the next launch decides.
      if (commit.status === 'absent') this.deleteDatabaseFile(fileName);
      return { status: 'failed', reason: 'storage' };
    }

    // The new Manifest is active from here. Nothing below can turn success into failure.
    const previous = this.active;
    this.active = { installation: commit.installation, database };
    if (previous) await this.close(previous.installation.fileName, previous.database);
    await this.removeSuperseded(commit.installation);
    return { status: 'installed', installation: commit.installation };
  }

  private createTarget(): File {
    let file: File;
    do {
      file = new File(this.directory, `manifest-${Date.now()}-${this.sequence++}.db`);
    } while (file.exists);
    return file;
  }

  /** Open a file and check all of it, or return null after closing it. */
  private async openUsable({
    fileName,
    fileBytes,
  }: Pick<ManifestInstallation, 'fileName' | 'fileBytes'>): Promise<ManifestDatabase | null> {
    if (DATABASE_NAME.test(fileName)) {
      const file = new File(this.directory, fileName);
      const database =
        file.size === fileBytes ? await ManifestDatabase.open(file.uri).catch(() => null) : null;
      if (database) {
        if (await new ManifestSchemaRepository(database).isValid()) return database;
        await this.close(fileName, database);
      }
    }
    this.logger.log('error', 'manifest.validate', 'malformed');
    return null;
  }

  private async commit(
    installation: NewManifestInstallation,
  ): Promise<
    | { status: 'committed'; installation: ManifestInstallation }
    | { status: 'absent' }
    | { status: 'unknown' }
  > {
    try {
      return {
        status: 'committed',
        installation: await this.appState.addManifestInstallation(installation),
      };
    } catch {
      this.logger.log('error', 'manifest.process', 'database');
    }
    // The row can exist even though the statement reported an error.
    try {
      const rows = await this.appState.listManifestInstallations();
      const row = rows.find(({ fileName }) => fileName === installation.fileName);
      return row ? { status: 'committed', installation: row } : { status: 'absent' };
    } catch {
      return { status: 'unknown' };
    }
  }

  /**
   * Keep one installation to fall back to until the new one opens on the next launch. Prefer the
   * one that opened on this launch over one that has only been validated since.
   */
  private async removeSuperseded(installed: ManifestInstallation): Promise<void> {
    try {
      const others = (await this.appState.listManifestInstallations()).filter(
        ({ installationId }) => installationId !== installed.installationId,
      );
      const fallback =
        others.find(({ installationId }) => installationId === this.recoveredId) ?? others[0];
      await this.remove(others.filter((installation) => installation !== fallback));
    } catch {
      this.logger.log('warn', 'manifest.process', 'database');
    }
  }

  /** Remove each row before its file, so an interruption leaves a file that recovery can clear. */
  private async remove(installations: readonly ManifestInstallation[]): Promise<void> {
    for (const { installationId, fileName } of installations) {
      try {
        await this.appState.deleteManifestInstallation(installationId);
        this.deleteDatabaseFile(fileName);
      } catch {
        this.logger.log('warn', 'manifest.process', 'database');
      }
    }
  }

  private async close(fileName: string, database: ManifestDatabase): Promise<void> {
    try {
      await database.close().catch(() => database.close());
    } catch {
      // Leave the file for the next launch, when nothing can still have it open.
      this.unclosedFiles.add(fileName);
      this.logger.log('warn', 'manifest.process', 'database');
    }
  }

  private deleteDatabaseFile(fileName: string): void {
    if (!DATABASE_NAME.test(fileName) || this.unclosedFiles.has(fileName)) return;
    this.deleteFile(new File(this.directory, fileName));
  }

  private deleteMatchingFiles(directory: Directory, name: RegExp, kept?: Set<string>): void {
    try {
      if (!directory.exists) return;
      for (const entry of directory.list()) {
        const isRemovable =
          entry instanceof File &&
          name.test(entry.name) &&
          !kept?.has(entry.name) &&
          !this.unclosedFiles.has(entry.name);
        if (isRemovable) this.deleteFile(entry);
      }
    } catch {
      this.logger.log('warn', 'manifest.process', 'storage');
    }
  }

  private deleteFile(file: File): void {
    try {
      if (file.exists) file.delete();
    } catch {
      // Recovery tries again on the next launch.
      this.logger.log('warn', 'manifest.process', 'storage');
    }
  }

  private discard(archive: ManifestArchive): void {
    try {
      if (archive.discard()) return;
    } catch {
      // Report a throwing discard in the same way as one that returns false.
    }
    this.logger.log('warn', 'manifest.process', 'storage');
  }
}
