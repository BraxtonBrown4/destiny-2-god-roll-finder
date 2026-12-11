import { expect, it } from '@jest/globals';
import { coverageGateFixture } from './coverageGateFixture';

it('uses a fallback label for unknown input', () => {
  expect(coverageGateFixture(-1)).toBe('unknown');
});

it('returns the corresponding label for each known input', () => {
  const labels = [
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
  ];
  for (const [input, label] of labels.entries()) {
    expect(coverageGateFixture(input)).toBe(label);
  }
});
