const MAX_ENTRIES = 100;
const SEVERITIES = ['debug', 'info', 'warn', 'error'] as const;
const OPERATIONS = [
  'manifest.version',
  'manifest.download',
  'manifest.process',
  'manifest.validate',
  'image.sync',
  'database.query',
  'weapon.search',
] as const;
const FAILURES = [
  'network',
  'timeout',
  'http',
  'malformed',
  'storage',
  'database',
  'unknown',
] as const;

type Severity = (typeof SEVERITIES)[number];
type Operation = (typeof OPERATIONS)[number];
type Failure = (typeof FAILURES)[number];

/** A local diagnostic containing only bounded, reviewed fields. */
export interface LogEntry {
  readonly timestamp: string;
  readonly severity: Severity;
  readonly operation: Operation;
  readonly failure?: Failure;
}

function sanitizeFailure(value: unknown): Failure {
  return FAILURES.find((category) => category === value) ?? 'unknown';
}

/** Share one instance via injection. Each developer session starts with logging disabled. */
export class DeveloperLogger {
  #enabled = false;
  readonly #entries: LogEntry[] = [];

  setDeveloperMode(enabled: boolean): void {
    this.#enabled = __DEV__ && enabled === true;
    if (!this.#enabled) {
      this.clear();
    }
  }

  /** Pass a known failure category when available. Never inspect arbitrary thrown values. */
  log(severity: Severity, operation: Operation, failure?: unknown): void {
    if (!this.#enabled || !SEVERITIES.includes(severity) || !OPERATIONS.includes(operation)) {
      return;
    }

    const entry: LogEntry = { timestamp: new Date().toISOString(), severity, operation };
    if (this.#entries.length === MAX_ENTRIES) {
      this.#entries.shift();
    }
    this.#entries.push(
      failure === undefined && severity !== 'error'
        ? entry
        : { ...entry, failure: sanitizeFailure(failure) },
    );
  }

  snapshot(): readonly LogEntry[] {
    return this.#enabled ? this.#entries.map((entry) => ({ ...entry })) : [];
  }

  clear(): void {
    this.#entries.length = 0;
  }
}
