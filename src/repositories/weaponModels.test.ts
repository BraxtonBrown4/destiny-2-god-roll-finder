import { describe, expect, it } from '@jest/globals';

import { isBungieHash, type BungieHash } from '../utils/bungieHash';
import { getFoundValue, type Lookup } from './weaponModels';

function hash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error('Expected a valid hash.');
  return value;
}

describe('found values', () => {
  it('returns only the value of a found definition', () => {
    const lookups = new Map<BungieHash, Lookup<string>>([
      [hash(1), { status: 'found', value: 'Synthetic' }],
      [hash(2), { status: 'missing' }],
      [hash(3), { status: 'malformed' }],
    ]);
    expect([1, 2, 3, 4].map((value) => getFoundValue(lookups, hash(value)))).toEqual([
      'Synthetic',
      null,
      null,
      null,
    ]);
    expect(getFoundValue(lookups, null)).toBeNull();
  });
});
