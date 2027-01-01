import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';

import { ManifestDefinitionRepository } from '../../src/repositories/manifestDefinitionRepository';
import { supportsRoll } from '../../src/repositories/rollCompatibility';
import { WeaponSocketRepository } from '../../src/repositories/weaponSocketRepository';
import {
  openManifestFixture,
  type JsonStorage,
  type ManifestFixture,
} from '../fixtures/manifest/manifestFixture';
import {
  MANIFEST_ROWS,
  OTHER_ITEMS,
  WEAPON_HASHES,
  WEAPON_SCENARIOS,
} from '../fixtures/manifest/weaponScenarios';

jest.mock('expo-sqlite', () => jest.requireActual<object>('../fixtures/manifest/nodeSqlite'));

describe.each<JsonStorage>(['text', 'blob'])('weapon sockets stored as %s', (storage) => {
  let fixture: ManifestFixture;
  let repository: WeaponSocketRepository;

  beforeAll(async () => {
    fixture = await openManifestFixture(MANIFEST_ROWS, storage);
    repository = new WeaponSocketRepository(new ManifestDefinitionRepository(fixture.manifest));
  });

  afterAll(() => fixture.dispose());

  it.each(Object.entries(WEAPON_SCENARIOS).map(([name, scenario]) => ({ name, ...scenario })))(
    'maps the sockets and rolls of $name',
    async ({ identity, sockets, rolls }) => {
      const lookup = await repository.findWeaponSockets(identity.hash);
      expect(lookup).toStrictEqual(
        sockets ? { status: 'found', value: sockets } : { status: 'malformed' },
      );
      if (lookup.status !== 'found') return;

      const actual = rolls.map(({ first, second }) => ({
        first,
        second,
        isValid: supportsRoll(
          lookup.value,
          new Map([
            [1, [first]],
            [2, [second]],
          ]),
        ),
      }));
      expect(actual).toEqual(rolls);
    },
  );

  it.each(OTHER_ITEMS)('reports item $hash as $weapon', async ({ hash, weapon }) => {
    expect(await repository.findWeaponSockets(hash)).toEqual({ status: weapon });
  });

  it.each([
    { label: 'plug sets', weapon: WEAPON_HASHES.reissue, queries: 3 },
    // An empty batch is not sent to the database.
    { label: 'nine sockets and no plug sets', weapon: WEAPON_HASHES.unusual, queries: 2 },
  ])('uses $queries queries for a weapon with $label', async ({ weapon, queries }) => {
    const readAll = jest.spyOn(fixture.manifest, 'readAll');
    try {
      await repository.findWeaponSockets(weapon);
      expect(readAll).toHaveBeenCalledTimes(queries);
    } finally {
      readAll.mockRestore();
    }
  });
});
