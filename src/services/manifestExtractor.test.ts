import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Zip, ZipDeflate } from 'fflate';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as nextTask } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

import { ManifestExtractor } from './manifestExtractor';
import type { ManifestInstallProgress } from './manifestStore';

jest.mock('expo-file-system', () => ({
  File: jest.fn(),
  FileMode: { ReadOnly: 'r', WriteOnly: 'w' },
  Paths: { availableDiskSpace: 0, info: jest.fn() },
}));

const MIB = 1024 * 1024;
const CHUNK_BYTES = 16 * 1024;
const RESERVED_BYTES = 50 * MIB;
const INVALID = { status: 'failed', reason: 'invalid' };
const STORAGE = { status: 'failed', reason: 'storage' };

const { File: mockFile, Paths: mockPaths } = jest.requireMock<{
  File: jest.Mock<(uri: string) => DiskFile>;
  Paths: { availableDiskSpace: number; info: jest.Mock<(uri: string) => { exists: boolean }> };
}>('expo-file-system');

let root: string;
let archiveUri: string;
let targetUri: string;
let progress: ManifestInstallProgress[];
/** Every native call in order, as `operation:mode`. A test can fail a call or change its result. */
let calls: string[];
let handles: DiskHandle[];
let intercept: (call: string, count: number) => void;
/** The mode of a handle whose size Expo cannot read. */
let unreadableSize: string | null;

function record(call: string) {
  calls.push(call);
  intercept(call, calls.filter((other) => other === call).length);
}

/** Real files behind the parts of Expo's handle that the extractor uses. */
class DiskHandle {
  offset = 0;
  closed = false;
  readonly transfers: number[] = [];

  constructor(
    readonly descriptor: number,
    readonly mode: string,
  ) {}

  get size() {
    return this.mode === unreadableSize ? null : fstatSync(this.descriptor).size;
  }

  async readBytes(length: number) {
    await nextTask();
    record('read:' + this.mode);
    const bytes = new Uint8Array(length);
    const count = readSync(this.descriptor, bytes, 0, length, this.offset);
    this.offset += count;
    this.transfers.push(length);
    return bytes.slice(0, count);
  }

  async writeBytes(bytes: Uint8Array) {
    await nextTask();
    record('write:' + this.mode);
    writeSync(this.descriptor, bytes, 0, bytes.length, this.offset);
    this.offset += bytes.length;
    this.transfers.push(bytes.length);
  }

  close() {
    if (!this.closed) closeSync(this.descriptor);
    this.closed = true;
    record('close:' + this.mode);
  }
}

class DiskFile {
  readonly path: string;

  constructor(uri: string) {
    this.path = fileURLToPath(uri);
  }

  create({ overwrite }: { overwrite: boolean }) {
    record('create');
    writeFileSync(this.path, '', { flag: overwrite ? 'w' : 'wx' });
  }

  open(mode: string) {
    record('open:' + mode);
    const handle = new DiskHandle(openSync(this.path, mode === 'r' ? 'r' : 'r+'), mode);
    handles.push(handle);
    return handle;
  }

  delete() {
    record('delete');
    rmSync(this.path);
  }
}

/** Varied text that needs several compressed chunks, like serialized definitions. */
function sampleData(length: number) {
  const bytes = new Uint8Array(length);
  let state = 34;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 48271) + 11) >>> 0;
    bytes[i] = 97 + ((state >>> 16) % 20);
  }
  return bytes;
}

const small = sampleData(2000);
const large = sampleData(400_000);

interface ArchiveOptions {
  name?: string;
  stored?: boolean;
  compressed?: Uint8Array;
  crc?: number;
  totalBytes?: number;
  descriptor?: 'signed' | 'unsigned';
  localExtra?: number;
  comment?: string;
}

/** Offsets of the records in a built archive, for tests that change single fields. */
interface Archive {
  bytes: Buffer;
  directory: number;
  end: number;
}

function buildArchive(data: Uint8Array, options: ArchiveOptions = {}): Archive {
  const name = Buffer.from(options.name ?? 'fixture.content');
  const compressed = options.compressed ?? (options.stored ? data : deflateRawSync(data));
  const sizes = Buffer.alloc(12);
  sizes.writeUInt32LE(options.crc ?? crc32(data), 0);
  sizes.writeUInt32LE(compressed.length, 4);
  sizes.writeUInt32LE(options.totalBytes ?? data.length, 8);

  // Version, flags, method, time and date are the same in both headers.
  const common = Buffer.alloc(10);
  common.writeUInt16LE(20, 0);
  common.writeUInt16LE(options.descriptor ? 8 : 0, 2);
  common.writeUInt16LE(options.stored ? 0 : 8, 4);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  common.copy(local, 4);
  if (!options.descriptor) sizes.copy(local, 14);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(options.localExtra ?? 0, 28);
  const signature = Buffer.from(options.descriptor === 'signed' ? [0x50, 0x4b, 7, 8] : []);
  const descriptor = options.descriptor ? [signature, sizes] : [];
  const body = [local, name, Buffer.alloc(options.localExtra ?? 0), compressed, ...descriptor];
  const directory = Buffer.concat(body).length;

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  common.copy(central, 6);
  sizes.copy(central, 16);
  central.writeUInt16LE(name.length, 28);

  const comment = Buffer.from(options.comment ?? '');
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(directory, 16);
  end.writeUInt16LE(comment.length, 20);
  return {
    bytes: Buffer.concat([...body, central, name, end, comment]),
    directory,
    end: directory + central.length + name.length,
  };
}

async function extract(bytes: Uint8Array) {
  writeFileSync(new URL(archiveUri), bytes);
  const result = await new ManifestExtractor().extract(archiveUri, targetUri, (value) =>
    progress.push(value),
  );
  // Every outcome leaves the caller's archive unchanged and all files closed.
  expect(readFileSync(new URL(archiveUri)).equals(bytes)).toBe(true);
  expect(handles.every(({ closed }) => closed)).toBe(true);
  return result;
}

const readTarget = () => readFileSync(new URL(targetUri));
const targetExists = () => existsSync(new URL(targetUri));

async function expectRejected(bytes: Uint8Array) {
  expect(await extract(bytes)).toEqual(INVALID);
  expect(targetExists()).toBe(false);
}

/** Reject an archive from its headers alone, before a target file is created. */
async function expectRejectedBeforeWriting(bytes: Uint8Array) {
  await expectRejected(bytes);
  expect(calls).not.toContain('create');
}

function failOn(call: string, count = 1) {
  intercept = (actual, actualCount) => {
    if (actual === call && actualCount === count) throw new Error('private path');
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'manifest-extractor-'));
  archiveUri = pathToFileURL(join(root, 'archive.content')).href;
  targetUri = pathToFileURL(join(root, 'target.sqlite')).href;
  progress = [];
  calls = [];
  handles = [];
  intercept = () => {};
  unreadableSize = null;
  mockFile.mockImplementation((uri) => new DiskFile(uri));
  mockPaths.availableDiskSpace = 2048 * MIB;
  mockPaths.info.mockImplementation((uri) => ({ exists: existsSync(new URL(uri)) }));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('valid archives', () => {
  it.each<{ label: string; data: Uint8Array; options: ArchiveOptions }>([
    { label: 'one deflated chunk', data: small, options: {} },
    { label: 'many deflated chunks', data: large, options: {} },
    { label: 'many stored chunks', data: large, options: { stored: true } },
    { label: 'a signed data descriptor', data: large, options: { descriptor: 'signed' } },
    { label: 'an unsigned data descriptor', data: large, options: { descriptor: 'unsigned' } },
    {
      label: 'a stored file with a data descriptor',
      data: small,
      options: { stored: true, descriptor: 'signed' },
    },
    { label: 'a local extra field', data: small, options: { localExtra: 28 } },
    { label: 'an archive comment', data: small, options: { comment: 'Synthetic fixture' } },
    { label: 'a UTF-8 filename', data: small, options: { name: 'fixture-é.content' } },
    {
      label: 'stored deflate blocks larger than a chunk',
      data: large,
      options: { compressed: deflateRawSync(large, { level: 0 }) },
    },
  ])('extracts $label', async ({ data, options }) => {
    const { bytes } = buildArchive(data, options);
    expect(await extract(bytes)).toEqual({ status: 'extracted', bytes: data.length });
    expect(readTarget().equals(data)).toBe(true);
    expect(calls).not.toContain('delete');
  });

  it('extracts an archive from another streaming ZIP writer', async () => {
    const parts: Uint8Array[] = [];
    const zip = new Zip((error, part) => {
      if (error) throw error;
      parts.push(part);
    });
    const entry = new ZipDeflate('fixture.content');
    zip.add(entry);
    entry.push(large, true);
    zip.end();
    expect(await extract(Buffer.concat(parts))).toEqual({
      status: 'extracted',
      bytes: large.length,
    });
    expect(readTarget().equals(large)).toBe(true);
  });

  it('reports increasing progress from zero to the declared size', async () => {
    await extract(buildArchive(large).bytes);
    const completed = progress.map(({ completedBytes }) => completedBytes);
    expect(completed.length).toBeGreaterThan(5);
    expect(completed[0]).toBe(0);
    expect(completed.at(-1)).toBe(large.length);
    expect(completed.every((bytes, i) => i === 0 || bytes > (completed[i - 1] ?? 0))).toBe(true);
    expect(progress.every(({ totalBytes }) => totalBytes === large.length)).toBe(true);
  });

  it('lets other tasks run between chunks', async () => {
    let extracting = true;
    const observed = new Set<number>();
    const observe = async () => {
      while (extracting) {
        observed.add(progress.length);
        await nextTask();
      }
    };
    const observer = observe();
    await extract(buildArchive(large).bytes);
    extracting = false;
    await observer;
    expect(observed.size).toBeGreaterThanOrEqual(progress.length - 1);
  });

  it('bounds each read and write by the chunk size', async () => {
    const zeros = new Uint8Array(20 * MIB);
    const { bytes } = buildArchive(zeros);
    expect(await extract(bytes)).toEqual({ status: 'extracted', bytes: zeros.length });
    const [archive, target] = handles;
    // The first read covers the end of the archive, where a comment of up to 64 KiB can sit.
    expect(Math.max(...(archive?.transfers.slice(1) ?? []))).toBeLessThanOrEqual(CHUNK_BYTES);
    expect(Math.max(...(target?.transfers ?? []))).toBeLessThan(17 * MIB);
  });
});

describe('unsupported entries', () => {
  it.each([
    '../fixture.content',
    '..',
    '.',
    '/fixture.content',
    'C:fixture.content',
    'C:\\fixture.content',
    '..\\fixture.content',
    'folder/',
    'folder/fixture.content',
    'fixture\0.content',
    '',
  ])('rejects the entry name %j', async (name) => {
    await expectRejectedBeforeWriting(buildArchive(small, { name }).bytes);
  });

  it.each<{ label: string; change: (archive: Archive) => void }>([
    {
      label: 'encryption in the directory',
      change: (zip) => zip.bytes.writeUInt16LE(1, zip.directory + 8),
    },
    { label: 'encryption in the local header', change: (zip) => zip.bytes.writeUInt16LE(1, 6) },
    {
      label: 'strong encryption',
      change: (zip) => zip.bytes.writeUInt16LE(0x40, zip.directory + 8),
    },
    {
      label: 'a directory attribute',
      change: (zip) => zip.bytes.writeUInt32LE(0x10, zip.directory + 38),
    },
    {
      label: 'a Unix directory',
      change: (zip) => zip.bytes.writeUInt32LE(0x41ed0000, zip.directory + 38),
    },
    {
      label: 'a symbolic link',
      change: (zip) => zip.bytes.writeUInt32LE(0xa1ff0000, zip.directory + 38),
    },
    { label: 'a multi-disk archive', change: (zip) => zip.bytes.writeUInt16LE(1, zip.end + 4) },
    {
      label: 'an entry on another disk',
      change: (zip) => zip.bytes.writeUInt16LE(1, zip.directory + 34),
    },
    {
      label: 'a directory without entries',
      change: (zip) => zip.bytes.writeUInt32LE(0, zip.end + 8),
    },
    {
      label: 'a second entry on this disk',
      change: (zip) => zip.bytes.writeUInt16LE(2, zip.end + 8),
    },
    { label: 'a second entry in total', change: (zip) => zip.bytes.writeUInt16LE(2, zip.end + 10) },
    {
      label: 'an unsupported method',
      change: (zip) => {
        zip.bytes.writeUInt16LE(12, 8);
        zip.bytes.writeUInt16LE(12, zip.directory + 10);
      },
    },
    {
      label: 'ZIP64 sizes',
      change: (zip) => {
        zip.bytes.fill(0xff, 18, 26);
        zip.bytes.fill(0xff, zip.directory + 20, zip.directory + 28);
      },
    },
  ])('rejects $label', async ({ change }) => {
    const archive = buildArchive(small);
    change(archive);
    await expectRejectedBeforeWriting(archive.bytes);
  });

  it('accepts regular Unix file attributes', async () => {
    const archive = buildArchive(small);
    archive.bytes.writeUInt32LE(0x81a40000, archive.directory + 38);
    expect(await extract(archive.bytes)).toEqual({ status: 'extracted', bytes: small.length });
  });

  it('rejects an archive with two complete entries', async () => {
    const { bytes, directory, end } = buildArchive(small);
    const local = bytes.subarray(0, directory);
    const central = bytes.subarray(directory, end);
    const second = Buffer.from(central);
    second.writeUInt32LE(directory, 42);
    const ending = Buffer.from(bytes.subarray(end));
    ending.writeUInt32LE(0x00020002, 8);
    ending.writeUInt32LE(2 * central.length, 12);
    ending.writeUInt32LE(2 * directory, 16);
    await expectRejectedBeforeWriting(Buffer.concat([local, local, central, second, ending]));
  });

  it('rejects ZIP64 end records', async () => {
    const { bytes, end } = buildArchive(small);
    const records = Buffer.alloc(56 + 20);
    records.writeUInt32LE(0x06064b50, 0);
    records.writeUInt32LE(0x07064b50, 56);
    await expectRejectedBeforeWriting(
      Buffer.concat([bytes.subarray(0, end), records, bytes.subarray(end)]),
    );
  });
});

describe('inconsistent sizes and headers', () => {
  it.each([0, 1024 * MIB + 1])('rejects a declared size of %d bytes', async (totalBytes) => {
    await expectRejectedBeforeWriting(buildArchive(small, { totalBytes }).bytes);
  });

  it('accepts a declared size at the limit and then finds the missing data', async () => {
    await expectRejected(buildArchive(small, { totalBytes: 1024 * MIB }).bytes);
    expect(calls).toContain('create');
  });

  it('rejects a stored file whose two sizes differ', async () => {
    await expectRejectedBeforeWriting(
      buildArchive(small, { stored: true, totalBytes: small.length - 1 }).bytes,
    );
  });

  it('rejects empty compressed data', async () => {
    await expectRejectedBeforeWriting(buildArchive(small, { compressed: new Uint8Array() }).bytes);
  });

  it.each([
    { label: 'signature', offset: 0 },
    { label: 'method', offset: 8 },
    { label: 'checksum', offset: 14 },
    { label: 'compressed size', offset: 18 },
    { label: 'size', offset: 22 },
    { label: 'name length', offset: 26 },
    { label: 'extra field length', offset: 28 },
    { label: 'name', offset: 30 },
  ])('rejects a local header with another $label', async ({ offset }) => {
    const { bytes } = buildArchive(small);
    bytes[offset] = (bytes[offset] ?? 0) ^ 2;
    await expectRejectedBeforeWriting(bytes);
  });

  it.each([
    { label: 'signature', offset: -16 },
    { label: 'checksum', offset: -12 },
    { label: 'compressed size', offset: -8 },
    { label: 'size', offset: -4 },
  ])('rejects a data descriptor with another $label', async ({ offset }) => {
    const { bytes, directory } = buildArchive(small, { descriptor: 'signed' });
    bytes[directory + offset] = (bytes[directory + offset] ?? 0) ^ 1;
    await expectRejectedBeforeWriting(bytes);
  });

  it.each([
    { label: 'directory signature', part: 'directory', offset: 0 },
    { label: 'directory name length', part: 'directory', offset: 28 },
    { label: 'directory extra length', part: 'directory', offset: 30 },
    { label: 'directory comment length', part: 'directory', offset: 32 },
    { label: 'local header offset', part: 'directory', offset: 42 },
    { label: 'end signature', part: 'end', offset: 0 },
    { label: 'directory size', part: 'end', offset: 12 },
    { label: 'directory position', part: 'end', offset: 16 },
    { label: 'comment length', part: 'end', offset: 20 },
  ] as const)('rejects another $label', async ({ part, offset }) => {
    const archive = buildArchive(small);
    const position = archive[part] + offset;
    archive.bytes[position] = (archive.bytes[position] ?? 0) ^ 1;
    await expectRejectedBeforeWriting(archive.bytes);
  });

  it.each([
    { label: 'before the first header', place: 0 },
    { label: 'between the data and the directory', place: 'directory' },
    { label: 'before the end record', place: 'end' },
    { label: 'after the archive', place: 'length' },
  ] as const)('rejects extra bytes $label', async ({ place }) => {
    const archive = buildArchive(small);
    const { bytes } = archive;
    const position = place === 0 ? 0 : place === 'length' ? bytes.length : archive[place];
    const extra = Buffer.alloc(16);
    // Keep the directory reachable, so that only the extra bytes can cause the rejection.
    if (position <= archive.directory) {
      bytes.writeUInt32LE(archive.directory + extra.length, archive.end + 16);
    }
    await expectRejectedBeforeWriting(
      Buffer.concat([bytes.subarray(0, position), extra, bytes.subarray(position)]),
    );
  });

  it.each([
    { label: 'empty', bytes: () => Buffer.alloc(0) },
    { label: 'short', bytes: () => Buffer.from('PK') },
    { label: 'garbage', bytes: () => Buffer.from(sampleData(5000)) },
    { label: 'truncated at the end', bytes: () => buildArchive(large).bytes.subarray(0, -1) },
    { label: 'truncated in the data', bytes: () => buildArchive(large).bytes.subarray(0, 100_000) },
  ])('rejects $label input', async ({ bytes }) => {
    await expectRejectedBeforeWriting(bytes());
  });
});

describe('corrupt file data', () => {
  const deflated = deflateRawSync(large);

  it.each([true, false])('rejects a wrong checksum with stored data %s', async (stored) => {
    await expectRejected(buildArchive(large, { stored, crc: crc32(large) ^ 1 }).bytes);
  });

  it.each([large.length - 1, large.length + 1])(
    'rejects data that does not match a declared size of %d',
    async (totalBytes) => {
      await expectRejected(buildArchive(large, { totalBytes }).bytes);
    },
  );

  it('stops at the declared size when the data expands further', async () => {
    const zeros = new Uint8Array(20 * MIB);
    const totalBytes = 100_000;
    const crc = crc32(zeros.subarray(0, totalBytes));
    await expectRejected(buildArchive(zeros, { totalBytes, crc }).bytes);
    expect(calls.filter((call) => call === 'write:w')).toHaveLength(0);
    expect(progress).toEqual([{ completedBytes: 0, totalBytes }]);
  });

  it.each<{ label: string; compressed: () => Uint8Array }>([
    { label: 'missing its last byte', compressed: () => deflated.subarray(0, -1) },
    { label: 'followed by one byte', compressed: () => Buffer.concat([deflated, Buffer.alloc(1)]) },
    {
      label: 'followed by many bytes',
      compressed: () => Buffer.concat([deflated, Buffer.alloc(3 * CHUNK_BYTES)]),
    },
    {
      label: 'of an unknown block type',
      compressed: () => Buffer.concat([Buffer.from([7]), deflated]),
    },
    // The complete output arrives, but the block that ends the stream does not.
    { label: 'without a final block', compressed: () => deflateRawSync(large, { finishFlush: 2 }) },
    {
      label: 'split into two gzip members',
      compressed: () =>
        Buffer.concat([
          deflateRawSync(large.subarray(0, 1000)),
          Buffer.alloc(8),
          Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0]),
          deflateRawSync(large.subarray(1000)),
        ]),
    },
  ])('rejects deflate data $label', async ({ compressed }) => {
    await expectRejected(buildArchive(large, { compressed: compressed() }).bytes);
  });

  it('stops reading soon after the data stops producing output', async () => {
    // An unterminated gzip name after the stream would otherwise be buffered to the end.
    const endless = Buffer.alloc(4 * MIB, 1);
    const compressed = Buffer.concat([
      deflated,
      Buffer.alloc(8),
      Buffer.from([0x1f, 0x8b, 8, 8, 0, 0, 0, 0, 0, 0]),
      endless,
    ]);
    await expectRejected(buildArchive(large, { compressed }).bytes);
    const read = handles[0]?.transfers.reduce((sum, length) => sum + length, 0) ?? 0;
    expect(read).toBeLessThan(deflated.length + MIB);
  });
});

describe('storage failures', () => {
  const { bytes } = buildArchive(large);

  it('requires room for the database and a reserve before creating the target', async () => {
    mockPaths.availableDiskSpace = large.length + RESERVED_BYTES - 1;
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(calls).not.toContain('create');
    mockPaths.availableDiskSpace++;
    expect(await extract(bytes)).toEqual({ status: 'extracted', bytes: large.length });
  });

  it('fails when the free space is unknown', async () => {
    mockPaths.availableDiskSpace = NaN;
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(calls).not.toContain('create');
  });

  it('keeps an existing target file', async () => {
    writeFileSync(new URL(targetUri), 'existing');
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(readTarget().toString()).toBe('existing');
    expect(calls).not.toContain('create');
  });

  it('keeps a directory at the target path', async () => {
    mkdirSync(new URL(targetUri));
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(statSync(new URL(targetUri)).isDirectory()).toBe(true);
    // Expo replaces a directory on iOS, so create() must not run at all.
    expect(calls).not.toContain('create');
  });

  it('keeps a file that appears just before creation', async () => {
    intercept = (call) => {
      if (call === 'create') writeFileSync(new URL(targetUri), 'existing');
    };
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(readTarget().toString()).toBe('existing');
    expect(calls).not.toContain('delete');
  });

  it.each([
    ['open:r', 1],
    ['read:r', 1],
    ['read:r', 5],
    ['open:w', 1],
    ['write:w', 1],
    ['write:w', 3],
    ['close:w', 1],
    ['close:r', 1],
  ])('reports a %s failure at call %d and allows a retry', async (call, count) => {
    failOn(call, count);
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(targetExists()).toBe(false);
    intercept = () => {};
    expect(await extract(bytes)).toEqual({ status: 'extracted', bytes: large.length });
  });

  it('fails when the archive is missing', async () => {
    expect(await new ManifestExtractor().extract(archiveUri, targetUri, () => {})).toEqual(STORAGE);
    expect(targetExists()).toBe(false);
  });

  it.each(['r', 'w'])('fails when the size of the %s file is unknown', async (mode) => {
    unreadableSize = mode;
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(targetExists()).toBe(false);
  });

  it('rejects an archive that shrinks during extraction', async () => {
    intercept = (call, count) => {
      const [archive] = handles;
      if (call === 'read:r' && count === 5 && archive) archive.offset = bytes.length;
    };
    expect(await extract(bytes)).toEqual(INVALID);
    expect(targetExists()).toBe(false);
  });

  it('still reports the failure when the partial target cannot be removed', async () => {
    intercept = (call) => {
      if (call === 'write:w' || call === 'delete') throw new Error('private path');
    };
    expect(await extract(bytes)).toEqual(STORAGE);
    expect(targetExists()).toBe(true);
  });

  it('removes the target when the progress listener throws', async () => {
    writeFileSync(new URL(archiveUri), bytes);
    const result = await new ManifestExtractor().extract(archiveUri, targetUri, () => {
      throw new Error('listener');
    });
    expect(result).toEqual(STORAGE);
    expect(targetExists()).toBe(false);
    expect(handles.every(({ closed }) => closed)).toBe(true);
  });
});
