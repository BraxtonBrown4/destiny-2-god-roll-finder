# Testing

Use Node.js 24.23.0 from [.nvmrc](.nvmrc) and its bundled npm 11.21.3. The lockfile resolves Expo
58.1.5, React Native 0.88.2, TypeScript 6.0.3, Jest 30.5.2, jest-expo 58.0.18 and React Native
Testing Library 14.1.1.

## Local checks

Run these commands from the repository root after staging new files so the tracked-path checks
include them. After the strict install, run `npm run validate` on Linux or macOS to execute
the remaining commands in order, stopping on the first failure. Expo and npm audits can
require network access. Git metadata, Gitleaks, hosted Sonar analysis and simulator or device
checks remain separate.

```bash
nvm use
npm ci --strict-peer-deps --strict-allow-scripts
npm run typecheck
npm run lint
node scripts/verify-eslint.cjs
npm run format:check
npm run check:names
npm run check:architecture
npm run check:docs
node --test scripts/*.test.mjs
node scripts/checkNativeDependencies.mjs
npm run test:ci
npm run check:expo
npm run check:doctor
npm audit
npm audit --omit=dev
```

Use `npm test` for the Jest suite and `npm test -- --watch` during development. Use
`npx expo install --check` to check package compatibility. For Git metadata checks and PR
evidence, see the [README](README.md#issue-linkage-and-evidence).

## Tests and evidence

| Layer                                | Current checks or planned use                                                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jest unit                            | Deterministic search-query fixture. Colocate feature unit tests with their source.                                                                                                                           |
| Router and component                 | The Home smoke test in `tests/integration/` renders the Home route and layout and checks the visible title. Jest runs in Node with native mocks.                                                             |
| Node tooling                         | `scripts/*.test.mjs` exercises validators and developer tooling with passing and failing fixtures.                                                                                                           |
| Native dependency probe              | Checks a file creation event through the prebuilt `@parcel/watcher` binding and loads the prebuilt `fsevents` binding on macOS.                                                                              |
| Native integration and built-app E2E | The [native persistence smoke](#native-sqlite-and-file-persistence) checks Expo SQLite and app documents. Maestro is tracked in [#21](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/21). |

Use deterministic fixtures in required CI. For device and simulator evidence, record the app build,
OS version, device or simulator model, toolchain and observed behavior. The initial iPhone Expo Go
smoke launch is recorded in the MVP. Android phone and tablet support is a stretch goal tracked in
[#20](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/20), outside the MVP test matrix.
The Linux and macOS hosted validation jobs remain required by the MVP testing policy.

The [application database integration suite](tests/integration/appDatabase.integration.test.ts) runs
under Jest and uses file-backed SQLite through the pinned Node runtime. Only the Expo bridge is
substituted in that suite. It exercises first open, reopen, upgrade, rollback, rejection of a newer
schema, SQL bindings, and settings preservation during a simulated game data replacement.
The [schema naming check](scripts/checkNames.test.mjs) inspects the migrated SQLite schema.
The Release persistence smoke also opens the production Expo SQLite connection and checks that
an application setting written before termination can be read after relaunch.

The [Manifest database integration suite](tests/integration/manifestDatabase.integration.test.ts)
also substitutes only the Expo bridge and builds synthetic databases in a temporary directory. It
checks refused writes, unchanged bytes and directory contents, invalid and missing files, failure
when the attachment is writable, and closing. Node's SQLite enables URI filenames itself, so this
suite cannot show that the iOS build flag works. The native smoke below checks that.

The [Manifest store integration suite](tests/integration/manifestStore.integration.test.ts)
substitutes the Expo SQLite and FileSystem bridges with real SQLite and real files, and copies a
synthetic database in place of ZIP extraction. It lists every native step of an installation and of
a recovery, interrupts each one with an error and with a simulated crash, then relaunches and checks
the active version, remaining files and settings. It does not cover iOS file behavior, power loss,
real termination or the time a full integrity check takes on a device.

The [Manifest extractor tests](src/services/manifestExtractor.test.ts) build ZIP bytes and extract them
between real temporary files. They replace only Expo's file API, so native reads, writes and speed
need the native smoke below.

`npm run test:ci` runs Jest noninteractively and measures application source under `src/`. It prints
coverage and writes `coverage/coverage-summary.json` and `coverage/lcov.info`. The approved 80%
new-code coverage target and exclusions are tracked in
[#17](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/17).

## Provisional Manifest testing

Required automated CI uses synthetic deterministic fixtures and actual SQLite query integration where applicable. Include distinct hashes with duplicate names, socket-specific compatible/incompatible perk combinations, normal/enhanced relationships, exotic catalysts, unknown values, malformed databases, update recovery and missing images. Synthetic fixtures must not copy actual game content. Keep fake image sources and network failures controllable; test no persistent cache and verify actual device cache behavior before enabling permitted remote retrieval.

Private local integration against the original unmodified Manifest, only within the permitted scope tracked in #24, checks schema assumptions, real weapon/trait accuracy and read-only enforcement. Record the Manifest version and sanitized pass/fail evidence; never upload real files, keys, images or derived datasets. On physical iPhone measure representative name and multi-perk filter queries, scrolling and memory before optimizing. Preserve the original file and test activation failure/restart with synthetic databases. Verify offline text/data behavior and labeled functional-icon fallbacks now; full offline artwork and persistent storage evidence remain deferred pending clearance. Do not claim full MVP completion from provisional tests.

## iPhone and iPad compatibility

For [#18](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18), the minimum
deployment target is iOS and iPadOS 16.4. The Expo 58.1.2 native template and the owner's Xcode
target settings both show 16.4. The current test target is 27.2, using Xcode 27.2 with the 27.2
simulator runtime and an available physical iPhone on 27.2.1. Recheck the effective minimum
when adding native dependencies.

The scaffold sets portrait and enables tablet support in [`app.json`](app.json). Expo's resolved
native settings include portrait and upside-down portrait on iPhone and both portrait and
landscape orientations with multitasking on iPad. The release matrix calls for upright portrait
on iPhone and portrait, landscape and a resized window on iPad. Check safe areas, title
visibility, clipping and layout at larger accessibility text sizes. Recheck keyboard, scrolling
and touch targets as applicable when the relevant screens exist.

| Target                | OS and device                                | Bootstrap evidence              |
| --------------------- | -------------------------------------------- | ------------------------------- |
| Minimum compact phone | iOS 16.4, iPhone SE (3rd generation)         | Untested                        |
| Minimum large phone   | iOS 16.4, iPhone 14 Plus                     | Untested                        |
| Minimum tablet        | iPadOS 16.4, iPad (10th generation)          | Untested                        |
| Current compact phone | iOS 27.2, iPhone 17e simulator               | Native Debug Home screen passed |
| Current large phone   | iOS 27.2, iPhone 18 Pro Max simulator        | Native Debug Home screen passed |
| Current tablet        | iPadOS 27.2, iPad Pro 13-inch (M5) simulator | Native Debug Home screen passed |
| Physical iPhone       | iOS 27.2.1, iPhone17,3 model identifier      | Native Debug Home screen passed |
| Physical iPad         | Supported iPad, subject to availability      | Untested                        |

### December 11, 2026 native evidence

The owner tested the scaffold from `f49ef0bba80061e0a83b9fc764beda2b73ecd9d7` with app version
1.0.0, Expo 58.1.2, React Native 0.88.2, Xcode 27.2 (27B52) and CocoaPods 1.17.0. The strict
npm install passed. The same Debug simulator build displayed `God Roll Finder` on all three
simulators. The owner installed and launched a separate Debug build on the physical iPhone
using Xcode and free Personal Team signing.

The initial simulator development-URL launch timed out (`simctl openurl` exit 60). The owner
restarted the Mac, booted simulators serially and used `npx expo start --dev-client --localhost`
with the simulator build. The exact timeout cause was not established. Xcode 27.2 exposes
`DeviceHub.app` in its Applications directory. An unrelated iPad Calendar crash did not prevent
the scaffold smoke. The simulator build reported one ExpoModulesCore access-level warning.

On the physical phone, the initial dyld cache copy error coincided with low Mac storage.
The first native launch also lacked a JavaScript bundle URL. The owner subsequently confirmed
the screen rendered. The exact successful Metro connection procedure was not logged, and the
88 warnings displayed after the physical build were not individually reviewed.

- [Simulator evidence](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18#issuecomment-7633613469)
- [Physical iPhone evidence](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18#issuecomment-7636069894)
- [Physical iPhone OS confirmation](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18#issuecomment-7636132761)

These passes cover the Home screen on the four listed targets. Keep 16.4 runtime execution,
a physical iPad, additional orientation and multitasking scenarios, larger accessibility text,
and terminate/relaunch checks recorded as untested. The tests used Debug builds with the
development workflow. Release builds and supported OS versions outside these tested rows
still need coverage where applicable.

### Repeat the native smoke

On a local Mac, use the pinned dependencies from the local checks above. Record the versions
and selected devices using `xcodebuild -version`, `xcrun simctl list runtimes available` and
`xcrun simctl list devices available`. Use `npx expo run:ios --device` to build and select the
target. For simulator reuse, boot one target at a time, install the simulator build with
`simctl install` and open its development URL with local Metro running. For the physical iPhone,
enable Developer Mode, use Xcode local automatic signing with a Personal Team and trust the
local development certificate when required. Check device connectivity to Metro for Debug
launches. Keep generated native files and personal signing information local.

For each run, record the Git SHA, app build, toolchain, model, OS, launch type and result.
Repeat affected rows after Expo SDK, native dependency, layout or OS-support changes. Run the
full minimum/current matrix before release, using a compatible Xcode runtime or a device on
16.4 for minimum coverage. The standard `macos-15` CI job runs Node-level checks within a
15-minute timeout. Its [published runner inventory](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-arm64-Readme.md)
does not list 16.4 or 27.2 runtimes. Use local Xcode for native checks. Free Personal Team
signing is subject to Apple's device and provisioning limits.

## Native SQLite and file persistence

For optional local diagnosis, run the [#19](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/19)
[smoke fixture](tests/native/NativePersistenceSmoke.tsx) on a local Mac with a supported Xcode
simulator from the compatibility matrix above. It uses the pinned Expo SQLite and FileSystem
modules in a native build. It uses synthetic data and needs no Bungie API key, signing team,
or paid service. It runs separately from Jest and the hosted Node-level checks.

From a checkout of the commit to test, create a disposable worktree and use the fixture as its
Home screen. Give the simulator build a separate bundle identifier so it has its own app data.

```bash
git worktree add --detach ../god-roll-native-smoke HEAD
cd ../god-roll-native-smoke
nvm use
npm ci --strict-peer-deps --strict-allow-scripts
cp tests/native/NativePersistenceSmoke.tsx src/app/index.tsx
node <<'NODE'
const fs = require('node:fs');
const app = require('./app.json');
app.expo.ios.bundleIdentifier = 'dev.godrollfinder.persistencesmoke';
fs.writeFileSync('app.json', JSON.stringify(app, null, 2) + '\n');
NODE
npx expo run:ios --configuration Release --no-bundler --device
```

1. Select a simulator, then wait for **Native persistence smoke**. On a fresh install, tap
   **2. Verify after relaunch** first to confirm it fails without the seed data.
2. Tap **1. Seed fixture**. Expect `PASS: row committed, rollback verified, file written.` This
   step queries a bound value containing an apostrophe, commits the fixture row, rejects a second
   transaction and confirms its row is absent. It also writes five known bytes under the app's
   documents directory.
3. Terminate and launch the same installed app from the terminal. The Release build includes the
   JavaScript bundle for relaunch without Metro. Use the simulator UDID from `xcrun simctl list devices booted` if more than one simulator is running.
   Preserve the app data between launches.

   ```bash
   xcrun simctl terminate booted dev.godrollfinder.persistencesmoke
   xcrun simctl launch booted dev.godrollfinder.persistencesmoke
   ```

4. Once the smoke screen reopens, tap **2. Verify after relaunch** before seeding again. Expect
   `PASS: committed row and file bytes persisted; rollback stayed absent.` The verification reads
   both rows and compares the persisted file byte for byte.
5. Tap **3. Check read-only Manifest**. Expect
   `PASS: Manifest read, writes refused, files unchanged, missing file not created.` This step builds
   a synthetic database, opens it through `ManifestDatabase` and reads a row. It then turns off
   `query_only`, attempts writes and a journal mode change, and compares the file's MD5 hash and the
   folder listing with those from before opening. It needs no seed data. Expo Go cannot pass it.
6. Tap **4. Extract large archive**. Expect `Archive ready. Extracting…`, then
   `PASS: Extracted 35 MiB in <seconds> s. The size and hash match.` This step builds a synthetic
   database, compresses it, extracts it through `ManifestExtractor` and compares the size and MD5 hash.
   The time covers extraction only. Building the archive takes longer.

Record the tested commit, Xcode version, simulator model and OS, termination and launch output,
and screenshots or the exact messages from all five checks. The read-only Manifest and extraction
steps have no recorded iOS result yet. For the earlier steps, the [hosted three-device Release
matrix](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49036177544) passed
using fixture revision `1b2502e` and its dependency delta. This is simulator evidence, not
physical-device evidence. Keep the temporary Home route and native project changes in the
disposable worktree.

## Bootstrap limits and cost

The [PR validation workflow](.github/workflows/pr-validation.yml) runs on free standard Linux and
macOS runners for the public repository. The macOS job runs the native dependency probe, Jest and
Node regressions. Linux also runs type checking, lint and its fixtures, formatting, naming,
architecture, documentation validation, Expo compatibility and both npm audits.
The separate Maestro workflow in #128 runs applicable simulator checks on standard
macOS 26 runners. Use local devices for additional compatibility evidence. Expo Go
only supports its bundled native modules, and local iOS signing has free-account limitations.
Paid device farms and cloud builds require explicit approval.

## Merge checks

[Protect main](CODING_STANDARDS.md#61-active-repository-protections) requires all five
GitHub Actions checks on a branch current with `main`. Linux validation includes Expo
Doctor and branch and commit checks. A missing, pending or failed required result
blocks merging. Check `gh pr checks <number> --required` and
`gh pr view <number> --json isDraft,headRefOid,mergeStateStatus`.
Open regular PRs; the absence of draft status does not establish review or merge eligibility.
A conflict-free diff alone does not establish eligibility.

The Maestro aggregate covers Home, shared UI and native persistence on iPhone 17e, iPhone 17 Pro Max
and iPad Pro 13-inch (M5). The selector in #128 permits two skip cases for the build
and simulator jobs. Every changed path must belong to a single category, either
recognized documentation or explicitly listed developer ticket helpers and documentation
checker files. Mixed categories, unknown paths, empty diffs, app changes, workflow edits,
dependencies, configuration and native test changes run the build and all three devices,
one after another in [one simulator job](docs/MAESTRO.md#device-evidence). Treat both sides
of renames as changed. A failed comparison blocks the aggregate. The aggregate itself,
platform validation, Gitleaks and Sonar must pass even for a permitted skip.

If the branch falls behind, fetch the latest base and run
`git merge --no-ff origin/main -m "chore(sync): incorporate current main"`
on the ticket branch. Resolve conflicts explicitly and retain a conventional
subject. Generated merge subjects also undergo commit validation. Push the
synchronized branch, verify fresh checks and review the updated diff.

Resolve review conversations and inspect issue linkage, criteria, title and
evidence. Review workflow changes for reduced scope, unsafe permissions and
silent skips. Recheck eligibility before owner approval. See
[#23](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/23)
for the enforcement evidence.
