import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { ManifestClient, type ManifestClientOptions } from './manifestClient';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const TEST_API_KEY = 'fixture-only';
const CONTENT_PATH = '/common/destiny2_content/sqlite/en/world_sql_content_fixture.content';
const METADATA = { version: 'fixture-2', contentPath: CONTENT_PATH };
const ENVELOPE = {
  ErrorCode: 1,
  Response: {
    version: METADATA.version,
    mobileWorldContentPaths: { en: CONTENT_PATH, fr: '/other.content' },
  },
};

type ManifestRequest = NonNullable<ManifestClientOptions['request']>;

function mockResponse(body: string, status = 200, hasRetryAfter = false) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { has: (name: string) => hasRetryAfter && name === 'Retry-After' },
    text: jest.fn<() => Promise<string>>().mockResolvedValue(body),
  };
}

describe('ManifestClient', () => {
  let request: jest.Mock<ManifestRequest>;
  let client: ManifestClient;

  beforeEach(() => {
    jest.useFakeTimers();
    request = jest.fn<ManifestRequest>().mockResolvedValue(mockResponse(JSON.stringify(ENVELOPE)));
    client = new ManifestClient({ apiKey: TEST_API_KEY, request });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('gets only the typed metadata from the Bungie endpoint', async () => {
    await expect(client.getMetadata()).resolves.toEqual({
      status: 'available',
      metadata: METADATA,
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('https://www.bungie.net/Platform/Destiny2/Manifest/', {
      method: 'GET',
      headers: { Accept: 'application/json', 'X-API-Key': TEST_API_KEY },
      credentials: 'omit',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each([
    [METADATA.version, 'current'],
    ['fixture-10', 'update-available'],
    [null, 'not-installed'],
  ])('compares installed version %s by exact equality', async (installedVersion, status) => {
    await expect(client.checkVersion(installedVersion)).resolves.toEqual({
      status,
      metadata: METADATA,
    });
  });

  test.each([undefined, '  '])('makes no request when the injected key is %s', async (apiKey) => {
    const unconfigured = new ManifestClient({ apiKey, request });
    await expect(unconfigured.getMetadata()).resolves.toEqual({
      status: 'unavailable',
      reason: 'missing-key',
    });
    expect(request).not.toHaveBeenCalled();
  });

  test.each([
    { description: 'invalid JSON', body: '{"Message":"fixture-only"' },
    { description: 'missing envelope', body: 'null' },
    { description: 'invalid Bungie code', body: JSON.stringify({ ...ENVELOPE, ErrorCode: '1' }) },
    { description: 'missing Response', body: JSON.stringify({ ErrorCode: 1 }) },
    {
      description: 'numeric version',
      body: JSON.stringify({ ...ENVELOPE, Response: { ...ENVELOPE.Response, version: 2 } }),
    },
    {
      description: 'blank version',
      body: JSON.stringify({ ...ENVELOPE, Response: { ...ENVELOPE.Response, version: ' ' } }),
    },
  ])('reports $description as malformed without claiming an update', async ({ body }) => {
    request.mockResolvedValue(mockResponse(body));

    await expect(client.checkVersion('installed-fixture')).resolves.toEqual({
      status: 'malformed',
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test.each([
    undefined,
    24,
    ['/array.content'],
    '',
    '//outside.invalid/world.content',
    'https://outside.invalid/world.content',
    '/local/../world.content',
    '/local/%2e%2e/world.content',
    '/local/world.content\n',
    '/local/world.content?query=value',
  ])('rejects an invalid English SQLite path (%j)', async (contentPath) => {
    request.mockResolvedValue(
      mockResponse(
        JSON.stringify({
          ErrorCode: 1,
          Response: {
            version: METADATA.version,
            mobileWorldContentPaths: { en: contentPath, fr: CONTENT_PATH },
          },
        }),
      ),
    );

    await expect(client.getMetadata()).resolves.toEqual({ status: 'malformed' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test('sanitizes a Bungie application error inside a successful HTTP response', async () => {
    request.mockResolvedValue(
      mockResponse(
        JSON.stringify({
          ...ENVELOPE,
          ErrorCode: 5,
          Message: `Private response diagnostic ${TEST_API_KEY}`,
          DetailedErrorTrace: 'Internal stack',
        }),
      ),
    );

    await expect(client.checkVersion('installed-fixture')).resolves.toEqual({
      status: 'unavailable',
      reason: 'bungie',
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test.each([{ status: 403 }, { status: 429 }, { status: 503, hasRetryAfter: true }])(
    'returns unavailable without retrying HTTP $status with these headers',
    async ({ status, hasRetryAfter }) => {
      const response = mockResponse(TEST_API_KEY, status, hasRetryAfter);
      request.mockResolvedValue(response);

      await expect(client.checkVersion('installed-fixture')).resolves.toEqual({
        status: 'unavailable',
        reason: 'http',
      });
      expect(request).toHaveBeenCalledTimes(1);
      expect(response.text).not.toHaveBeenCalled();
    },
  );

  test.each([408, 503])(
    'recovers from transient HTTP %s with one delayed retry',
    async (status) => {
      request.mockResolvedValueOnce(mockResponse('Service unavailable', status));
      const result = client.getMetadata();

      await jest.advanceTimersByTimeAsync(249);
      expect(request).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ status: 'available', metadata: METADATA });
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  test('bounds retries while offline and discards the transport error', async () => {
    request.mockRejectedValue(new Error(`Transport diagnostics ${TEST_API_KEY}`));
    const result = client.checkVersion('installed-fixture');

    await jest.runAllTimersAsync();
    await expect(result).resolves.toEqual({ status: 'unavailable', reason: 'network' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  test('enforces an independent deadline for each attempt and aborts before retrying', async () => {
    request.mockImplementation(() => new Promise(() => undefined));
    const result = client.getMetadata();
    const firstSignal = request.mock.calls[0][1].signal;

    await jest.advanceTimersByTimeAsync(4_999);
    expect(firstSignal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(firstSignal.aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(250);
    const secondSignal = request.mock.calls[1][1].signal;
    expect(secondSignal).not.toBe(firstSignal);
    expect(secondSignal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(secondSignal.aborted).toBe(true);
    await expect(result).resolves.toEqual({ status: 'unavailable', reason: 'timeout' });
    expect(request).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test('also bounds the body read and can recover on a fresh request', async () => {
    const stalledBody = mockResponse('');
    stalledBody.text.mockImplementation(() => new Promise(() => undefined));
    request.mockResolvedValueOnce(stalledBody);
    const result = client.checkVersion('installed-fixture');

    await jest.runAllTimersAsync();
    await expect(result).resolves.toEqual({ status: 'update-available', metadata: METADATA });
    expect(stalledBody.text).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(2);
  });
});
