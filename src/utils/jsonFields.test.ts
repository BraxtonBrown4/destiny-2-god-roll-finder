import { describe, expect, it } from '@jest/globals';

import {
  hasField,
  isJsonObject,
  readArray,
  readBoolean,
  readHash,
  readNumber,
  readObject,
  readString,
} from './jsonFields';

const SAMPLES = {
  text: 'Synthetic',
  emptyText: '',
  integer: 7,
  zero: 0,
  negative: -7,
  decimal: 1.5,
  infinite: Infinity,
  yes: true,
  no: false,
  object: { nested: 'value' },
  array: [1, 'two'],
  nothing: null,
};

// Each reader must return these fields unchanged and null for every other sample.
const READERS = [
  { name: 'readString', read: readString, accepted: ['text', 'emptyText'] },
  { name: 'readNumber', read: readNumber, accepted: ['integer', 'zero', 'negative', 'decimal'] },
  { name: 'readBoolean', read: readBoolean, accepted: ['yes', 'no'] },
  { name: 'readHash', read: readHash, accepted: ['integer'] },
  { name: 'readObject', read: readObject, accepted: ['object'] },
  { name: 'readArray', read: readArray, accepted: ['array'] },
];

describe('JSON field readers', () => {
  it.each(READERS)('$name returns only fields of its own type', ({ read, accepted }) => {
    for (const [field, value] of Object.entries(SAMPLES)) {
      expect({ field, value: read(SAMPLES, field) }).toEqual({
        field,
        value: accepted.includes(field) ? value : null,
      });
    }
  });

  it.each(READERS)('$name returns null for absent and inherited fields', ({ read }) => {
    const inherited: Record<string, unknown> = {};
    Object.setPrototypeOf(inherited, SAMPLES);
    expect(read({}, 'text')).toBeNull();
    expect(read(null, 'text')).toBeNull();
    for (const field of Object.keys(SAMPLES)) expect(read(inherited, field)).toBeNull();
  });

  it('tells an absent or null field apart from one of the wrong type', () => {
    for (const field of Object.keys(SAMPLES)) {
      expect({ field, isPresent: hasField(SAMPLES, field) }).toEqual({
        field,
        isPresent: field !== 'nothing',
      });
    }
    expect(hasField(SAMPLES, 'missing')).toBe(false);
    expect(hasField({}, 'constructor')).toBe(false);
    expect(hasField(null, 'text')).toBe(false);
  });

  it('reads through a missing parent without a separate check', () => {
    expect(readString(readObject(SAMPLES, 'object'), 'nested')).toBe('value');
    expect(readString(readObject(SAMPLES, 'missing'), 'nested')).toBeNull();
  });

  it('recognizes only plain JSON objects', () => {
    expect(isJsonObject({})).toBe(true);
    for (const value of [null, undefined, [], 'text', 1, true]) {
      expect(isJsonObject(value)).toBe(false);
    }
  });
});
