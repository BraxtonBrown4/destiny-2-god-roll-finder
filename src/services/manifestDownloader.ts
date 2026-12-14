import { File, Paths, type FileHandle } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import { isManifestPath, type ManifestMetadata } from './manifestClient';

const MAX_BYTES = 512 * 1024 * 1024;
const TIMEOUT_MS = 300_000;

/** Bytes already written. A null total means indeterminate progress. */
export interface ManifestProgress {
  written: number;
  total: number | null;
}

/** Successful downloads belong to the caller until discarded. Failures contain no native details. */
export type ManifestDownload =
  | { status: 'staged'; uri: string; discard: () => boolean }
  | { status: 'busy' | 'failed' | 'cleanup-failed' };

function expectedBytes(headers: Headers) {
  const encoding = headers.get('Content-Encoding');
  if (encoding && encoding.toLowerCase() !== 'identity') return null;
  const length = headers.get('Content-Length');
  if (length === null) return null;
  const bytes = Number(length);
  if (!/^\d+$/.test(length) || bytes <= 0 || bytes > MAX_BYTES) throw new Error('Invalid length');
  return bytes;
}

function discard(file: File) {
  try {
    file.delete();
    return true;
  } catch {
    return false;
  }
}

const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_HEADER = 0x02014b50;
const DIRECTORY_END = 0x06054b50;

function signature(handle: FileHandle) {
  const bytes = handle.readBytesSync(4);
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(0, true);
}

// Check ZIP framing only. Do not unpack or interpret any game records.
function verifyArchive(handle: FileHandle, written: number) {
  if (handle.size !== written || written < 30 + 46 + 22) throw new Error('Incomplete archive');
  handle.offset = 0;
  if (signature(handle) !== LOCAL_HEADER) throw new Error('Missing ZIP header');
  const endSize = 22;
  const tailSize = Math.min(written, 65535 + endSize);
  handle.offset = written - tailSize;
  const tail = handle.readBytesSync(tailSize);
  const view = new DataView(tail.buffer, tail.byteOffset, tail.length);
  for (let i = tail.length - endSize; i >= 0; i--) {
    if (
      view.getUint32(i, true) === DIRECTORY_END &&
      view.getUint16(i + 20, true) === tail.length - i - endSize &&
      view.getUint16(i + 10, true) > 0 &&
      view.getUint32(i + 12, true) >= 46 &&
      view.getUint32(i + 16, true) + view.getUint32(i + 12, true) === written - tailSize + i
    ) {
      handle.offset = view.getUint32(i + 16, true);
      if (signature(handle) === DIRECTORY_HEADER) return;
    }
  }
  throw new Error('Missing ZIP directory');
}

async function bounded<T>(deadline: number, operation: () => Promise<T>) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Timeout');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Error>((resolve) => {
    timer = setTimeout(() => resolve(new Error('Timeout')), remaining);
  });
  try {
    const result = await Promise.race([timeout, operation()]);
    if (result instanceof Error) throw result;
    return result;
  } finally {
    clearTimeout(timer);
  }
}

type ProgressListener = (value: ManifestProgress) => void;

async function transfer(
  file: File,
  body: ReadableStream<Uint8Array>,
  total: number | null,
  deadline: number,
  progress: ProgressListener,
) {
  const handle = file.open();
  try {
    const reader = body.getReader();
    let written = 0;
    progress({ written, total });
    while (true) {
      const chunk = await bounded(deadline, () => reader.read());
      if (chunk.done) break;
      written += chunk.value.byteLength;
      if (written > (total ?? MAX_BYTES)) throw new Error('Oversized download');
      handle.writeBytesSync(chunk.value);
      progress({ written, total });
    }
    if (total !== null && total !== written) throw new Error('Truncated download');
    verifyArchive(handle, written);
  } finally {
    handle.close();
  }
}

export class ManifestDownloader {
  static #busy = false;
  static #sequence = 0;

  async download(
    { contentPath }: ManifestMetadata,
    progress: ProgressListener,
  ): Promise<ManifestDownload> {
    if (ManifestDownloader.#busy) return { status: 'busy' };
    if (!isManifestPath(contentPath)) return { status: 'failed' };
    ManifestDownloader.#busy = true;
    const controller = new AbortController();
    let owned: File | undefined;
    const deadline = Date.now() + TIMEOUT_MS;
    try {
      const response = await bounded(deadline, () =>
        expoFetch('https://www.bungie.net' + contentPath, {
          credentials: 'omit',
          redirect: 'error',
          signal: controller.signal,
        }),
      );
      if (response.status !== 200 || !response.body) return { status: 'failed' };
      const total = expectedBytes(response.headers);
      const file = new File(
        Paths.cache,
        `manifest-${Date.now()}-${ManifestDownloader.#sequence++}.content`,
      );
      file.create({ overwrite: false });
      owned = file;
      await transfer(file, response.body, total, deadline, progress);
      return { status: 'staged', uri: file.uri, discard: () => discard(file) };
    } catch {
      return { status: owned && !discard(owned) ? 'cleanup-failed' : 'failed' };
    } finally {
      controller.abort();
      ManifestDownloader.#busy = false;
    }
  }
}
