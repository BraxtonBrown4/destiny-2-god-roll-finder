import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFINITION_TABLES, WEAPON_SLOTS } from '../../../src/constants/manifestSchema';
import { ManifestDefinitionRepository } from '../../../src/repositories/manifestDefinitionRepository';
import { readObject, readString } from '../../../src/utils/jsonFields';
import { fixtureHash } from './definitionBuilders';
import { openManifestFixture, type JsonStorage, type ManifestFixture } from './manifestFixture';
import { MANIFEST_ROWS, OTHER_ITEMS, WEAPON_HASHES, WEAPON_SCENARIOS } from './weaponScenarios';

jest.mock('expo-sqlite', () => jest.requireActual<object>('./nodeSqlite'));

const ITEMS = 'DestinyInventoryItemDefinition';
const SCENARIOS = Object.entries(WEAPON_SCENARIOS).map(([name, scenario]) => ({
  name,
  ...scenario,
  sockets: scenario.sockets ?? [],
}));
const fixtures: ManifestFixture[] = [];

async function openFixture(rows = MANIFEST_ROWS, storage?: JsonStorage) {
  const fixture = await openManifestFixture(rows, storage);
  fixtures.push(fixture);
  return fixture;
}

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((fixture) => fixture.dispose()));
});

describe('synthetic Manifest fixture', () => {
  it.each(['text', 'blob'] as const)(
    'serves %s JSON through the real read-only database',
    async (storage) => {
      const { manifest } = await openFixture(MANIFEST_ROWS, storage);
      expect(
        await manifest.readAll(
          `SELECT DISTINCT typeof(json) AS storage FROM ${ITEMS} WHERE json IS NOT NULL`,
        ),
      ).toEqual([{ storage }]);

      const repository = new ManifestDefinitionRepository(manifest);
      const lookups = await repository.findDefinitions(
        ITEMS,
        OTHER_ITEMS.map(({ hash }) => hash),
      );
      expect([...lookups].map(([hash, { status }]) => [hash, status])).toEqual(
        OTHER_ITEMS.map((item) => [item.hash, item.definition]),
      );

      const hashes = Object.values(WEAPON_HASHES);
      const weapons = await repository.findDefinitions(ITEMS, hashes);
      expect([...weapons.values()].map(({ status }) => status)).toEqual(hashes.map(() => 'found'));
    },
  );

  it('stores hashes above 2,147,483,647 under negative ids', async () => {
    const { manifest } = await openFixture();
    expect(
      await manifest.readAll(`SELECT id FROM ${ITEMS} WHERE id = ?`, 4_000_001_002 - 2 ** 32),
    ).toEqual([{ id: -294_966_294 }]);
  });

  it('builds identical files every time and deletes them when disposed', async () => {
    const paths = [await openFixture(), await openFixture()].map(({ uri }) => fileURLToPath(uri));
    const [first, second] = paths.map((path) => readFileSync(path));
    expect(paths[0]).not.toBe(paths[1]);
    expect(second && first?.equals(second)).toBe(true);

    await Promise.all(fixtures.splice(0).map((fixture) => fixture.dispose()));
    for (const path of paths) expect(existsSync(dirname(path))).toBe(false);
  });

  it('contains only marked invented text and paths', () => {
    for (const { content } of MANIFEST_ROWS) {
      const texts = (content ?? '').matchAll(
        /"(name|description|itemTypeDisplayName|tierTypeName|icon|iconWatermark)":"([^"]+)"/g,
      );
      for (const [, field, text] of texts) {
        const isPath = field === 'icon' || field === 'iconWatermark';
        const expected = isPath ? /^\/synthetic\// : /^(?:Test |Invented |Trait$|Enhanced Trait$)/;
        expect(text).toMatch(expected);
      }
    }
  });
});

describe('weapon scenarios', () => {
  it.each(SCENARIOS)(
    '$name gives its weapon and plugs the names in the database',
    async (scenario) => {
      const { manifest } = await openFixture();
      const repository = new ManifestDefinitionRepository(manifest);
      const plugs = scenario.sockets.flatMap((socket) => socket.plugs);
      const expectedNames = new Map(
        [scenario.identity, ...plugs].map(({ hash, name }) => [hash, name]),
      );
      const lookups = await repository.findDefinitions(ITEMS, [...expectedNames.keys()]);
      for (const [hash, lookup] of lookups) {
        const display =
          lookup.status === 'found' ? readObject(lookup.value, 'displayProperties') : null;
        expect(readString(display, 'name')).toBe(expectedNames.get(hash));
      }
    },
  );

  it.each(SCENARIOS)(
    '$name has consistent columns, variants, catalysts and rolls',
    ({ sockets, variants, catalysts, rolls }) => {
      expect(sockets.map(({ index }) => index)).toEqual([...sockets.keys()]);
      const traits = sockets.filter(({ role }) => role === 'trait');
      // Columns count up from 1. Once one is unknown, so is every later one.
      const numbered = sockets.filter(({ traitColumn }) => traitColumn !== null);
      expect(numbered).toEqual(traits.slice(0, numbered.length));
      expect(numbered.map(({ traitColumn }) => traitColumn)).toEqual(
        [...numbered.keys()].map((position) => position + 1),
      );

      expect(variants.map(({ socketIndex }) => socketIndex)).toEqual(
        traits.map(({ index }) => index),
      );
      for (const { socketIndex, groups } of variants) {
        expect(
          groups
            .flat()
            .map(({ hash }) => hash)
            .sort(),
        ).toEqual(sockets[socketIndex]?.plugs.map(({ hash }) => hash).sort());
      }
      for (const { socketIndex, plug } of catalysts) {
        expect(sockets[socketIndex]?.plugs).toContainEqual(plug);
      }
      for (const { first, second, isValid } of rolls) {
        const fits = [first, second].every((hash, position) =>
          numbered[position]?.plugs.some((plug) => plug.hash === hash),
        );
        expect({ first, second, isValid }).toEqual({ first, second, isValid: fits });
      }
    },
  );

  it('stores every weapon under the hash of its scenario', () => {
    const scenarios = Object.values(WEAPON_SCENARIOS);
    const hashes = Object.values(WEAPON_HASHES);
    expect(new Set(hashes).size).toBe(hashes.length);
    expect(scenarios.map(({ row }) => row.hash).sort()).toEqual([...hashes].sort());
    expect(scenarios.map(({ identity }) => identity.hash)).toEqual(
      scenarios.map(({ row }) => row.hash),
    );
  });

  it('keeps two versions that share a name apart by hash', () => {
    const { originalRelease, reissue } = WEAPON_SCENARIOS;
    expect(reissue.identity.name).toBe(originalRelease.identity.name);
    expect(reissue.identity.hash).not.toBe(originalRelease.identity.hash);
  });
});

describe('fixture building', () => {
  it('creates every definition table, even without rows', async () => {
    const { manifest } = await openFixture([]);
    const tables = await manifest.readAll<{ name: string }>(
      'SELECT name FROM manifest.sqlite_schema ORDER BY name',
    );
    expect(tables.map(({ name }) => name)).toEqual([...DEFINITION_TABLES].sort());
  });

  it('rejects invalid hashes and repeated rows', async () => {
    expect(() => fixtureHash(0)).toThrow('Invalid fixture hash');
    const [row] = MANIFEST_ROWS;
    if (!row) throw new Error('Expected a row.');
    await expect(openManifestFixture([row, row])).rejects.toThrow('UNIQUE constraint failed');
  });

  it('uses invented hash ranges except for the documented slot hashes', () => {
    const slots: readonly number[] = Object.values(WEAPON_SLOTS);
    for (const { hash } of MANIFEST_ROWS) {
      const isInvented =
        (hash > 1_000_000 && hash < 1_010_000) || (hash > 4_000_000_000 && hash < 4_000_010_000);
      expect(isInvented || slots.includes(hash)).toBe(true);
    }
  });
});
