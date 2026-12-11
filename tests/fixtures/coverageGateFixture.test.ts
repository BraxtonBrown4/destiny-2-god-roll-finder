import { expect, it } from '@jest/globals';
import { coverageGateFixture } from '../../src/lib/coverageGateFixture';

it('uses a fallback label for unknown input', () => {
  expect(coverageGateFixture(-1)).toBe('unknown');
});

it('returns the corresponding label for each known input', () => {
  expect(Array.from({ length: 24 }, (_, input) => coverageGateFixture(input))).toEqual([
    'acorn',
    'birch',
    'cedar',
    'dogwood',
    'elm',
    'fir',
    'ginkgo',
    'hawthorn',
    'ironwood',
    'juniper',
    'katsura',
    'larch',
    'maple',
    'nutmeg',
    'oak',
    'pine',
    'quince',
    'redwood',
    'spruce',
    'tamarack',
    'umbrella',
    'viburnum',
    'walnut',
    'yew',
  ]);
});
