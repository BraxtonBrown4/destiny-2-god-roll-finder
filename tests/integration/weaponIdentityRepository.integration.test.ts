import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { ManifestDefinitionRepository } from '../../src/repositories/manifestDefinitionRepository';
import { WeaponIdentityRepository } from '../../src/repositories/weaponIdentityRepository';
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

const STORAGES: readonly JsonStorage[] = ['text', 'blob'];

let fixture: ManifestFixture;

async function openRepository(storage: JsonStorage) {
  fixture = await openManifestFixture(MANIFEST_ROWS, storage);
  return new WeaponIdentityRepository(new ManifestDefinitionRepository(fixture.manifest));
}

afterEach(() => fixture.dispose());

describe.each(STORAGES)('weapon identities in a synthetic Manifest stored as %s', (storage) => {
  it('maps every weapon to its expected identity', async () => {
    const repository = await openRepository(storage);
    for (const [name, { identity }] of Object.entries(WEAPON_SCENARIOS)) {
      const lookup = await repository.findWeaponIdentity(identity.hash);
      expect({ name, lookup }).toEqual({ name, lookup: { status: 'found', value: identity } });
    }
  });

  it('distinguishes absent and other items from damaged ones', async () => {
    const repository = await openRepository(storage);
    for (const { hash, weapon } of OTHER_ITEMS) {
      const lookup = await repository.findWeaponIdentity(hash);
      expect({ hash, lookup }).toEqual({ hash, lookup: { status: weapon } });
    }
  });
});

describe('weapon identity queries', () => {
  it('reads a weapon with every reference in five queries and one without any in one', async () => {
    const repository = await openRepository('blob');
    const readAll = jest.spyOn(fixture.manifest, 'readAll');
    await repository.findWeaponIdentity(WEAPON_HASHES.reissue);
    expect(readAll).toHaveBeenCalledTimes(5);
    readAll.mockClear();
    await repository.findWeaponIdentity(WEAPON_HASHES.missingData);
    expect(readAll).toHaveBeenCalledTimes(1);
  });
});
