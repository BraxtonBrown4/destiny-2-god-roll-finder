import { describe, expect, it } from '@jest/globals';

import { isBungieHash, type BungieHash } from '../utils/bungieHash';
import { supportsRoll } from './rollCompatibility';
import type { WeaponPlug, WeaponSocket } from './weaponModels';

// Invented hashes on both sides of the signed 32-bit limit.
const ALDER = hash(1_001);
const BIRCH = hash(4_000_001_002);
const CEDAR = hash(1_003);
const DOGWOOD = hash(4_000_001_004);
const BARREL = hash(1_005);
const ELSEWHERE = hash(4_000_001_006);

function hash(value: number): BungieHash {
  if (!isBungieHash(value)) throw new Error('Expected a valid hash.');
  return value;
}

function socket(
  index: number,
  traitColumn: number | null,
  hashes: readonly BungieHash[],
  canCurrentlyRoll: boolean | null = true,
): WeaponSocket {
  const plugs = hashes.map((plugHash): WeaponPlug => ({
    hash: plugHash,
    name: 'Test Perk With A Shared Name',
    description: null,
    iconPath: null,
    typeLabel: null,
    tierType: null,
    categoryIdentifier: null,
    source: 'randomized',
    canCurrentlyRoll,
    isDummy: false,
  }));
  const role = traitColumn === null ? 'barrel' : 'trait';
  return { index, role, traitColumn, plugs, isComplete: true };
}

const WEAPON = [
  socket(0, null, [BARREL]),
  socket(1, 1, [ALDER, BIRCH]),
  socket(2, 2, [CEDAR, DOGWOOD]),
];

describe('roll compatibility', () => {
  it.each<{ label: string; choices: [number, BungieHash[]][]; expected: boolean }>([
    {
      label: 'one perk from each column',
      choices: [
        [1, [ALDER]],
        [2, [DOGWOOD]],
      ],
      expected: true,
    },
    { label: 'one restricted column', choices: [[2, [CEDAR]]], expected: true },
    { label: 'any one of several perks', choices: [[1, [ELSEWHERE, BIRCH]]], expected: true },
    { label: 'no restrictions', choices: [], expected: true },
    {
      label: 'an empty column',
      choices: [
        [1, []],
        [2, [CEDAR]],
      ],
      expected: true,
    },
    { label: 'an empty absent column', choices: [[9, []]], expected: true },
    {
      label: 'swapped columns',
      choices: [
        [1, [CEDAR]],
        [2, [ALDER]],
      ],
      expected: false,
    },
    {
      label: 'two perks that share a column',
      choices: [
        [1, [ALDER]],
        [2, [BIRCH]],
      ],
      expected: false,
    },
    { label: 'a perk of another weapon', choices: [[1, [ELSEWHERE]]], expected: false },
    {
      label: 'a match in only one column',
      choices: [
        [1, [ALDER]],
        [2, [ELSEWHERE]],
      ],
      expected: false,
    },
    { label: 'a perk of a socket that is not a trait', choices: [[1, [BARREL]]], expected: false },
    { label: 'a column that the weapon lacks', choices: [[3, [ALDER]]], expected: false },
  ])('returns $expected for $label', ({ choices, expected }) => {
    expect(supportsRoll(WEAPON, new Map(choices))).toBe(expected);
  });

  it('rejects every perk when the weapon has no trait sockets', () => {
    const sockets = [socket(0, null, [ALDER])];
    expect(supportsRoll(sockets, new Map([[1, [ALDER]]]))).toBe(false);
    expect(supportsRoll([], new Map([[1, [ALDER]]]))).toBe(false);
    expect(supportsRoll([], new Map())).toBe(true);
  });

  it('does not confirm a perk whose column is unknown', () => {
    const sockets = [ALDER, CEDAR].map((perk, index): WeaponSocket => ({
      ...socket(index, null, [perk]),
      role: 'trait',
    }));
    expect(supportsRoll(sockets, new Map([[1, [ALDER]]]))).toBe(false);
    expect(supportsRoll(sockets, new Map([[2, [CEDAR]]]))).toBe(false);
  });

  it('counts an initial perk beside the randomized perks of another column', () => {
    const { plugs, ...fixed } = socket(0, 1, [ALDER], null);
    const initial = plugs.map((plug): WeaponPlug => ({ ...plug, source: 'initial' }));
    const sockets = [{ ...fixed, plugs: initial }, socket(1, 2, [CEDAR])];
    const choices = new Map([
      [1, [ALDER]],
      [2, [CEDAR]],
    ]);
    expect(supportsRoll(sockets, choices)).toBe(true);
  });

  it.each([true, false, null])(
    'counts a listed perk whose canCurrentlyRoll is %s',
    (canCurrentlyRoll) => {
      const sockets = [socket(0, 1, [ALDER], canCurrentlyRoll)];
      expect(supportsRoll(sockets, new Map([[1, [ALDER]]]))).toBe(true);
    },
  );
});
