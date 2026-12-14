import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { DeveloperLogger } from './logger';

describe('DeveloperLogger', () => {
  let logger: DeveloperLogger;

  beforeEach(() => {
    logger = new DeveloperLogger();
    logger.setDeveloperMode(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test('starts disabled and clears on opt-out', () => {
    const fresh = new DeveloperLogger();
    fresh.log('error', 'database.query');
    fresh.setDeveloperMode(true);
    expect(fresh.snapshot()).toEqual([]);
    fresh.log('warn', 'image.sync', 'network');
    expect(fresh.snapshot()).toHaveLength(1);
    expect(JSON.stringify(fresh)).toBe('{}');
    fresh.setDeveloperMode(false);
    expect(fresh.snapshot()).toEqual([]);
    fresh.setDeveloperMode(true);
    expect(fresh.snapshot()).toEqual([]);
  });

  test('cannot enable logging in a production build', () => {
    const development = __DEV__;
    try {
      Reflect.set(globalThis, '__DEV__', false);
      const production = new DeveloperLogger();
      production.setDeveloperMode(true);
      production.log('error', 'manifest.version', 'http');
      expect(production.snapshot()).toEqual([]);
    } finally {
      Reflect.set(globalThis, '__DEV__', development);
    }
  });

  test.each(['debug', 'info', 'warn', 'error'] as const)(
    'records %s with safe context',
    (severity) => {
      const timestamp = '2026-12-14T12:00:00.000Z';
      jest.useFakeTimers({ now: new Date(timestamp) });
      logger.log(severity, 'manifest.download', 'timeout');
      expect(logger.snapshot()).toEqual([
        { timestamp, severity, operation: 'manifest.download', failure: 'timeout' },
      ]);
    },
  );

  test('never reads or retains arbitrary values or sends telemetry', () => {
    const request = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('unexpected request'));
    const sensitive = {
      headers: { Authorization: 'Bearer synthetic', 'X-API-Key': 'fixture' },
      email: 'example@example.invalid',
      payload: { token: 'synthetic' },
      sqlParameters: ['personal search'],
      get message(): never {
        throw new Error('must not inspect');
      },
    };
    for (const value of [sensitive, 'private text', new Error('private'), null, undefined]) {
      logger.log('error', 'database.query', value);
    }
    const entries = logger.snapshot();
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(entry).toStrictEqual({
        timestamp: expect.any(String),
        operation: 'database.query',
        severity: 'error',
        failure: 'unknown',
      });
    }
    expect(request).not.toHaveBeenCalled();
  });

  test('rejects untrusted operation and severity values at runtime', () => {
    Reflect.apply(logger.log.bind(logger), logger, ['debug', 'private request']);
    Reflect.apply(logger.log.bind(logger), logger, ['secret', 'weapon.search']);
    expect(logger.snapshot()).toEqual([]);
  });

  test('evicts oldest entries and isolates snapshots from internal state', () => {
    logger.log('debug', 'manifest.version');
    for (let index = 0; index < 99; index++) {
      logger.log('info', 'manifest.process');
    }
    logger.log('warn', 'manifest.validate');
    const entries = logger.snapshot();
    expect(entries).toHaveLength(100);
    expect(entries[0].operation).toBe('manifest.process');
    expect(entries[99].operation).toBe('manifest.validate');
    expect(entries[99]).not.toHaveProperty('failure');
    Object.assign(entries[0], { operation: 'private' });
    expect(logger.snapshot()[0].operation).toBe('manifest.process');
    logger.clear();
    expect(logger.snapshot()).toEqual([]);
  });
});
