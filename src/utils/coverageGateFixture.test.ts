import { expect, it } from '@jest/globals';
import { coverageGateFixture } from './coverageGateFixture';

it('uses a fallback label for unknown input', () => {
  expect(coverageGateFixture(-1)).toBe('unknown');
});
