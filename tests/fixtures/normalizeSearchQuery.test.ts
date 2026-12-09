import { describe, expect, it } from '@jest/globals';

import { normalizeSearchQuery } from './normalizeSearchQuery';

describe('normalizeSearchQuery fixture', () => {
  it.each([
    ['  The Mountaintop  ', 'the mountaintop'],
    ['mountain', 'mountain'],
    ['   ', ''],
  ])('normalizes %j to %j', (query, expected) => {
    expect(normalizeSearchQuery(query)).toBe(expected);
  });
});
