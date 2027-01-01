# Destiny 2 God Roll Finder — Coding Standards

**Status:** Finalized v1.2 — All eight standards approved, including automated enforcement and quality gates. Separate ADRs are not required. Exact support matrix, runner availability, tool configuration and coverage measurement will be validated during bootstrap. Developer-only debugging logs are approved; detailed diagnostic UI remains to be determined. Repository bootstrap is in progress: the Expo/TypeScript/Router scaffold has passed an initial iPhone smoke launch and type checking; full CI configuration and enforcement remain pending. Product scope remains governed by `MVP.md` v1.14. TypeScript adoption approved December 8, 2026.

**Approved overarching policy:** Every objectively enforceable engineering standard must have a free automated check wherever practical, run in GitHub Actions and required for merging where repository plan supports it. Rules that cannot reliably be automated require documented review or manual verification. Exceptions must be narrow, justified and reviewed; CI enforcement and its passing/failing cases must be verified during bootstrap. All eight standards are approved; implementation and verification are pending repository bootstrap.

## 1. Naming conventions (approved)

| Category                                       | Convention                                                    | Example                                     |
| ---------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------- |
| Variables and functions                        | camelCase                                                     | `weaponName`, `getWeaponByHash()`           |
| Booleans                                       | Descriptive camelCase, typically `is`, `has`, `can`, `should` | `isLoading`, `hasUpdate`                    |
| Types and interfaces                           | PascalCase                                                    | `Weapon`, `ManifestResponse`                |
| Components and classes                         | PascalCase                                                    | `WeaponDetails`, `ManifestService`          |
| Module-level immutable configuration constants | UPPER_SNAKE_CASE                                              | `BUNGIE_BASE_URL`                           |
| Custom hooks                                   | camelCase with `use` prefix                                   | `useWeaponSearch()`                         |
| Event handlers / callback props                | `handle` / `on` prefix                                        | `handleSearch`, `onSearch`                  |
| Owned SQLite tables                            | plural snake_case                                             | `weapon_perks`                              |
| Owned SQLite columns and indexes               | snake_case; indexes `idx_<table>_<columns>`                   | `weapon_hash`, `idx_weapons_name`           |
| Environment variables                          | UPPER_SNAKE_CASE                                              | `BUNGIE_API_KEY`                            |
| Components                                     | PascalCase `.tsx`                                             | `WeaponCard.tsx`                            |
| Non-component TypeScript modules               | camelCase `.ts`                                               | `manifestService.ts`, `weaponRepository.ts` |
| Hooks                                          | camelCase `.ts`                                               | `useWeaponSearch.ts`                        |
| Tests                                          | Match source basename with `.test`                            | `WeaponCard.test.tsx`                       |
| Feature directories                            | kebab-case                                                    | `god-roll-finder/`                          |
| Static routes                                  | kebab-case                                                    | `weapon-search.tsx`                         |
| Project documentation                          | UPPER_SNAKE_CASE                                              | `CODING_STANDARDS.md`                       |
| Owned static image assets                      | kebab-case                                                    | `solar-icon.png`                            |

Prefer full, meaningful names. Avoid unexplained abbreviations, Hungarian notation and misleading names. Use plural names for collections. Preserve external Bungie fields and framework-required names at their boundaries; map external data into our own conventions. Expo Router special filenames and dynamic route parameters (e.g. `_layout.tsx`, `index.tsx`, `[weaponHash].tsx`), platform suffixes, package/config files, generated files and external downloaded artwork names are exceptions. Do not rename third-party data merely to satisfy linting.

### Required naming enforcement (approved)

- Enforce identifier casing and JSX component casing through ESLint with context-specific rules; use TypeScript-aware ESLint rules and verify their configuration. Boolean prefixes and semantic names require review when not reliably detectable.
- Enforce tracked source file and folder names using `eslint-plugin-check-file` or a small Node validator, including case-sensitive component filename matching and documented framework exceptions.
- Validate owned SQLite schema identifiers against naming patterns in schema tests; validate owned environment variable names in configuration checks.
- Run `npm run check:names` and lint locally and in required CI. Include positive and negative fixtures, including valid Expo Router filenames; reject invalid names with actionable messages. No paid tool is required for these checks.

ESLint checks TypeScript identifier casing and JSX component usage. It allows UPPER_SNAKE_CASE for module-level constants and accepts external object keys as written. Review whether names are descriptive, whether a constant belongs at module scope, and whether hook and handler names express their purpose.

Run `npm run check:names` after staging new or renamed paths. The validator checks tracked directory, source, documentation and image names. It reads tracked dotenv-style `.env`, `.env.*` and `.envrc` files for UPPER_SNAKE_CASE keys and reports only key names. Untracked local environment files and runtime environment variables are outside this check.

- A non-route `.tsx` filename must match its default component export (or a named export when there is no default) exactly. A unit or component test uses the source basename plus `.test` and sits beside its tracked source. Platform-specific tests can match a platform variant or the shared source. Tests belong outside `src/app/`.
- Put standalone TypeScript integration suites under `tests/integration/` as `<camelCase>.integration.test.ts` or `.tsx`, for example `manifestPersistence.integration.test.ts` ([#19](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/19)). Put Maestro flows under `tests/e2e/` as `<kebab-case>.e2e.yaml` or `.yml`, for example `weapon-search.e2e.yaml` ([#21](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/21)). Both directories permit kebab-case subdirectories. These suite names require no companion source. Ordinary `.test` files in either directory still require colocation.
- Expo route groups, camelCase dynamic and catch-all parameters, and the special filenames `_layout`, `+html`, `+native-intent`, `+not-found` and `+middleware`, plus the `+api` route suffix, are allowed inside `src/app/`. The `.android`, `.ios`, `.native` and `.web` suffixes are recognized. Expo handles route placement and platform fallback requirements.
- Exceptions cover the listed root tool configurations, Expo-generated output, GitHub's templates and the existing tooling filenames `scripts/verify-eslint.cjs` and `scripts/fixtures/dev-workflow/mock-gh.cjs`. Downloaded artwork stays outside the tracked repository.
- Future schema tests can import `validateSqliteNames({ table, columns, indexes })` from `scripts/sqliteNames.mjs` and assert an empty diagnostics array for each owned table. Pass each index's name and column names in declaration order. The check enforces snake_case, an ending `s` (excluding `ss`, `us` and `is`) for regular plurals, and exact `idx_<table>_<columns>` spelling. Review grammatical plurality and explicitly review any irregular plural before extending the rule.

Run `node --test scripts/checkNames.test.mjs` to verify the fixtures and CLI exit behavior. CI wiring is tracked in [#22](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/22) and merge-gate enforcement in [#23](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/23).

## 2. TypeScript and formatting (approved)

- Use TypeScript for application source (`.ts` for non-JSX modules, `.tsx` for JSX). JavaScript is allowed for tooling/configuration where required by the framework. Use Expo’s base TypeScript configuration with `strict: true`; prefer inference for obvious local types and explicit contracts at public boundaries.
- Avoid explicit `any`, unsafe assertions and unexplained type-check suppressions. Use `unknown` and narrowing for untrusted data; validate Bungie API and database data at runtime because TypeScript types are erased at runtime. Document and review narrowly justified exceptions.
- Add `npm run typecheck` (`tsc --noEmit`) to local validation and required CI. Verify that an intentional type error fails the check during bootstrap. Use TypeScript-aware ESLint rules and a pinned compatible TypeScript version.
- Approved Prettier defaults: two spaces, single quotes in TypeScript, double quotes in JSX, semicolons, trailing commas where supported, 100-character print width, LF, final newline. No manual formatting disputes; Prettier is authoritative for formatting.
- Prefer `const`, use `let` when reassignment is needed, prohibit `var`. Prefer strict equality, ES modules and `async`/`await` where it improves clarity. Prefer named exports for reusable code; use default exports where Expo Router requires them.
- No unused imports/variables, debugger statements, unhandled promises, unexplained lint disables, or production debug logs. Use an intentional logger for diagnostics, with sensitive values redacted.
- Prefer clear functions with one responsibility, guard clauses when helpful, and named constants for meaningful repeated literals. Do not impose arbitrary line-count limits; review complexity and duplication rather than splitting code purely to satisfy metrics.
- Comments explain why, not obvious syntax. Keep comments and documentation aligned with behavior.

### Formatting enforcement (approved)

- Use Prettier, ESLint and EditorConfig. Provide `npm run lint`, `npm run lint:fix`, `npm run format` and `npm run format:check`; CI runs the non-mutating checks and fails on violations.
- Use standard formatting and linting configuration in version control. Review subjective readability and complexity rather than imposing arbitrary file/function lengths.

Run `npm run lint` for the Expo ESLint rules and TypeScript-aware checks, and `npm run lint:fix` to apply automatic fixes. Run `node scripts/verify-eslint.cjs` after changing the lint configuration to verify the rules with passing and failing examples. ESLint checks React Hooks, unused bindings, unsafe TypeScript operations, unexplained suppressions, unhandled promises, `var` and `debugger` statements. Keep any `@ts-expect-error` or ESLint suppression specific and explain why it is needed. Prettier and EditorConfig are configured for local use. The PR validation workflow runs the formatting check on Linux. Complete CI wiring and required merge enforcement are tracked in [#22](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/22) and [#23](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/23).

#### ESLint compatibility and upgrade path

As of December 9, 2026, ESLint 10 is the maintained upstream line. Expo `58.1.2` recommends `eslint-config-expo@~58.0.4`. The released preset `58.0.4` declares an ESLint peer of `>=8.10`, and two of its dependencies limit the effective range to ESLint 9. The project pins `9.39.5`, the final ESLint 9 release, which reached end of life on August 6, 2026. These lint tools run locally at no additional cost. [ESLint version support](https://eslint.org/version-support/)

| Plugin                 | Expo preset range | Locked version | Highest ESLint peer range |
| ---------------------- | ----------------- | -------------- | ------------------------- |
| `eslint-plugin-react`  | `^7.37.3`         | `7.37.5`       | `^9.7`                    |
| `eslint-plugin-import` | `^2.30.0`         | `2.32.0`       | `^9`                      |

An isolated npm dry run with strict peer checks rejected `eslint@10.16.0` with `ERESOLVE`. Expo also reports that `react/display-name` fails at runtime because the React plugin uses `context.getFilename()`, which ESLint 10 removed. Expo narrowed the preset's peer declaration to `>=8.10 <10` upstream to surface the conflict during installation. The locked React Hooks, typescript-eslint, and ESLint comments packages already declare ESLint 10 support. [Expo compatibility report](https://github.com/expo/expo/issues/53642) · [Expo peer range correction](https://github.com/expo/expo/pull/53661)

Upgrade when Expo publishes a preset for the project's SDK that resolves ESLint 10-compatible releases of both plugins or adopts compatible replacements. Verify the new combination on the pinned Node version with a clean `npm ci --strict-peer-deps`, the scaffold lint, lint fixtures, type checking, Expo's dependency check, and `npm audit`. If support first ships in a later SDK, handle the SDK upgrade separately. Keep strict peer resolution enabled during compatibility verification.

### Developer-only diagnostic logging (approved policy; viewer pending)

- Use a shared application logger rather than direct `console.*` calls in feature code. Record useful diagnostics for Manifest version checks, downloads, processing and validation, image synchronization, database queries/search timing and errors. Prefer structured events with timestamps, severity and operation context.
- Detailed logs must only be visible in developer mode; ordinary users receive actionable, nontechnical error messages. Proposed default: an opt-in Developer Mode setting available only in development builds, off by default, with a local log viewer and Clear Logs action. No remote telemetry, paid logging service, or production diagnostics UI is required for MVP. Review any future release-build diagnostic access separately.
- Never record API keys, authorization headers, tokens, credentials, or unnecessary personal information. Sanitize error details and do not log raw API payloads or full SQL parameters. Log failures with sufficient safe context to diagnose them.
- Inject one [DeveloperLogger](src/utils/logger.ts) into participating services. Call `setDeveloperMode(true)` only on opt-in. Release builds ignore opt-in. Disabling clears the buffer. Use `snapshot()` for local inspection and `clear()` to discard retained events. Do not persist or export snapshots.
- Keep the latest 100 events per instance in memory. This retains recent operation history across retries while bounding memory even during repeated failures. Each event contains a UTC timestamp, severity (`debug`, `info`, `warn`, `error`), an approved operation and an optional failure category. Pass a category such as `timeout` when known. Unexpected errors become `unknown` without inspecting messages or properties. Invalid operations and severities are dropped. Review additions to these allowlists for privacy.
- Enforce no direct console calls through ESLint, with narrowly scoped exceptions for the logger and required tooling. Test developer-mode gating, redaction, buffer bounds (if used), and error reporting; verify the normal UI does not expose technical logs. CI must pass these checks.

The console rule permits calls in two exact paths, `src/utils/logger.ts` for the shared application logger and `scripts/verify-eslint.cjs` for terminal test output. The logger does not write to the console. Viewer and feature integration remain future work.

## 3. Source organization and architecture (approved)

```text
src/
  app/                         # Expo Router route entry points only
    _layout.tsx
    index.tsx
    weapon-search.tsx
    god-roll-finder.tsx
    settings.tsx
    weapons/
      [weaponHash].tsx
  features/
    weapon-search/
    god-roll-finder/
    weapon-details/
    settings/
  components/                  # Shared reusable UI
  hooks/                       # Shared hooks
  services/                    # Bungie requests, updates, image sync
  repositories/                # SQLite queries and persistence
  database/                    # Schema, migrations and connection setup
  utils/                       # Pure shared utilities
  constants/                   # Shared configuration/constants
  assets/                      # Owned bundled assets only
  theme/                       # Shared styling tokens
tests/
  integration/                 # Standalone native and cross-feature integration suites
  e2e/                         # Maestro flows for the built app
scripts/                       # CI validators and developer scripts
.github/                       # Issue/PR templates and workflows
```

Feature-specific components/hooks/tests remain within their feature; promote genuinely shared code only when useful. Colocate unit/component tests with their modules; place cross-feature and database integration suites in `tests/integration/` and Maestro flows in `tests/e2e/`. Routes are thin entry points; use one shared Weapon Details feature. Dependency direction: route/UI -> hooks or application logic -> services/repositories -> database/API/filesystem. Keep SQL and network operations out of rendering components; avoid circular imports and inappropriate cross-feature internals. Validate final layout against the Expo version during bootstrap. No dedicated backend or unnecessary architecture layers.

### Object-oriented application design (approved)

- Use object-oriented design for domain and application behavior, stateful services and repositories. Model coherent responsibilities with TypeScript classes and explicit public contracts; encapsulate internal state and invariants. Use class methods for behavior belonging to an object instead of scattering that behavior across unrelated modules.
- Prefer composition over inheritance; use interfaces and constructor dependency injection for collaborators where appropriate. Keep responsibilities focused, depend on abstractions at useful boundaries, and make services and repositories independently testable with substitutes. Avoid global mutable singletons, needless inheritance, and classes that merely wrap a pure function.
- Keep React UI as function components and hooks. Pure transformations, validators, constants, data-transfer types and framework adapters may remain functions or plain typed data when clearer. Do not force class-based React components or introduce new layers that violate the approved import boundaries.
- During technical review, check the design against the linked ticket. Use tests of observable behavior and failures to show how services meet their contracts. Explain meaningful exceptions and verify encapsulation and dependency direction. Keep TypeScript, naming, architecture and quality checks in place. No class-count rule or separate evidence template is required.

### Required architecture enforcement (approved)

Run `npm run check:architecture` after staging new paths. The validator reads tracked source and the project TypeScript resolution settings. Same-layer imports are allowed except between route entry points. The table shows allowed imports into other local layers.

| Importing layer                                             | Allowed other local layers                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Routes (`src/app`)                                          | Shared UI, hooks, feature public entry points, shared foundation                                   |
| Shared UI (`src/components`)                                | Shared hooks and shared foundation                                                                 |
| Feature                                                     | Shared UI, hooks, services, repositories, shared foundation, and other feature public entry points |
| Shared hooks                                                | Services, repositories, shared foundation                                                          |
| Services                                                    | Repositories, database, shared foundation                                                          |
| Repositories                                                | Database and shared foundation                                                                     |
| Database                                                    | Shared foundation                                                                                  |
| Shared foundation (`utils`, `constants`, `theme`, `assets`) | Other shared foundation folders                                                                    |

A feature publishes its public API through an `index` module at its root. Code in other features and routes imports that entry point. A feature's own modules use direct imports within the feature to avoid cycles through its public entry point. The validator detects cycles in local static imports, re-exports and literal dynamic imports or `require` calls, including type-only dependencies. It checks generic, iOS, Android and web resolution. Put bundled source assets under `src/assets` or the root `assets` directory.

Keep `src/app/` for route entry points. Routes read navigation parameters, declare layouts and route options, and render or delegate to screens. Review that routes stay thin, that both search routes use the same Weapon Details feature, and that rendering code contains no SQL, direct networking or filesystem operations. The validator restricts direct imports of Expo SQLite and filesystem modules by layer. Review calls that static imports cannot identify, including global APIs and computed imports.

Keep unit and component tests beside their source. Put standalone integration suites under `tests/integration/` and Maestro flows under `tests/e2e/`. Both architecture and naming validation reject test files in route directories. The naming check also enforces suite naming and placement and recognizes Expo Router's special names and platform suffixes.

Run `node --test scripts/checkArchitecture.test.mjs` to verify the fixtures. CI wiring is tracked in [#22](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/22).

## 4. Data, security and reliability (Standard #6 approved; enforcement pending)

- Treat Bungie item hashes as identity; normalize values consistently and test hash handling. Do not deduplicate distinct weapon versions by name. Preserve unknown values rather than inventing defaults that misrepresent game data.
- Bind SQL values; allowlist dynamic SQL identifiers/sort expressions. Use transactions, indexes justified by measured queries, and versioned schema changes for databases the app owns and is permitted to modify. During provisional development, query the original Bungie Manifest read-only; never change its schema, contents or indexes. Validate staged data before activation, retain the previous usable database and permitted artwork until successful activation, and clean up temporary files safely.
- Separate game data, user settings and transient download state so game-data updates do not destroy settings. Persistent normalized game data and image storage remain conditional on explicit clearance. Follow the [provisional Manifest plan](ARCHITECTURE.md#provisional-read-only-manifest-plan-owner-approved-december-15-2026): no persistent Bungie image caching before permission, including implicit platform/library caching. After permission, use private persistent image files and app-owned SQLite metadata according to MVP requirements, not cache-only storage.
- All I/O has explicit error handling; support offline/failed updates as specified in MVP. Avoid catch blocks that silently discard important failures. Use bounded retries/timeouts where appropriate and prevent concurrent update operations.
- Keep credentials out of Git, logs, fixtures and artifacts. Provide a safe `.env.example` with placeholders. Assume any key packaged into a mobile client is extractable; no private client secret in app code. Use least-privilege CI permissions, review dependencies, and pin dependencies through the npm lockfile. Never commit downloaded Bungie databases or artwork.
- Use accessible labels/roles for icon-only controls, meaningful loading/error/empty states, and shared styles instead of needless duplication. Device-specific accessibility and visual behavior require manual verification when automated checks are insufficient.

### Security, error handling and logging enforcement (approved)

- Require Gitleaks CLI, ESLint security and logging checks, npm audit and applicable static analysis in CI; enable Dependabot alerts where available. Resolve findings or document narrowly scoped reviewed exceptions. Verify free tool availability and gate behavior during bootstrap.
- Test SQL parameterization and dynamic identifier allowlists, network timeouts and bounded retries, safe database replacement, failure recovery, redaction, bounded log retention, and developer-mode visibility as applicable. Do not expose raw errors to ordinary users; use clear, actionable messages. Architectural and semantic security checks that cannot be automated require review.
- No credentials in Git, logs, fixtures or CI output; use minimum necessary CI permissions. No remote telemetry or paid logging service in MVP. Treat a packaged Bungie API key as extractable, not a private secret. Review any release-build diagnostic access separately.

## 5. Tests and documentation

- Follow approved MVP sections 8–10: every feature has accompanying automated tests wherever possible; manual evidence for remaining AC; bug fixes have regression tests when reproducible. Research/docs-only tickets use suitable verification, not artificial tests.
- Prefer user-observable assertions and synthetic deterministic fixtures; test success, empty, invalid, error and relevant edge cases. No live Bungie API, real Manifest, downloaded assets or credentials in required CI. Distinguish mocked tests from actual SQLite/native integration tests. Private real-Manifest checks must follow the permitted scope and evidence rules in [testing](TESTING.md#provisional-manifest-testing).
- Descriptive `describe` and `it` names (e.g., `it('returns distinct versions with the same name', ...)`). Arrange/Act/Assert where useful. Do not skip, weaken or remove tests just to pass. Coverage is not a substitute for acceptance criteria.
- Update README/setup instructions when commands change; keep `ARCHITECTURE.md` current when the architecture changes, and update MVP only for explicitly approved product scope changes.

### 5.1 Version and device compatibility (approved; exact matrix pending bootstrap)

- Define and document the supported OS versions, device families, screen sizes and orientations before feature development. iPhone and iPad are MVP targets. Design shared code and responsive layouts for phones and tablets from the beginning. Android phones and tablets are stretch goals, not MVP targets; their feasibility spike is deferred. Preserve portable application logic and platform resolution where practical without requiring Android runtime verification during MVP development. Select minimum OS versions from the pinned SDK, native dependencies and available tooling; do not claim unverified support.
- Maintain a compatibility matrix recording app version/build, Expo SDK, React Native, Node, Xcode, OS version, device/simulator model and test result. Test the minimum supported OS and a current supported OS, compact and large phone screens, and at least one physical iPhone. Record untested configurations rather than claiming support. Include iPad simulator coverage at minimum; physical iPad testing if available. Android emulator and physical device testing is deferred to the Android stretch goal. Exact device models, OS versions and orientations will be selected during bootstrap and reviewed during bootstrap. Record simulator-only coverage explicitly.
- Pin compatible dependency/toolchain versions using the npm lockfile and documented setup; verify Expo dependency compatibility (e.g. `npx expo install --check` and `npx expo-doctor`) in CI after validating the selected SDK. Test dependency upgrades and app upgrades, including SQLite schema migration, retained settings and existing downloaded data. Keep the app version/build, local schema version and Bungie Manifest version distinct.
- Use local simulators and physical-device testing first. No paid device farm is required. Document runner availability, free-tier quotas, any unavoidable costs and untested coverage; do not silently bypass a required check. Revalidate the matrix for dependency changes and before release.

### 5.2 UI testing (approved; execution implementation pending bootstrap)

- Each UI feature must have accompanying automated UI/component tests where feasible. Use React Native Testing Library and jest-expo to test user-observable rendering and interaction, accessibility labels, loading/error/empty states, and navigation behavior rather than implementation details.
- Maintain automated end-to-end UI flows on a built app using a free local runner such as Maestro, subject to a bootstrap proof of concept. Cover weapon search, filter selection and manual application, collapsed results, details/back navigation and preserved state, enhanced/exotic perks, update/skip/retry, and offline search. Add relevant flows with each feature; use deterministic fixtures and no live API dependence for required CI.
- Verify layout, safe areas, keyboard, scrolling, touch targets and supported display/text sizes on the documented device matrix. Use a physical iPhone for native storage, network and device-specific behavior. Screenshots/manual evidence supplement, not replace, automated behavioral tests. Visual snapshot testing may be evaluated separately.
- Require applicable automated suites to pass before merge. Run component tests in PR CI and establish a reproducible built-app E2E merge check using available free macOS runners or an explicitly reviewed alternative; establish a broader compatibility matrix run before release and on relevant changes. Any limitations must be documented and approved, not treated as a successful test. Include AC-to-test mapping and device evidence when required.
- Free-first tools: Jest/jest-expo, React Native Testing Library, local Maestro runner, Xcode Simulator and local iPhone. Cloud device farms and paid testing services are not approved. Validate free runner quotas and supported simulator runtimes during bootstrap.

### 5.3 Testing standard (Standard #5 approved; tooling validation pending)

- Every feature must include tests for applicable layers: Jest unit tests, React Native Testing Library component tests, real SQLite/native integration tests, and Maestro end-to-end flows when relevant. Use shared deterministic fixtures and reuse cross-platform flows where practical; no live Bungie service dependency in required CI. Reproducible bug fixes require regression tests. Document manual device/visual checks against individual AC when automation is impractical.
- Required PR gates: run all applicable established automated suites, including built-app UI tests on supported platforms using verified free runners or an explicitly approved reproducible local alternative. Run the broader minimum/current OS and screen-size matrix before release and on relevant changes. Missing or failed required checks are not passes; do not weaken suites to merge.
- Approved initial new-code coverage target: at least 80% where measurable and applicable, subject to bootstrap verification of SonarQube/free fallback; critical search, perk compatibility and update recovery behavior must have direct AC-linked tests regardless of coverage. Coverage does not prove correctness.
- Use responsive layouts based on available window width (e.g. `useWindowDimensions`), safe areas and accessible controls; avoid phone-only fixed dimensions and unnecessary platform-specific code. Validate tablet layouts, keyboard, scrolling and orientation/window resizing within the supported matrix. No separate codebase, paid device farm or paid CI upgrade without approval.

## 6. Git and pull requests

Required branch names: `<type>/<issue-number>-<short-kebab-description>`, e.g. `feat/42-weapon-search`, `fix/57-manifest-retry`. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`, `perf`, `spike` (branch only as needed). Commit messages and PR titles must follow Conventional Commits, e.g. `feat(search): add partial weapon name matching`, `fix(manifest): preserve previous database`. Validate branch names and authored commits in CI and check the current PR title during technical review; squash merge only, with a compliant final subject and appropriate closing issue reference. Automatically delete merged branches, disallow direct and force pushes to `main`, require passing checks and resolution of PR conversations. Narrow exceptions for generated/bot commits and bootstrap must be documented.

Run the local checks with `npm run check:git -- <branch|title|squash> <value>` or `npm run check:git -- commits <base-ref> <head-ref>`. Branches require a positive issue number without leading zeroes and a lowercase alphanumeric description separated by single hyphens. Subjects use `type(scope)!: description`. Scope and the breaking-change marker are optional. Subject types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, and `test`.

The commit check covers every subject reachable from the head and outside the target base history, including merge commits introduced on the ticket branch. This keeps inherited history outside the check even if it predates the conventions. GitHub's generated `(#123)` suffix is allowed on a compliant squash subject. Generated subjects still need a compliant header. Bot names, email addresses, and branch prefixes grant no exemption. Any future automated exception needs maintainer approval, a documented scope, and independently verified provenance. The local validator uses full Git history and checks metadata format.

Make small, atomic Conventional Commits at logical milestones; review the staged diff and use focused checks. Batch local commits for a meaningful push instead of triggering CI for each checkpoint. Keep squash merging. Open regular PRs, not drafts; clearly record incomplete evidence and preserve all merge gates. Each PR follows MVP section 9. Link a valid ticket and explain how the tests or observations support its criteria. Use interim references for partial work and close the ticket only when all criteria are satisfied. Reviewers check the current ticket, title, code, results and any justified exceptions before owner approval. See [issue linkage and evidence](README.md#issue-linkage-and-evidence).

### 6.1. Active repository protections

The active [`Protect main` ruleset](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/rules/29073655) targets the default branch and enforces:

- Pull requests before merging.
- Prevention of branch deletion and force pushes on the default branch.
- Linear commit history.
- Resolution of all pull request conversations.
- Squash merging only.
- No bypass actors.

Automatic deletion of merged development branches is enabled in repository settings (`delete_branch_on_merge: true`).

During solo development, zero independent pull request approvals are required. All changes must still undergo review and applicable validation before merging.

The branch must include current `main`. GitHub requires five checks from GitHub Actions (app ID `15368`) on the current revision: `Validation (Linux)`, `Validation (macOS)`, `Gitleaks`, `SonarQube quality gate` and `Native smoke (iOS and iPadOS)`. See [merge checks](TESTING.md#merge-checks) for simulator selection and synchronization.

## 7. Enforcement plan (free-first)

| Standard                                              | Proposed free check                                                                           | Limit / review                                                                     |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| TypeScript/React conventions, hooks, unused variables | ESLint + Expo config; TypeScript-aware rules and targeted naming rules                        | Configure exceptions and test rules; semantic naming remains review                |
| File/folder names                                     | Small Node script scanning tracked source paths                                               | Route/config/generated/platform exceptions required                                |
| Static type checking                                  | `tsc --noEmit` via `npm run typecheck`                                                        | Strict mode; external data still requires runtime validation                       |
| Formatting                                            | Prettier `--check`                                                                            | Enforce agreed settings                                                            |
| Imports and architecture                              | ESLint restrictions, optional boundary/cycle check                                            | Review overall design; avoid expensive tooling without need                        |
| Branch / PR title                                     | `npm run check:git`                                                                           | Checks ticket branches and commit, PR, and squash subjects                         |
| Issue linkage and evidence                            | Technical review                                                                              | Confirm the current ticket, criteria and supporting results before approval        |
| Tests/coverage                                        | Jest, jest-expo, RNTL and real SQLite/native tests where appropriate                          | Initial 80% new-code coverage target approved; verify measurement during bootstrap |
| UI end-to-end and compatibility                       | Local Maestro or equivalent, simulator runs, Expo dependency checks, documented device matrix | Verify runner support and quotas; physical checks require evidence                 |
| Static analysis                                       | SonarQube Cloud free plan if supported; ESLint SonarJS + duplication checker fallback         | Verify plan quotas/PR analysis; no paid upgrade without approval                   |
| Dependency/secret checks                              | npm audit, Dependabot alerts, Gitleaks CLI                                                    | Document reviewed exceptions; avoid blanket ignoring failures                      |
| Manual device/UX/architecture verification            | PR evidence and review                                                                        | Cannot be fully automated                                                          |

Validation scripts include `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:names`, `npm run test:ci` and aggregate `npm run validate`. Use `npm ci` on CI with a committed lockfile and agreed Node version. Prefer reproducible local checks that also run in Actions. Optional pre-commit hooks are convenience, not security or merge enforcement. Require applicable stable CI checks in GitHub rulesets as defined in MVP; demonstrate failing and passing examples. GitHub Free public repo supports hard merge gates; private Free does not provide equivalent native protection. The project repository has been created as public; configure and verify protections during bootstrap. No paid service without approval. For every adopted capability without a free equivalent, document cost and limits as required by MVP section 10.

## 8. Implementation decisions remaining after standards approval

- Exact minimum OS versions, orientations and device/OS test matrix; UI/E2E runner and merge-check implementation (testing policy approved).
- Detailed developer-mode UI and any future release-build diagnostics access.
- Quality gate measurement/exclusions, exact tool configurations and test split (thresholds approved in section 11).
- Runner quotas, branch protection implementation and any free-tier constraints.

Version this approved document in Git alongside `MVP.md` and reference it from issue/PR templates and CI setup tickets. Future standards changes require explicit review and approval.

## 9. Incremental UI/UX review during implementation (approved)

- Review screens and interactions incrementally in Expo as part of their implementation tickets. Figma and separate pre-development wireframes/prototypes are optional, not merge or feature-development prerequisites. Record approved UI decisions in `MVP.md` or relevant GitHub tickets; link applicable acceptance criteria, UI tests and manual visual/device verification in PRs. Product scope remains governed by `MVP.md`.
- Cover navigation, themes (theme switching remains stretch only), search and results, weapon details, settings/developer mode, Manifest update states, responsive phone/tablet layouts and accessibility. Do not treat proposed layouts as approved. Review scope changes explicitly; no paid design tooling authorized.

## 10. Documentation standards (Standard #7 approved; enforcement implementation pending)

Maintain documentation in Git alongside the implementation; update it in the same PR when affected. Prefer concise, accurate documentation over duplicating source code.

| Document              | Purpose                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `README.md`           | Project overview, setup, pinned prerequisites, run/test commands and troubleshooting            |
| `MVP.md`              | Approved product scope, stretch goals and Definition of Done                                    |
| `CODING_STANDARDS.md` | Approved engineering conventions and required checks                                            |
| `ARCHITECTURE.md`     | Major layers, dependency direction, data flow and database overview                             |
| `TESTING.md`          | Test commands, fixtures, coverage, test categories and compatibility matrix (or link to matrix) |
| `CHANGELOG.md`        | User-facing changes organized by release                                                        |
| `.env.example`        | Configuration names with safe placeholder values only                                           |

- Use JSDoc for public/shared interfaces and non-obvious data contracts, parameters, return values and errors; avoid repeating information already expressed by TypeScript types; avoid redundant comments and mandatory comments on trivial code. Explain why complex logic exists, particularly Manifest extraction, perk matching and schema migrations.
- Issue acceptance criteria must be testable; PRs link the issue and map each AC to test or manual evidence. Record any required documentation updates or explain why none are necessary. Change approved MVP scope only with explicit approval.
- Separate Architecture Decision Records (ADRs) are not required. Keep the architecture overview current in `ARCHITECTURE.md`. Record compatibility, free-tier limitations and costs for capabilities without free alternatives; document licensing and attribution obligations before public release.
- Stage new files and run `npm run check:docs` for Markdown style, required files and local Markdown links and images. The checker resolves tracked paths and GitHub-style Markdown heading fragments. Review links inside raw HTML, anchors in non-Markdown targets and the accuracy of external links manually. The check makes no external link requests.
- Run `npm run lint` for JSDoc on exported functions, interfaces and type aliases in feature entry points and shared hook, service, repository, database and utility modules. Document the contract's behavior without restating TypeScript types. These rules exclude route and UI components, tests and declaration files.
- Linux validation checks documentation and lint. Technical review checks evidence, accuracy, relevance and completeness.
- No separate paid documentation platform required; keep Git as the source of truth and link optional design references rather than duplicating them in a separate design document.

### Markdown tooling security

The owner-approved npm override pins KaTeX 0.19.1 only under `markdownlint@0.42.2` and
`micromark-extension-math@3.1.0`. The math extension declares KaTeX `^0.16.0`, which excludes
the patched version for [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7).
Reassess the override when upgrading markdownlint-cli2, markdownlint or the math extension. Remove
it once the upstream toolchain resolves an unaffected KaTeX release without the override. Verify
a strict lockfile install, Markdown lint and math rendering, documentation regressions, and zero
vulnerabilities in both full and production npm audits before removing it.

## 11. Automated enforcement and quality gates (Standard #8 approved)

- The public repository uses GitHub Free and the [active repository protections](#61-active-repository-protections). No paid tools or upgrades without approval.
- Require a valid linked implementation issue with acceptance criteria; check branch and commit conventions in CI and review PR titles and evidence against the criteria. Each feature includes applicable tests and each reproducible bug fix a regression test. Human verification remains necessary for subjective AC; CI cannot establish that checked boxes are truthful.
- Required check categories: naming and architecture boundaries, strict TypeScript checking, ESLint, Prettier, documentation and relative links, secret scanning, dependency vulnerability review, unit/component/real SQLite integration tests as applicable, built-app UI tests under the approved execution policy, Expo compatibility checks, coverage and static analysis. Apply the previously approved 80% new-code coverage target. Verify measurement and exclusions; approved duplication limit is at most 3% on new code, with zero unresolved blocking security issues, all required checks passing, and Sonar's applicable reliability/security/maintainability gate and security hotspot review. SonarQube Cloud is preferred if its free tier supports the workflow; otherwise use free local lint/coverage/duplication tools and document differences.
- Provide a reproducible local `npm run validate` for host-compatible checks and separate documented native simulator/device commands. Use pinned tools and the lockfile; CI uses `npm ci`. Required checks must not be silently skipped, marked `continue-on-error`, or bypassed to merge. The only exception is the npm audit steps under the [audit policy](docs/DEPENDENCY_AND_SECRET_CHECKS.md#npm-audits). Keep exceptions narrow, explicitly approved and auditable. Protect workflow/validator changes through review where possible; use least-privilege CI permissions and no untrusted code with secrets.
- Keep required check names stable. Verify changes against passing and failing cases, including naming violations, type errors, failing tests and quality failures. Record exceptions, runner limitations and manual evidence in the linked ticket.

## References

- [ESLint identifier matching](https://eslint.org/docs/latest/rules/id-match)
- [ESLint file naming plugin](https://github.com/DukeLuo/eslint-plugin-check-file)
- [Expo Router notation](https://docs.expo.dev/router/basics/notation/)
- [Expo Router core concepts](https://docs.expo.dev/router/basics/core-concepts/)
- [Expo ESLint and Prettier](https://docs.expo.dev/guides/using-eslint/)
- [TypeScript naming conventions](https://typescript-eslint.io/rules/naming-convention/)
- [Expo TypeScript guide](https://docs.expo.dev/guides/typescript/)
- [Expo SDK compatibility matrix](https://docs.expo.dev/versions/latest/)
- [Expo Maestro E2E testing](https://docs.expo.dev/eas/workflows/examples/e2e-tests/)
- [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/)
- [commitlint CI setup](https://commitlint.js.org/guides/ci-setup.html)
- See MVP.md sections 9–10 for GitHub, Sonar and cost references.

- [Expo app configuration (tablet support)](https://docs.expo.dev/versions/latest/config/app/)
- [React Native responsive window dimensions](https://reactnative.dev/docs/useWindowDimensions)
- [Expo Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [Maestro supported platforms](https://docs.maestro.dev/get-started/supported-platform)
