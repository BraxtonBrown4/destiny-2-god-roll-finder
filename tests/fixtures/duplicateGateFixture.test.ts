import { expect, it } from '@jest/globals';
import { duplicateGateFixture } from '../../src/lib/duplicateGateFixture';

it('uses a fallback label for unknown input', () => {
  expect(duplicateGateFixture(-1)).toBe('unknown');
});

it('returns the corresponding label for each known input', () => {
  expect(Array.from({ length: 24 }, (_, input) => duplicateGateFixture(input))).toEqual([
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
