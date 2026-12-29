import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

/** Why the Manifest could not be opened, read or closed. */
export type ManifestDatabaseFailure = 'unavailable' | 'not-read-only' | 'query' | 'closed';

const MESSAGES: Record<ManifestDatabaseFailure, string> = {
  unavailable: 'The Manifest database is unavailable.',
  'not-read-only': 'The Manifest database could not be confirmed as read-only.',
  query: 'The Manifest database query failed.',
  closed: 'The Manifest database is closed.',
};

/** A sanitized failure. Native errors can contain paths and SQL, so they are never attached. */
export class ManifestDatabaseError extends Error {
  override readonly name = 'ManifestDatabaseError';

  constructor(
    readonly reason: ManifestDatabaseFailure,
    closeFailed = false,
  ) {
    super(closeFailed ? `${MESSAGES[reason]} Closing its connection failed.` : MESSAGES[reason]);
  }
}

/** Runs one SELECT with bound values. Manifest tables are also reachable as `manifest.<table>`. */
export interface ManifestReader {
  /** Return every row, or reject with a ManifestDatabaseError. */
  readAll<Row>(sql: string, ...values: readonly (string | number)[]): Promise<Row[]>;
}

// SQLite would read a query or fragment as its own options, end the path at %00 and keep an
// incomplete escape as literal text.
const PLAIN_FILE_URI = /^file:\/\/\/(?:[^%?#\0]|%(?!00)[\dA-Fa-f]{2})+$/;

// Expo compiles only the first statement. Requiring a query catches accidental attach, detach and
// settings changes. It is not a security boundary: mode=ro is what protects the file.
const QUERY_START = /^\s*(?:SELECT|WITH)\b/i;

const READ_ONLY_MESSAGE = 'attempt to write a readonly database';

/** Attempt a write that matches no rows, so a writable file would also keep its contents. */
async function isReadOnly(connection: SQLiteDatabase, table: string): Promise<boolean> {
  try {
    await connection.runAsync(`DELETE FROM manifest."${table.replaceAll('"', '""')}" WHERE 0`);
    return false;
  } catch (error) {
    // Locks, corruption and other failures say nothing about write access.
    return String(error).includes(READ_ONLY_MESSAGE);
  }
}

async function attachReadOnly(connection: SQLiteDatabase, fileUri: string): Promise<void> {
  await connection.runAsync('ATTACH DATABASE ? AS manifest', `${fileUri}?mode=ro&immutable=1`);
  // Views and virtual tables have no root page and cannot take the probe.
  const table = await connection.getFirstAsync<{ name: string }>(
    `SELECT name FROM manifest.sqlite_schema
     WHERE type = 'table' AND rootpage > 0 AND name NOT LIKE 'sqlite_%' LIMIT 1`,
  );
  if (!table) throw new ManifestDatabaseError('unavailable');
  // Probe before query_only, which reports the same error even when the file is writable.
  if (!(await isReadOnly(connection, table.name))) {
    throw new ManifestDatabaseError('not-read-only');
  }
  await connection.execAsync('PRAGMA query_only = ON');
}

/** A connection that SQLite itself prevents from changing the Manifest file. */
export class ManifestDatabase implements ManifestReader {
  private readonly activeReads = new Set<Promise<unknown>>();
  private isClosed = false;
  private closing: Promise<void> | undefined;

  private constructor(private readonly connection: SQLiteDatabase) {}

  /**
   * Open an existing Manifest from a plain `file:///` URI, or reject with a ManifestDatabaseError.
   * The file must not change while open because SQLite is told that it is immutable.
   */
  static async open(fileUri: string): Promise<ManifestDatabase> {
    if (!PLAIN_FILE_URI.test(fileUri)) throw new ManifestDatabaseError('unavailable');
    let connection: SQLiteDatabase;
    try {
      connection = await openDatabaseAsync(':memory:', { useNewConnection: true });
    } catch {
      throw new ManifestDatabaseError('unavailable');
    }
    try {
      await attachReadOnly(connection, fileUri);
      return new ManifestDatabase(connection);
    } catch (error) {
      const reason = error instanceof ManifestDatabaseError ? error.reason : 'unavailable';
      const closeFailed = await connection.closeAsync().then(
        () => false,
        () => true,
      );
      throw new ManifestDatabaseError(reason, closeFailed);
    }
  }

  /** Run one SELECT statement, optionally starting with WITH. */
  async readAll<Row>(sql: string, ...values: readonly (string | number)[]): Promise<Row[]> {
    if (this.isClosed) throw new ManifestDatabaseError('closed');
    if (!QUERY_START.test(sql)) throw new ManifestDatabaseError('query');
    const read = this.connection.getAllAsync<Row>(sql, ...values);
    this.activeReads.add(read);
    try {
      return await read;
    } catch {
      throw new ManifestDatabaseError('query');
    } finally {
      this.activeReads.delete(read);
    }
  }

  /** Refuse new reads, let active ones finish, then close. A failed close can be retried. */
  close(): Promise<void> {
    this.isClosed = true;
    this.closing ??= this.closeConnection();
    return this.closing;
  }

  private async closeConnection(): Promise<void> {
    await Promise.allSettled(this.activeReads);
    try {
      await this.connection.closeAsync();
    } catch {
      this.closing = undefined;
      throw new ManifestDatabaseError('unavailable', true);
    }
  }
}
