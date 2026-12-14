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
- Store game records in local SQLite and downloaded artwork in persistent app storage. Query SQLite
  for searches and details so they work offline after initialization. Use Bungie hashes to identify
  distinct weapon versions.
- Keep user settings separate from replaceable game data. Keep temporary download and processing
  state separate from both. Treat the app build version, SQLite schema version and installed
  Manifest version as independent values.

The scaffold runs without environment variables. The [.env.example](.env.example) marks the planned
Bungie key as an empty placeholder. Use an ignored `.env.local` for local configuration when the
integration exists. Treat values bundled in a mobile app as extractable and keep private secrets
out of app code, Git and logs. Bungie access and content-use review is tracked in
[#24](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/24).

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

## Bootstrap decisions

Use free local tooling and standard GitHub-hosted CI for this public repository. The target is zero
incremental development and hosting cost. Paid builds, subscriptions and services require explicit
approval. See [MVP costs and limits](MVP.md#10-free-first-development-and-cost-disclosure) and
[Testing](TESTING.md#bootstrap-limits-and-cost) for runner and device limitations.
