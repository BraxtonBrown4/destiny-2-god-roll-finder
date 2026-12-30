import { describe, expect, it } from '@jest/globals';

import { isBungieHash } from '../utils/bungieHash';
import { assignSocketRoles } from './socketRole';
import type { WeaponPlug } from './weaponModels';

function plug(categoryIdentifier: string | null): WeaponPlug {
  const hash = 4_000_000_001;
  if (!isBungieHash(hash)) throw new Error('Expected a valid hash.');
  return {
    hash,
    name: null,
    description: null,
    iconPath: null,
    typeLabel: null,
    tierType: null,
    categoryIdentifier,
    source: 'reusable',
    canCurrentlyRoll: null,
    isDummy: null,
  };
}

/** Classify one socket for each list of plug categories. */
function assign(...sockets: (string | null)[][]) {
  return assignSocketRoles(
    sockets.map((categories, index) => ({ index, plugs: categories.map(plug), isComplete: true })),
  ).map(({ role, traitColumn }) => [role, traitColumn]);
}

describe('socket roles', () => {
  it.each([
    ['intrinsics', 'intrinsic'],
    ['barrels', 'barrel'],
    ['tubes', 'barrel'],
    ['scopes', 'barrel'],
    ['hafts', 'barrel'],
    ['blades', 'barrel'],
    ['bowstrings', 'barrel'],
    ['magazines', 'magazine'],
    ['magazines_gl', 'magazine'],
    ['batteries', 'magazine'],
    ['guards', 'magazine'],
    ['arrows', 'magazine'],
    ['origins', 'origin'],
  ])('recognizes %s as %s without a trait column', (category, role) => {
    expect(assign([category])).toEqual([[role, null]]);
  });

  it('numbers trait sockets in order and skips every other role', () => {
    expect(
      assign(['frames'], ['barrels'], ['frames', 'frames'], ['test_unknown'], ['frames']),
    ).toEqual([
      ['trait', 1],
      ['barrel', null],
      ['trait', 2],
      ['other', null],
      ['trait', 3],
    ]);
  });

  it('accepts different categories that share a role', () => {
    expect(assign(['barrels', 'scopes'])).toEqual([['barrel', null]]);
  });

  it.each([
    { label: 'no plugs', categories: [] },
    { label: 'an unknown category', categories: ['test_unknown'] },
    { label: 'a category in another case', categories: ['Frames'] },
    { label: 'a name from the object prototype', categories: ['constructor'] },
    { label: 'two known roles', categories: ['frames', 'origins'] },
    { label: 'a known and then an unknown category', categories: ['frames', 'test_unknown'] },
    { label: 'an unknown and then a known category', categories: ['test_unknown', 'frames'] },
    { label: 'only plugs without a category', categories: [null, ''] },
  ])('uses other for $label', ({ categories }) => {
    expect(assign(categories)).toEqual([['other', null]]);
  });

  it('does not count a socket without usable plugs as a trait column', () => {
    expect(assign(['frames'], [null], [], ['frames'])).toEqual([
      ['trait', 1],
      ['other', null],
      ['other', null],
      ['trait', 2],
    ]);
  });

  it('ignores plugs without a category when others agree', () => {
    expect(assign([null, 'frames', ''])).toEqual([['trait', 1]]);
  });
});
