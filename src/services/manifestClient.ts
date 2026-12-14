import { fetch as expoFetch } from 'expo/fetch';

const MANIFEST_ENDPOINT = 'https://www.bungie.net/Platform/Destiny2/Manifest/';
const REQUEST_TIMEOUT_MS = 5_000;
const RETRY_DELAY_MS = 250;
const BUNGIE_SUCCESS_CODE = 1;
const SQLITE_CONTENT_PATH = /^\/(?:[a-z\d_-][a-z\d_.-]*\/)*[a-z\d_-][a-z\d_.-]*\.content$/i;

type ManifestRequest = (
  url: string,
  options: {
    method: 'GET';
    headers: Record<string, string>;
    credentials: 'omit';
    redirect: 'error';
    signal: AbortSignal;
  },
) => Promise<Pick<Response, 'ok' | 'status' | 'text'> & { headers: Pick<Headers, 'has'> }>;

/** Supplies caller-owned configuration and an optional replacement transport. */
export interface ManifestClientOptions {
  apiKey?: string;
  request?: ManifestRequest;
}

/** The opaque Bungie version and English SQLite archive path. */
export interface ManifestMetadata {
  version: string;
  contentPath: string;
}

type TransientFailure = 'network' | 'timeout' | 'http';
type MetadataFailure =
  | { status: 'malformed' }
  | { status: 'unavailable'; reason: TransientFailure | 'missing-key' | 'bungie' };

/** The validated metadata or a failure suitable for the caller to surface. */
export type ManifestMetadataResult =
  { status: 'available'; metadata: ManifestMetadata } | MetadataFailure;

/** The result of comparing verified metadata with the installed Manifest version. */
export type ManifestVersionResult =
  | { status: 'current' | 'update-available' | 'not-installed'; metadata: ManifestMetadata }
  | MetadataFailure;

type AttemptResult = ManifestMetadataResult | { status: 'retryable'; reason: TransientFailure };

/** Restricts archive requests to root-relative Bungie content paths. */
export function isManifestPath(path: unknown): path is string {
  return typeof path === 'string' && SQLITE_CONTENT_PATH.test(path);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMetadata(body: string): ManifestMetadataResult {
  let envelope: unknown;
  try {
    envelope = JSON.parse(body);
  } catch {
    return { status: 'malformed' };
  }

  if (!isRecord(envelope) || !Number.isInteger(envelope.ErrorCode)) {
    return { status: 'malformed' };
  }
  if (envelope.ErrorCode !== BUNGIE_SUCCESS_CODE) {
    return { status: 'unavailable', reason: 'bungie' };
  }
  if (!isRecord(envelope.Response) || !isRecord(envelope.Response.mobileWorldContentPaths)) {
    return { status: 'malformed' };
  }

  const { version, mobileWorldContentPaths } = envelope.Response;
  const contentPath = mobileWorldContentPaths.en;
  if (typeof version !== 'string' || version.trim() === '' || !isManifestPath(contentPath)) {
    return { status: 'malformed' };
  }

  return { status: 'available', metadata: { version, contentPath } };
}

export class ManifestClient {
  readonly #apiKey: string | undefined;
  readonly #request: ManifestRequest;

  constructor({ apiKey, request = expoFetch }: ManifestClientOptions) {
    this.#apiKey = apiKey?.trim();
    this.#request = request;
  }

  async getMetadata(): Promise<ManifestMetadataResult> {
    if (!this.#apiKey) {
      return { status: 'unavailable', reason: 'missing-key' };
    }

    const firstAttempt = await this.requestWithTimeout(this.#apiKey);
    if (firstAttempt.status !== 'retryable') {
      return firstAttempt;
    }

    await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    const lastAttempt = await this.requestWithTimeout(this.#apiKey);
    if (lastAttempt.status === 'retryable') {
      return { status: 'unavailable', reason: lastAttempt.reason };
    }
    return lastAttempt;
  }

  async checkVersion(installedVersion: string | null): Promise<ManifestVersionResult> {
    const result = await this.getMetadata();
    if (result.status !== 'available') {
      return result;
    }

    const { metadata } = result;
    if (installedVersion === null) {
      return { status: 'not-installed', metadata };
    }

    const status = metadata.version === installedVersion ? 'current' : 'update-available';
    return { status, metadata };
  }

  private async requestWithTimeout(apiKey: string): Promise<AttemptResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Bound the fetch and body read even if the transport is slow to handle abort.
    const timeout = new Promise<AttemptResult>((resolve) => {
      timer = setTimeout(
        () => resolve({ status: 'retryable', reason: 'timeout' }),
        REQUEST_TIMEOUT_MS,
      );
    });

    try {
      return await Promise.race([timeout, this.requestMetadata(apiKey, controller.signal)]);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  private async requestMetadata(apiKey: string, signal: AbortSignal): Promise<AttemptResult> {
    try {
      const response = await this.#request(MANIFEST_ENDPOINT, {
        method: 'GET',
        headers: { Accept: 'application/json', 'X-API-Key': apiKey },
        credentials: 'omit',
        redirect: 'error',
        signal,
      });
      if (!response.ok) {
        const isTransient =
          response.status === 408 || (response.status >= 500 && response.status < 600);
        if (isTransient && !response.headers.has('Retry-After')) {
          return { status: 'retryable', reason: 'http' };
        }
        return { status: 'unavailable', reason: 'http' };
      }

      return parseMetadata(await response.text());
    } catch {
      return { status: 'retryable', reason: 'network' };
    }
  }
}
