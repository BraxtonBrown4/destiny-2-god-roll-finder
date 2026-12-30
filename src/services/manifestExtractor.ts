import { File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import { Gunzip } from 'fflate';

const MAX_DATABASE_BYTES = 1024 * 1024 * 1024;
/** Left free so that the app and iOS can still write their own files. */
const RESERVED_DISK_BYTES = 50 * 1024 * 1024;
/** Deflate expands at most about 1,032 times, so one chunk yields less than 17 MiB. */
const CHUNK_BYTES = 16 * 1024;
/** A deflate block without output spans at most 64 KiB, so a longer silence is not valid data. */
const MAX_SILENT_CHUNKS = 8;

const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_HEADER = 0x02014b50;
const DIRECTORY_END = 0x06054b50;
const DESCRIPTOR = 0x08074b50;
const LOCAL_BYTES = 30;
const DIRECTORY_BYTES = 46;
const END_BYTES = 22;
const MAX_FIELD_BYTES = 0xffff;

const STORED = 0;
const DEFLATED = 8;
const DESCRIPTOR_FLAG = 0x0008;
/** Compression level hints, data descriptor and UTF-8 name. Other flags mean encrypted or patched data. */
const SUPPORTED_FLAGS = 0x0006 | DESCRIPTOR_FLAG | 0x0800;

/** Database bytes written so far and the size that the archive declares. */
export interface ExtractionProgress {
  completedBytes: number;
  totalBytes: number;
}

/** Failures contain no native details. Invalid archives need a new download. */
export type ManifestExtraction =
  { status: 'extracted'; bytes: number } | { status: 'failed'; reason: 'invalid' | 'storage' };

class InvalidArchiveError extends Error {}

function check(condition: boolean): asserts condition {
  if (!condition) throw new InvalidArchiveError();
}

async function readFields(handle: FileHandle, offset: number, length: number) {
  handle.offset = offset;
  const bytes = await handle.readBytes(length);
  check(bytes.length === length);
  return new DataView(bytes.buffer, bytes.byteOffset, length);
}

function readName(view: DataView, offset: number, length: number) {
  let name = '';
  for (let i = 0; i < length; i++) name += String.fromCharCode(view.getUint8(offset + i));
  return name;
}

interface ArchiveEntry {
  method: number;
  crc: number;
  compressedBytes: number;
  totalBytes: number;
  dataOffset: number;
}

async function findDirectory(archive: FileHandle) {
  const { size } = archive;
  if (size === null) throw new Error('Unreadable archive');
  check(size > LOCAL_BYTES + DIRECTORY_BYTES + END_BYTES);
  const tailBytes = Math.min(size, MAX_FIELD_BYTES + END_BYTES);
  const tail = await readFields(archive, size - tailBytes, tailBytes);
  let end = tailBytes - END_BYTES;
  while (
    end >= 0 &&
    (tail.getUint32(end, true) !== DIRECTORY_END ||
      tail.getUint16(end + 20, true) !== tailBytes - end - END_BYTES)
  ) {
    end--;
  }
  check(end >= 0);
  // One disk that holds one entry.
  check(tail.getUint32(end + 4, true) === 0);
  check(tail.getUint16(end + 8, true) === 1 && tail.getUint16(end + 10, true) === 1);
  const bytes = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  check(bytes >= DIRECTORY_BYTES && bytes <= DIRECTORY_BYTES + 3 * MAX_FIELD_BYTES);
  // ZIP64 puts more records in this gap, so it fails here. Files under the limit never need it.
  check(offset + bytes === size - tailBytes + end);
  return { offset, bytes };
}

function checkFlags(flags: number) {
  check((flags & ~SUPPORTED_FLAGS) === 0);
}

/** The directory is authoritative. The local header and data must agree with it and fill the file. */
async function readEntry(archive: FileHandle): Promise<ArchiveEntry> {
  const directory = await findDirectory(archive);
  const entry = await readFields(archive, directory.offset, directory.bytes);
  check(entry.getUint32(0, true) === DIRECTORY_HEADER);
  checkFlags(entry.getUint16(8, true));
  const method = entry.getUint16(10, true);
  const crc = entry.getUint32(16, true);
  const compressedBytes = entry.getUint32(20, true);
  const totalBytes = entry.getUint32(24, true);
  const nameBytes = entry.getUint16(28, true);
  const optionalBytes = entry.getUint16(30, true) + entry.getUint16(32, true);
  const attributes = entry.getUint32(38, true);
  check(directory.bytes === DIRECTORY_BYTES + nameBytes + optionalBytes);
  // The entry starts the file, on the first disk.
  check(entry.getUint16(34, true) === 0 && entry.getUint32(42, true) === 0);
  check(method === DEFLATED || (method === STORED && compressedBytes === totalBytes));
  check(compressedBytes > 0 && totalBytes > 0 && totalBytes <= MAX_DATABASE_BYTES);
  // Unix file types other than "unset" and "regular file" include links and directories.
  check([0, 8].includes(attributes >>> 28) && (attributes & 0x10) === 0);
  const name = readName(entry, DIRECTORY_BYTES, nameBytes);
  // The name is never used as a path. A single plain filename is still the only expected form.
  check(/^[^/\\:\0]+$/.test(name) && name !== '.' && name !== '..');

  const local = await readFields(archive, 0, LOCAL_BYTES + nameBytes);
  check(local.getUint32(0, true) === LOCAL_HEADER);
  const flags = local.getUint16(6, true);
  checkFlags(flags);
  check(local.getUint16(8, true) === method && local.getUint16(26, true) === nameBytes);
  check(readName(local, LOCAL_BYTES, nameBytes) === name);
  const dataOffset = LOCAL_BYTES + nameBytes + local.getUint16(28, true);
  const dataEnd = dataOffset + compressedBytes;
  let sizes = local;
  let sizesOffset = 14;
  if (flags & DESCRIPTOR_FLAG) {
    // Streaming writers put the checksum and sizes after the data, with an optional signature.
    const bytes = directory.offset - dataEnd;
    check(bytes === 12 || bytes === 16);
    sizes = await readFields(archive, dataEnd, bytes);
    sizesOffset = bytes - 12;
    check(sizesOffset === 0 || sizes.getUint32(0, true) === DESCRIPTOR);
  } else {
    check(dataEnd === directory.offset);
  }
  check(sizes.getUint32(sizesOffset, true) === crc);
  check(sizes.getUint32(sizesOffset + 4, true) === compressedBytes);
  check(sizes.getUint32(sizesOffset + 8, true) === totalBytes);
  return { method, crc, compressedBytes, totalBytes, dataOffset };
}

function createCrcTable() {
  const table = new Int32Array(256);
  for (let index = 0; index < table.length; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value;
  }
  return table;
}

const CRC_TABLE = createCrcTable();

function updateCrc(crc: number, bytes: Uint8Array) {
  let value = crc;
  // An indexed loop is several times faster than for...of here.
  for (let i = 0; i < bytes.length; i++) {
    value = CRC_TABLE[(value ^ bytes[i]) & 0xff] ^ (value >>> 8);
  }
  return value;
}

const GZIP_HEADER = new Uint8Array([0x1f, 0x8b, DEFLATED, 0, 0, 0, 0, 0, 0, 0]);
const GZIP_TRAILER_BYTES = 8;

/**
 * Inflates raw deflate data. fflate reports where a stream ends only for gzip members, so the data
 * is framed as one member with a second header behind it. That exposes missing and extra bytes.
 */
class DeflateStream {
  #output: Uint8Array[] = [];
  #nextMember: number | null = null;
  readonly #stream = new Gunzip((bytes) => this.#output.push(bytes));

  constructor() {
    this.#stream.onmember = (offset) => {
      this.#nextMember ??= offset;
    };
    this.#push(GZIP_HEADER);
  }

  #push(bytes: Uint8Array) {
    this.#output = [];
    try {
      this.#stream.push(bytes);
    } catch {
      throw new InvalidArchiveError();
    }
    return this.#output;
  }

  inflate(bytes: Uint8Array) {
    return this.#push(bytes);
  }

  finish(compressedBytes: number) {
    this.#push(new Uint8Array(GZIP_TRAILER_BYTES));
    this.#push(GZIP_HEADER);
    check(this.#nextMember === GZIP_HEADER.length + compressedBytes + GZIP_TRAILER_BYTES);
  }
}

type ProgressListener = (progress: ExtractionProgress) => void;

async function writeEntry(
  archive: FileHandle,
  target: FileHandle,
  entry: ArchiveEntry,
  onProgress: ProgressListener,
) {
  const { compressedBytes, totalBytes } = entry;
  const deflate = entry.method === DEFLATED ? new DeflateStream() : null;
  let remaining = compressedBytes;
  let completedBytes = 0;
  let silentChunks = 0;
  let crc = -1;
  archive.offset = entry.dataOffset;
  onProgress({ completedBytes, totalBytes });
  while (remaining > 0) {
    // Asynchronous reads and writes leave the JavaScript thread free between chunks.
    const chunk = await archive.readBytes(Math.min(remaining, CHUNK_BYTES));
    check(chunk.length > 0);
    remaining -= chunk.length;
    silentChunks++;
    for (const output of deflate ? deflate.inflate(chunk) : [chunk]) {
      if (output.length === 0) continue;
      silentChunks = 0;
      check(completedBytes + output.length <= totalBytes);
      crc = updateCrc(crc, output);
      await target.writeBytes(output);
      completedBytes += output.length;
      onProgress({ completedBytes, totalBytes });
    }
    check(silentChunks <= MAX_SILENT_CHUNKS);
  }
  deflate?.finish(compressedBytes);
  check(completedBytes === totalBytes && ~crc >>> 0 === entry.crc);
  if (target.size !== totalBytes) throw new Error('Incomplete write');
}

function createTarget(uri: string, bytes: number) {
  // On iOS, create() would replace a directory at this path.
  if (Paths.info(uri).exists) throw new Error('Target exists');
  if (!(Paths.availableDiskSpace >= bytes + RESERVED_DISK_BYTES)) throw new Error('Disk full');
  const file = new File(uri);
  file.create({ overwrite: false });
  return file;
}

export class ManifestExtractor {
  /**
   * Extracts the only file in a ZIP archive to a new file at `targetUri`. The caller owns the
   * archive and, after success, the target. A failure removes only a target created by this call.
   */
  async extract(
    archiveUri: string,
    targetUri: string,
    onProgress: ProgressListener,
  ): Promise<ManifestExtraction> {
    let owned: File | undefined;
    try {
      const archive = new File(archiveUri).open(FileMode.ReadOnly);
      try {
        const entry = await readEntry(archive);
        owned = createTarget(targetUri, entry.totalBytes);
        const target = owned.open(FileMode.WriteOnly);
        try {
          await writeEntry(archive, target, entry, onProgress);
        } finally {
          target.close();
        }
        return { status: 'extracted', bytes: entry.totalBytes };
      } finally {
        archive.close();
      }
    } catch (error) {
      try {
        owned?.delete();
      } catch {
        // The result has no cleanup status. An unregistered file is removed at the next launch.
      }
      return {
        status: 'failed',
        reason: error instanceof InvalidArchiveError ? 'invalid' : 'storage',
      };
    }
  }
}
