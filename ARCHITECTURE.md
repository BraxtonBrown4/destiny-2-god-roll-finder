# Architecture

The MVP is a React Native and Expo Router application with no dedicated backend. The current
scaffold consists of the root stack and Home route in [src/app/](src/app/), plus bundled artwork in
[assets/](assets/). Search and Manifest loading are planned.

## Feature layout

Keep Expo Router entries thin. Place feature components, hooks and colocated tests under
`src/features/`, with separate features for Weapon Search, God Roll Finder, Weapon Details and
Settings. Both search routes use the shared Weapon Details feature. Use `src/components/` and
`src/hooks/` for genuinely shared UI and hooks.

Routes and UI call hooks or application logic. That logic uses services for Bungie requests and
downloaded images, repositories for SQLite queries and persistence, and the database layer for
connections and migrations. Keep SQL and network calls out of rendering components. Stage new
source paths before running `npm run check:architecture`. The allowed imports and review
requirements live in the [coding standards](CODING_STANDARDS.md#required-architecture-enforcement-approved).

Application behavior follows the [object-oriented design standard](CODING_STANDARDS.md#object-oriented-application-design-approved): class-based services and repositories with encapsulated behavior, explicit contracts, and injected collaborators where appropriate. Prefer composition. React screens and hooks remain functional, and simple pure transformations need not become classes. Retain the existing dependency direction and test boundaries.

## Planned data flow

- Check the Bungie Manifest version at startup. Stage and validate a replacement before activating
  it and recording the new installed version. Preserve the previous usable database if an update
  fails.
- Query the original, unmodified English Bungie SQLite Manifest for game data in the provisional private development path. Use Bungie hashes to identify distinct weapon versions. Persistent derived game data and downloaded images require separate permission; see the approved provisional plan below.
- Keep user settings separate from replaceable game data. Keep temporary download and processing
  state separate from both. Treat the app build version, SQLite schema version and installed
  Manifest version as independent values.

The scaffold runs without environment variables. The [.env.example](.env.example) marks the planned
Bungie key as an empty placeholder. Use an ignored `.env.local` for local configuration when the
integration exists. Treat values bundled in a mobile app as extractable and keep private secrets
out of app code, Git and logs. Follow [Private local data](docs/PRIVATE_DATA.md) for environment
files, downloaded Manifests and local databases. Bungie access and content-use review is tracked in
[#24](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24).

## Provisional read-only Manifest plan (owner approved December 15, 2026)

This plan governs development while [Bungie access and content-use review (#24)](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24) remains open. It supersedes conflicting import and image-persistence instructions for provisional work only. The complete offline MVP remains a target, not a claim of legal clearance or completion.

- Keep two logical SQLite databases: app-owned `app-state.db` for settings, permitted search state and installation metadata; and the original Bungie Manifest file for game data. Staged and previous Manifest files may coexist temporarily for safe activation. Never migrate, index, write to, or persist transformed copies of the original game database under this plan. Verify read-only opening and unchanged contents on supported devices; fail closed if the required read-only behavior is unavailable. No persistence across app restarts is added to the existing search navigation requirement.
- Use application-owned TypeScript models and narrow repository contracts with constructor injection into services. A Manifest repository queries the original file using bound values and maps external structures into validated in-memory models. Isolate mapping functions; do not force an Adapter class or add a DI framework. Retain architecture import boundaries. A synthetic repository may support unit tests; real SQLite fixture tests exercise the actual query implementation. Future normalized storage and alternative repository are deferred in [#145](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/145), subject to clearance and an approved migration plan.
- Stage the archive, safely extract and validate the original SQLite database without changing its contents, and activate only after validation. Preserve the previous usable file and app-owned settings on error or interruption. Validate file/schema integrity and required definitions, and test weapon identity, socket compatibility, variants and catalysts independently. Do not infer compatibility from names.
- Separate image retrieval from persistence through a shared service. Distinguish functional perk/frame icons, weapon thumbnails and decorative artwork. Use actual Bungie image URLs only when display/retrieval is permitted; until then use synthetic assets for development. Explicitly prevent persistent disk caching before storage permission, including platform/library caching; verify behavior, and disable real retrieval if this cannot be established. Functional missing icons use a readable name/accessibility label and inspection; decorative images may use placeholders. Remote icons are not guaranteed offline.
- After permission, [#146](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/146) adds an inventory in app-owned SQLite and stores actual permitted image files inside the private persistent application filesystem, not SQLite BLOBs. Deduplicate source paths, prioritize perk and frame icons before weapon thumbnails and other permitted images, synchronize new/changed/missing files and clean obsolete files only after successful activation. Full-size screenshots remain outside MVP. Image metadata must not imply permission to persist other transformed game data.
- Use synthetic fixtures for required CI and private local integration against the unmodified real Manifest only within the owner's limited interpretation recorded on #24. No keys, downloaded Manifest files, assets or derived dumps in Git, CI or uploaded artifacts. Benchmark actual search latency, memory and scrolling on a physical iPhone before optimizing; any temporary memory caching requires confirmation of permitted use and measured need. Do not change the original database to optimize it.

Private metadata/download testing and synthetic work may continue within the previously authorized scope. Real read-only queries and image display remain conditional on permitted use; no expanded rights, persistent artwork, normalized persistence, public release or monetization are authorized. Keep the original requirements and public-release gate #77 open. See [MVP](MVP.md#4-scope-notes-and-implementation-decisions) and [testing](TESTING.md#provisional-manifest-testing).

## Application SQLite

`openAppDatabase` opens `app-state.db` in Expo SQLite's app database directory and applies the
pending owned migrations before returning a connection. The caller closes the connection when
finished. The migration runner takes a SQLite write lock before reading history and commits the
changes and version records together. Append each new version to the migration list without
editing versions that have shipped. An unsupported migration history causes initialization to fail.

`AppStateRepository` keeps preferences in `app_settings`, disposable operation entries in
`transient_state_entries`, and the last successful activation in `manifest_installations`.
The future installer replaces only the separate game data file and calls
`recordManifestInstallation` after activation succeeds. It can clear transient entries independently
of settings. Migrations run against `app-state.db`.

`schema_migrations` tracks the application database schema version. The app version comes from
Expo's [app configuration](app.json) and the installed Manifest version comes from Bungie via
the installation record. These values advance independently.

## Manifest SQLite

`ManifestDatabase.open` takes the plain `file:///` URI of an existing Manifest and is the only
supported way to open one. Expo SQLite always opens files as writable, so the class opens an
in-memory database and attaches the Manifest to it as `manifest`.

- **Enforced by SQLite:** the attachment uses `mode=ro&immutable=1`. SQLite refuses writes, does not
  create a missing file and leaves no journal files beside the Manifest.
- **Checked on every open:** a `DELETE` that matches no rows must fail with SQLite's read-only error.
  Success or any other error closes the connection and rejects. There is no writable fallback.
- **Advisory only:** `PRAGMA query_only` can be switched off and does not block a journal mode change.
  `readAll` also accepts only statements that start with `SELECT` or `WITH`, so callers cannot
  attach, detach or reconfigure databases by accident.

Attaching by URI needs the `SQLITE_USE_URI=1` build flag, set through the `expo-sqlite` plugin in
[app.json](app.json). Expo Go lacks the flag and cannot open the Manifest, so Manifest features need
a native build. The flag applies only while `expo-sqlite` compiles from source, as the pinned version
does. Without it, opening fails. iOS behavior is unproven until the
[native smoke](TESTING.md#native-sqlite-and-file-persistence) passes.

`immutable=1` tells SQLite that the file never changes while it is open. The installer
([#35](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/35)) must close the
database before replacing or deleting the file, and use a new filename for each Manifest version.
`close` waits for active reads. If it rejects, the file can still be open, so retry it first.

Only UTF-8 databases can be attached. Confirm the real Manifest's encoding before its first permitted
use.

### Weapon data contracts

[weaponModels.ts](src/repositories/weaponModels.ts) defines the in-memory weapon models and the
`DefinitionRepository` contract that the mapping code uses. `ManifestDefinitionRepository` implements
it over an injected `ManifestReader`. It reads any number of definitions by hash with one bound query
and reports each as `found`, `missing` or `malformed`, so one damaged row does not fail the others.
Fields inside a found definition are still unchecked. Read them with
[jsonFields.ts](src/utils/jsonFields.ts), where `hasField` tells an absent field apart from a damaged
one.

Hashes are unsigned in the app and signed 32-bit row ids in the Manifest. Convert them only through
[bungieHash.ts](src/utils/bungieHash.ts). Every assumed Bungie number, table name and category string
belongs in [manifestSchema.ts](src/constants/manifestSchema.ts). They remain unverified until the
[private check](docs/MANIFEST_FIXTURES.md#private-check). Unrecognized values stay `unknown`, `other`
or null.

#### Trait columns

`WeaponSocket.traitColumn` numbers a weapon's trait sockets in order. A number is given only when it is
certain, because a wrong one would confirm an impossible roll, which is worse than missing a possible
one. Once an earlier socket might also be a trait socket, every later trait socket has a null column.

An earlier socket raises that doubt when its role is `other` and at least one of these is true:

- it holds a trait plug,
- it is not complete,
- it lists a plug without a usable category.

Any other earlier socket leaves the numbering alone: one with a known role, even if incomplete, one that
is complete and empty, and a complete one whose plugs all have a category but include no trait plug.

## Bootstrap decisions

Use free local tooling and standard GitHub-hosted CI for this public repository. The target is zero
incremental development and hosting cost. Paid builds, subscriptions and services require explicit
approval. See [MVP costs and limits](MVP.md#10-free-first-development-and-cost-disclosure) and
[Testing](TESTING.md#bootstrap-limits-and-cost) for runner and device limitations.
