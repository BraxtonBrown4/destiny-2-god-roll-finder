# Synthetic Manifest fixtures

**Fixture version: 2.** `FIXTURE_VERSION` in
[manifestFixture.ts](../tests/fixtures/manifest/manifestFixture.ts) holds the same number. Raise both
when a change to the rows or expected results changes what a test proves.

The fixtures let tests query a Manifest-shaped SQLite database without any Bungie content. They show
that the code matches our assumptions, not that the assumptions match Bungie's data.

## Contents

| File in `tests/fixtures/manifest/` | Purpose                                                               |
| ---------------------------------- | --------------------------------------------------------------------- |
| `definitionBuilders.ts`            | Writes the assumed JSON structure of each definition                  |
| `weaponScenarios.ts`               | The rows, and the hand-written result expected for each weapon        |
| `manifestFixture.ts`               | Builds the database in a temporary folder and opens it read-only      |
| `nodeSqlite.ts`                    | Replaces the Expo SQLite bridge with real SQLite in Node              |
| `manifestFixture.test.ts`          | Checks the fixture itself, including repeatable bytes and its cleanup |

| Scenario                                                                 | Covers                                                                                        |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `originalRelease`, `reissue`                                             | Same name with different hashes, versions, stats and perks; valid and invalid rolls           |
| `enhanced`                                                               | A linked normal and enhanced perk, and perks with only one version                            |
| `sameNamePerks`                                                          | Same-name perks that must not be linked, and unclear enhanced markers                         |
| `exoticWithCatalyst`, `exoticWithoutCatalyst`                            | A catalyst with a known and an absent effect; a placeholder without a catalyst                |
| `exoticMissingCatalyst`                                                  | A catalyst whose definition is absent                                                         |
| `unusual`                                                                | A blade and guard, an unrecognized and a mixed socket, and unknown type, ammo, slot and so on |
| `missingData`, `brokenReferences`                                        | Absent fields, and absent or malformed stat groups, plug sets, plugs and socket entries       |
| `unusableEarlierSocket`, `incompleteEarlierSocket`, `mixedEarlierSocket` | Trait sockets whose column is unknown because an earlier socket might also be a trait socket  |
| `EXPECTED_LOOKUPS`                                                       | Null, empty, truncated and non-object JSON, wrong or signed embedded hashes, and absent rows  |

## Use

```ts
jest.mock('expo-sqlite', () => jest.requireActual<object>('../fixtures/manifest/nodeSqlite'));

const fixture = await openManifestFixture(MANIFEST_ROWS, 'text');
const definitions = new ManifestDefinitionRepository(fixture.manifest);
// Compare mapped results with WEAPON_SCENARIOS, then:
await fixture.dispose();
```

Test with both `text` and `blob` storage when a query reads the `json` column directly. Write the
expected result by hand before running a mapper. If a mapper disagrees, decide which one is wrong
from the contract in [weaponModels.ts](../src/repositories/weaponModels.ts) instead of copying the
mapper's output.

Names start with `Test`, text with `Invented` and image paths with `/synthetic/`. Hashes come from
two invented ranges. The exceptions are the enum values, category strings, trait labels and three
slot hashes in [manifestSchema.ts](../src/constants/manifestSchema.ts), which describe the format.

## Unverified assumptions

None of these was checked against a real Manifest.

1. Each definition table has a signed 32-bit integer `id` and a `json` column holding UTF-8 text or a
   blob. The JSON embeds the same identifier as an unsigned `hash`.
2. A hash of zero means "no reference".
3. Every value in `manifestSchema.ts` is correct. That covers table names, enum values, slot hashes
   and category strings.
4. The field names and nesting in `definitionBuilders.ts` are correct.
5. A weapon's stat group lists the stats that apply to it.
6. A plug's category identifies its socket's role. Trait sockets appear in column order.
7. A normal and an enhanced trait have exactly the same name, and differ in both type label and tier.
8. An exotic catalyst is offered by a socket of its weapon, next to a dummy placeholder in the
   category `v400.empty.exotic.masterwork`. Catalysts linked only through records or socket types
   would not be found.
9. `currentlyCanRoll` in a plug set describes that perk on every weapon that uses the set.

## Private check

This needs the owner's explicit go-ahead within the scope of
[#24](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24). Until then, do not run
it.

1. On the owner's Mac, keep the unmodified Manifest outside the repository, as described in
   [Private local data](PRIVATE_DATA.md).
2. Open it with `sqlite3 'file:/absolute/path/manifest.content?mode=ro&immutable=1'`. Record its
   checksum before and after.
3. Check the storage assumptions. Repeat the last two statements for each table in `DEFINITION_TABLES`.

   ```sql
   PRAGMA encoding;
   SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name;
   SELECT typeof(id), typeof(json), count(*), min(id), max(id)
   FROM DestinyInventoryItemDefinition GROUP BY 1, 2;
   SELECT count(*) AS mismatches FROM DestinyInventoryItemDefinition
   WHERE json_extract(CAST(json AS TEXT), '$.hash') IS NOT (id & 4294967295);
   ```

4. Compare a few weapons with the game for assumptions 2 to 9. Include a reissue, a weapon with
   enhanced perks, a sword, and exotics with and without a catalyst.
5. Record only the Manifest version and a pass or fail for each assumption on the ticket. Never copy
   rows, names, descriptions, images or files into Git, CI, issues or logs.
6. Correct `manifestSchema.ts` or the builders for each failure, keep the fixtures synthetic, and
   raise the fixture version.
