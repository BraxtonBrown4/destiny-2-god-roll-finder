# Synthetic Manifest fixtures

`FIXTURE_VERSION` in [manifestFixture.ts](../tests/fixtures/manifest/manifestFixture.ts) holds the
fixture version. Raise it when a merged change to the rows or expected results changes what a test
proves.

The fixtures let tests query a Manifest-shaped SQLite database without any Bungie content. They show
that the code matches our assumptions, not that the assumptions match Bungie's data.

## Contents

| File in `tests/fixtures/manifest/` | Purpose                                                             |
| ---------------------------------- | ------------------------------------------------------------------- |
| `definitionBuilders.ts`            | Writes the assumed JSON structure of each definition                |
| `sharedDefinitions.ts`             | The plugs, plug sets, stats and other rows that several weapons use |
| `weaponScenarios.ts`               | Each weapon's own row beside its hand-written expected result       |
| `manifestFixture.ts`               | Builds the database in a temporary folder and opens it read-only    |
| `nodeSqlite.ts`                    | Replaces the Expo SQLite bridge with real SQLite in Node            |

| Scenario                                                                                                                                                      | Covers                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `originalRelease`, `reissue`                                                                                                                                  | Same name with different hashes, versions, stats and perks; valid and invalid rolls            |
| `enhanced`                                                                                                                                                    | A linked normal and enhanced perk, and perks with only one version                             |
| `sameNamePerks`                                                                                                                                               | Same-name perks that must not be linked, and unclear enhanced markers                          |
| `exoticWithCatalyst`, `exoticWithoutCatalyst`                                                                                                                 | A catalyst with a known and an absent effect; a placeholder without a catalyst                 |
| `exoticMissingCatalyst`                                                                                                                                       | A catalyst whose definition is absent                                                          |
| `unusual`                                                                                                                                                     | Sword, stock and grip parts, an unrecognized and a mixed socket, and unknown classifications   |
| `missingData`, `wrongTypes`, `brokenReferences`                                                                                                               | Absent fields, fields of the wrong type, and references to absent or malformed definitions     |
| `damagedStats`, `damagedSources`                                                                                                                              | A damaged and a repeated stat group entry, and each way a socket can be incomplete             |
| `combinedSources`, `initialOutsidePool`                                                                                                                       | A reusable list with a shared set, and an initial plug that the randomized set lacks           |
| `unusableEarlierSocket`, `incompleteEarlierSocket`, `mixedEarlierSocket`, `unrecognizedIncompleteSocket`, `unrecognizedUnusableSocket`, `emptyCategorySocket` | Each reason for an unknown [trait column](../ARCHITECTURE.md#trait-columns)                    |
| `OTHER_ITEMS`                                                                                                                                                 | Damaged JSON, wrong or signed embedded hashes, an absent item and an item that is not a weapon |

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
   blob, without a byte-order mark or a trailing zero byte. The JSON embeds the same identifier as an
   unsigned `hash`.
2. A hash of zero means "no reference".
3. Every value in `manifestSchema.ts` is correct. That covers table names, enum values, slot hashes,
   category strings and trait labels.
4. The field names and nesting in `definitionBuilders.ts` are correct.
5. A weapon's stat group lists the stats that apply to it, each once.
6. Every weapon has a list of socket entries. A plug's category identifies its socket's role, and trait
   sockets appear in column order.
7. A normal and an enhanced trait have exactly the same name, and differ in both type label and tier.
8. An exotic catalyst is offered by a socket of its weapon, next to a placeholder in the category
   `v400.empty.exotic.masterwork`. No real catalyst uses that category. Catalysts linked only through
   records or socket types would not be found.
9. `currentlyCanRoll` in a plug set describes that perk on every weapon that uses the set.
10. A randomized plug of one socket combines with every randomized plug of the others. An initial plug
    that its socket's randomized set lacks may belong to a fixed roll, so it is not proven to combine
    with them. [#54](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/54) decides what
    the finder does with it.
11. The Manifest supplies no dependable release name for a weapon version.

## Private check

This needs the owner's explicit go-ahead within the scope of
[#24](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24). Until then, do not run
it. Never copy rows, names, descriptions, images or files into Git, CI, issues, chats or logs.

### Counts

These commands print only checksums, table names from this repository and counts. On the owner's Mac,
keep the unmodified Manifest outside the repository, as described in
[Private local data](PRIVATE_DATA.md). Set the first line to its path, without spaces or `%`, `?` and
`#`.

```bash
MANIFEST=/absolute/path/manifest.content
shasum -a 256 "$MANIFEST"
manifest() { sqlite3 -header "file:$MANIFEST?mode=ro&immutable=1" "$1"; }
manifest "SELECT count(*) = 1 AS is_utf8 FROM pragma_encoding WHERE encoding = 'UTF-8'"
for TABLE in DestinyDamageTypeDefinition DestinyEquipmentSlotDefinition \
  DestinyInventoryItemDefinition DestinyPlugSetDefinition DestinySandboxPerkDefinition \
  DestinyStatDefinition DestinyStatGroupDefinition; do
  manifest "
    WITH source AS (
      SELECT id, json, CAST(json AS BLOB) AS bytes, CAST(json AS TEXT) AS body FROM $TABLE
    )
    SELECT '$TABLE' AS checked_table,
      count(*) > 0 AS has_rows,
      total(typeof(id) <> 'integer' OR id NOT BETWEEN -2147483648 AND 2147483647) AS bad_ids,
      total(typeof(json) = 'text') AS stored_as_text,
      total(typeof(json) = 'blob') AS stored_as_blob,
      total(substr(bytes, -1) = x'00') AS trailing_zero_bytes,
      total(substr(bytes, 1, 3) = x'EFBBBF') AS byte_order_marks,
      total(json_valid(body) IS NOT 1) AS invalid_json,
      total(CASE WHEN json_valid(body)
        THEN json_extract(body, '\$.hash') IS NOT (id & 4294967295) END) AS hash_mismatches
    FROM source"
done
```

Expect 1 for `is_utf8` and `has_rows`, and 0 for everything except the two storage counts. A trailing
zero byte or byte-order mark means that `ManifestDefinitionRepository` must remove it before parsing.

The next command counts weapons that break an assumption. Expect 0 for every count. A few unknown types
or ammo values could be real additions rather than mistakes.

```bash
manifest "
  WITH weapon AS (
    SELECT CAST(json AS TEXT) AS body FROM DestinyInventoryItemDefinition
    WHERE CASE WHEN json_valid(CAST(json AS TEXT))
      THEN json_extract(CAST(json AS TEXT), '\$.itemType') = 3 END
  )
  SELECT count(*) = 0 AS no_weapons_found,
    total(coalesce(json_extract(body, '\$.itemSubType') NOT IN
      (6, 7, 8, 9, 10, 11, 12, 13, 14, 17, 18, 22, 23, 24, 25, 31, 33), 1)) AS unknown_types,
    total(coalesce(json_extract(body, '\$.equippingBlock.ammoType') NOT IN (1, 2, 3), 1))
      AS unknown_ammo,
    total(coalesce(json_extract(body, '\$.equippingBlock.equipmentSlotTypeHash') NOT IN
      (1498876634, 2465295065, 953998645), 1)) AS unknown_slots,
    total(coalesce(json_extract(body, '\$.defaultDamageType') NOT IN (1, 2, 3, 4, 6, 7), 1))
      AS unknown_elements,
    total(coalesce(json_extract(body, '\$.inventory.tierType') NOT IN (2, 3, 4, 5, 6), 1))
      AS unknown_rarities,
    total(coalesce(json_extract(body, '\$.stats.statGroupHash'), 0) = 0) AS no_stat_group,
    total(json_type(body, '\$.sockets.socketEntries') IS NOT 'array') AS no_socket_list
  FROM weapon"
```

Run `shasum -a 256 "$MANIFEST"` again. The checksum must be unchanged.

### Comparison by eye

Assumptions 5 to 11 also need a person who can see the game. The command below prints real names, so its
output stays on the screen. Do not paste, screenshot or save it. Replace the name in the last line, and
double any apostrophe in it.

```bash
manifest "
  WITH weapon AS (
    SELECT id & 4294967295 AS weapon, CAST(json AS TEXT) AS body
    FROM DestinyInventoryItemDefinition
  ), socket AS (
    SELECT weapon, entry.key AS position, entry.value AS entry
    FROM weapon, json_each(body, '\$.sockets.socketEntries') AS entry
    WHERE json_extract(body, '\$.displayProperties.name') = 'WEAPON NAME'
      AND json_extract(body, '\$.itemType') = 3
  ), listed AS (
    SELECT weapon, position, 'initial' AS source,
      json_extract(entry, '\$.singleInitialItemHash') AS plug, NULL AS can_roll FROM socket
    UNION ALL
    SELECT weapon, position, 'own list', json_extract(item.value, '\$.plugItemHash'), NULL
    FROM socket, json_each(entry, '\$.reusablePlugItems') AS item
    UNION ALL
    SELECT weapon, position, kind.value, json_extract(item.value, '\$.plugItemHash'),
      json_extract(item.value, '\$.currentlyCanRoll')
    FROM socket, json_each('[\"reusable\",\"randomized\"]') AS kind
    JOIN DestinyPlugSetDefinition AS plugs
      ON plugs.id & 4294967295 = json_extract(entry, '\$.' || kind.value || 'PlugSetHash'),
      json_each(CAST(plugs.json AS TEXT), '\$.reusablePlugItems') AS item
  )
  SELECT weapon, position, source, can_roll,
    json_extract(CAST(json AS TEXT), '\$.displayProperties.name') AS name,
    json_extract(CAST(json AS TEXT), '\$.itemTypeDisplayName') AS label,
    json_extract(CAST(json AS TEXT), '\$.inventory.tierType') AS tier,
    json_extract(CAST(json AS TEXT), '\$.plug.plugCategoryIdentifier') AS category
  FROM listed LEFT JOIN DestinyInventoryItemDefinition AS item ON item.id & 4294967295 = plug
  ORDER BY weapon, CAST(position AS INTEGER)"
```

| Look up                      | Pass when                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------- |
| A reissued weapon            | Each version has its own `weapon` number and the perks that the game shows for it                   |
| A weapon with random perks   | The `frames` positions are its trait columns from left to right, and no other position is `frames`  |
| The same weapon              | Perks marked 0 in `can_roll` no longer drop, and the `initial` perk is also in the randomized set   |
| A weapon with enhanced perks | Both versions have the same name, with label `Trait` and tier 2, and `Enhanced Trait` and tier 3    |
| A bow, a sword and a glaive  | Every part has a category from `SOCKET_ROLE_CATEGORIES`, or is not a perk                           |
| An exotic with a catalyst    | One position lists the placeholder category and the catalyst, and the catalyst has another category |
| An exotic without a catalyst | No position lists a catalyst                                                                        |

### Record

Record only the Manifest version and a pass or fail for each assumption on the ticket. For each
failure, correct `manifestSchema.ts` or the builders, keep the fixtures synthetic and raise the fixture
version.
