import { describe, expect, it } from '@jest/globals';

import { fromSqliteId, isBungieHash, parseBungieHash, toSqliteId } from './bungieHash';

const PAIRS = [
  { hash: 1, id: 1 },
  { hash: 2_147_483_647, id: 2_147_483_647 },
  { hash: 2_147_483_648, id: -2_147_483_648 },
  { hash: 4_000_000_001, id: -294_967_295 },
  { hash: 4_294_967_295, id: -1 },
];

describe('Bungie hashes', () => {
  it.each(PAIRS)('converts hash $hash to row id $id and back', ({ hash, id }) => {
    if (!isBungieHash(hash)) throw new Error('Expected a valid hash.');
    expect(toSqliteId(hash)).toBe(id);
    expect(fromSqliteId(id)).toBe(hash);
    expect(parseBungieHash(String(hash))).toBe(hash);
  });

  it.each([0, -1, 1.5, 4_294_967_296, NaN, Infinity, '1', null, undefined, {}])(
    'rejects %p as a hash',
    (value) => {
      expect(isBungieHash(value)).toBe(false);
    },
  );

  it.each([0, 1.5, 2_147_483_648, -2_147_483_649, 4_294_967_297, NaN, '1', null])(
    'rejects %p as a row id instead of wrapping it',
    (id) => {
      expect(fromSqliteId(id)).toBeNull();
    },
  );

  it.each([
    '',
    '0',
    '01',
    '-1',
    '+1',
    '1.0',
    '1e3',
    '0x1',
    ' 1',
    '1\n',
    '4294967296',
    '99999999999',
  ])('rejects %j as hash text', (text) => {
    expect(parseBungieHash(text)).toBeNull();
  });
});
