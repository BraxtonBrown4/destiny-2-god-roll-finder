import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { ManifestDownloader } from './manifestDownloader';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-file-system', () => ({ Paths: { cache: 'cache' }, File: jest.fn() }));

const metadata = { version: 'fixture', contentPath: '/en/example.content' };
const archive = new Uint8Array([
  80, 75, 3, 4, 20, 0, 0, 0, 0, 0, 106, 96, 142, 93, 238, 64, 229, 5, 7, 0, 0, 0, 7, 0, 0, 0, 1, 0,
  0, 0, 97, 102, 105, 120, 116, 117, 114, 101, 80, 75, 1, 2, 20, 3, 20, 0, 0, 0, 0, 0, 106, 96, 142,
  93, 238, 64, 229, 5, 7, 0, 0, 0, 7, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 128, 1, 0, 0, 0,
  0, 97, 80, 75, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, 47, 0, 0, 0, 38, 0, 0, 0, 0, 0,
]);
const { fetch: request } = jest.requireMock<{
  fetch: jest.Mock<(url: string, options: RequestInit) => Promise<ReturnType<typeof response>>>;
}>('expo/fetch');
const { File: mockFile } = jest.requireMock<{
  File: jest.Mock<(directory: string, name: string) => typeof file>;
}>('expo-file-system');
const progress = jest.fn();
const fail = () => {
  throw new Error('private');
};
const read = jest.fn<() => Promise<{ done: boolean; value?: Uint8Array }>>();
const bytes: number[] = [];
const handle = {
  offset: 0,
  get size() {
    return bytes.length;
  },
  close: jest.fn(),
  writeBytesSync: jest.fn((chunk: Uint8Array) => bytes.push(...chunk)),
  readBytesSync(length: number) {
    return new Uint8Array(bytes.slice(this.offset, this.offset + length));
  },
};
const file = {
  uri: 'cache/staged',
  create: jest.fn(),
  delete: jest.fn(),
  open: jest.fn(() => handle),
};
const download = () => new ManifestDownloader().download(metadata, progress);
function response(length: string | null = String(archive.length), status = 200) {
  return {
    status,
    headers: { get: (key: string) => (key === 'Content-Length' ? length : null) },
    body: { getReader: () => ({ read }) },
  };
}
function respond(...args: Parameters<typeof response>) {
  request.mockResolvedValue(response(...args));
}
beforeEach(() => {
  jest.clearAllMocks();
  bytes.length = 0;
  mockFile.mockImplementation(() => file);
  respond();
  read
    .mockReset()
    .mockResolvedValueOnce({ done: false, value: archive.slice(0, 2) })
    .mockResolvedValueOnce({ done: false, value: archive.slice(2) })
    .mockResolvedValue({ done: true });
});
afterEach(() => {
  jest.useRealTimers();
});

test.each([archive.length, null])(
  'stages exact bytes and reports measured writes with total %s',
  async (total) => {
    respond(total === null ? null : String(total));
    const result = await download();
    expect(request).toHaveBeenCalledWith('https://www.bungie.net/en/example.content', {
      redirect: 'error',
      credentials: 'omit',
      signal: expect.any(AbortSignal),
    });
    expect(mockFile).toHaveBeenCalledWith(
      'cache',
      expect.stringMatching(/^manifest-\d+-\d+\.content$/),
    );
    expect(file.create).toHaveBeenCalledWith({ overwrite: false });
    expect(bytes).toEqual([...archive]);
    expect(progress.mock.calls).toEqual(
      [0, 2, archive.length].map((written) => [{ written, total }]),
    );
    expect(handle.close).toHaveBeenCalledTimes(1);
    expect(file.delete).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'staged', uri: file.uri });
    if (result.status === 'staged') expect(result.discard()).toBe(true);
    expect(file.delete).toHaveBeenCalledTimes(1);
  },
);
test.each([
  '//evil/a.content',
  '/../a.content',
  'https://evil/a.content',
  '/a.content?token',
  '/a%2fb.content',
])('rejects %s before IO', async (contentPath) => {
  expect(await new ManifestDownloader().download({ ...metadata, contentPath }, progress)).toEqual({
    status: 'failed',
  });
  expect(request).not.toHaveBeenCalled();
  expect(mockFile).not.toHaveBeenCalled();
});
test.each(['0', '-1', '1024000000', 'unknown'])('rejects invalid length %s', async (length) => {
  respond(length);
  expect(await download()).toEqual({ status: 'failed' });
  expect(mockFile).not.toHaveBeenCalled();
});
test('rejects partial HTTP responses', async () => {
  respond(null, 206);
  expect(await download()).toEqual({ status: 'failed' });
  expect(mockFile).not.toHaveBeenCalled();
});
test('does not delete an existing file after failed creation', async () => {
  file.create.mockImplementationOnce(fail);
  expect(await download()).toEqual({ status: 'failed' });
  expect(file.delete).not.toHaveBeenCalled();
});
test('network failure allows manual retry', async () => {
  request.mockRejectedValueOnce(new Error('private'));
  expect(await download()).toEqual({ status: 'failed' });
  expect(await download()).toMatchObject({ status: 'staged' });
  expect(request).toHaveBeenCalledTimes(2);
});
test('interruptions close and remove partial files before a fresh retry', async () => {
  read
    .mockReset()
    .mockResolvedValueOnce({ done: false, value: archive.slice(0, 2) })
    .mockRejectedValueOnce(new Error('private'))
    .mockResolvedValueOnce({ done: false, value: archive })
    .mockResolvedValue({ done: true });
  expect(await download()).toEqual({ status: 'failed' });
  expect(handle.close).toHaveBeenCalled();
  expect(file.delete).toHaveBeenCalled();
  bytes.length = 0;
  expect(await download()).toMatchObject({ status: 'staged' });
  expect(mockFile.mock.calls[0]).not.toEqual(mockFile.mock.calls[1]);
});
test.each([false, true])('write error with deletion failure %s', async (cleanupFails) => {
  handle.writeBytesSync.mockImplementationOnce(fail);
  if (cleanupFails) file.delete.mockImplementationOnce(fail);
  expect(await download()).toEqual({ status: cleanupFails ? 'cleanup-failed' : 'failed' });
  expect(handle.close).toHaveBeenCalled();
  expect(file.delete).toHaveBeenCalled();
});
test.each(['1', '200'])('cleans up length mismatch %s', async (length) => {
  respond(length);
  expect(await download()).toEqual({ status: 'failed' });
  expect(file.delete).toHaveBeenCalled();
});
test.each([
  new Uint8Array(),
  new Uint8Array(120),
  archive.slice(0, -1),
  archive.slice().fill(0, 38, 42),
])('rejects malformed data %# without a length', async (value) => {
  respond(null);
  read.mockReset().mockResolvedValueOnce({ done: false, value }).mockResolvedValue({ done: true });
  expect(await download()).toEqual({ status: 'failed' });
  expect(file.delete).toHaveBeenCalled();
});
test('times out stalled body, blocks overlapping attempts and aborts transport', async () => {
  jest.useFakeTimers();
  read.mockReset().mockReturnValue(new Promise(() => {}));
  const pending = download();
  expect(await download()).toEqual({ status: 'busy' });
  await jest.advanceTimersByTimeAsync(300000);
  expect(await pending).toEqual({ status: 'failed' });
  expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  expect(file.delete).toHaveBeenCalled();
});
test.each(['open', 'close'])('cleans up on %s failure', async (operation) => {
  if (operation === 'open') file.open.mockImplementationOnce(fail);
  else handle.close.mockImplementationOnce(fail);
  expect(await download()).toEqual({ status: 'failed' });
  expect(file.delete).toHaveBeenCalledTimes(1);
});
test('late response after deadline never creates a file', async () => {
  jest.useFakeTimers();
  const late = Promise.withResolvers<ReturnType<typeof response>>();
  request.mockReturnValueOnce(late.promise);
  const pending = download();
  await jest.advanceTimersByTimeAsync(300000);
  expect(await pending).toEqual({ status: 'failed' });
  late.resolve(response());
  await jest.advanceTimersByTimeAsync(1);
  expect(mockFile).not.toHaveBeenCalled();
});
