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

interface SocketInput {
  readonly categories: readonly (string | null)[];
  readonly isComplete: boolean;
}

function assignAll(sockets: readonly SocketInput[]) {
  return assignSocketRoles(
    sockets.map(({ categories, isComplete }, index) => ({
      index,
      plugs: categories.map(plug),
      isComplete,
    })),
  ).map(({ role, traitColumn }) => [role, traitColumn]);
}

/** Classify one complete socket for each list of plug categories. */
function assign(...sockets: (string | null)[][]) {
  return assignAll(sockets.map((categories) => ({ categories, isComplete: true })));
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
    ['stocks', 'stock'],
    ['grips', 'grip'],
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

  it('ignores plugs without a category when others agree', () => {
    expect(assign([null, 'frames', ''])).toEqual([['trait', 1]]);
  });
});

describe('trait columns after an unclear socket', () => {
  const trait = { categories: ['frames'], isComplete: true };

  it.each([
    { label: 'an unusable plug', categories: [null], isComplete: true },
    { label: 'a plug with an empty category', categories: [''], isComplete: true },
    { label: 'an unusable plug and missing data', categories: [null], isComplete: false },
    { label: 'no plugs and missing data', categories: [], isComplete: false },
    {
      label: 'a trait plug before another role',
      categories: ['frames', 'barrels'],
      isComplete: true,
    },
    {
      label: 'a trait plug after another role',
      categories: ['origins', 'frames'],
      isComplete: true,
    },
    { label: 'a trait plug and an unknown one', categories: ['test', 'frames'], isComplete: true },
    { label: 'an unknown plug and missing data', categories: ['test'], isComplete: false },
    { label: 'an unknown plug and an unusable one', categories: ['test', null], isComplete: true },
    { label: 'an unknown plug and an empty one', categories: ['test', ''], isComplete: true },
    {
      label: 'other roles and missing data',
      categories: ['barrels', 'origins'],
      isComplete: false,
    },
  ])('are unknown when it has $label', ({ categories, isComplete }) => {
    // The column before the unclear socket is certain, and none after it can be.
    expect(assignAll([trait, { categories, isComplete }, trait, trait])).toEqual([
      ['trait', 1],
      ['other', null],
      ['trait', null],
      ['trait', null],
    ]);
  });

  it.each([
    { label: 'complete and empty', categories: [], isComplete: true, role: 'other' },
    { label: 'unrecognized', categories: ['test'], isComplete: true, role: 'other' },
    {
      label: 'a mix without traits',
      categories: ['barrels', 'origins'],
      isComplete: true,
      role: 'other',
    },
    {
      label: 'an incomplete barrel',
      categories: ['barrels', null],
      isComplete: false,
      role: 'barrel',
    },
  ])('stay numbered when it is $label', ({ categories, isComplete, role }) => {
    expect(assignAll([{ categories, isComplete }, trait])).toEqual([
      [role, null],
      ['trait', 1],
    ]);
  });

  it('stay numbered after an incomplete trait socket', () => {
    const incomplete = { categories: ['frames', null], isComplete: false };
    expect(assignAll([incomplete, trait])).toEqual([
      ['trait', 1],
      ['trait', 2],
    ]);
  });
});
