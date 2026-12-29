# Native simulator checks

On a Mac with Xcode, CocoaPods, JDK 17 or newer and the [pinned Node and npm](../TESTING.md),
run this command after committing the revision to test.

```bash
bash scripts/nativeSmoke.sh
```

The [PR workflow](../.github/workflows/native-smoke.yml) checks the GitHub merge revision
on standard public macOS 26 runners. Local execution builds HEAD and runs the same models
serially. Keep the Mac logged in. The runner opens Simulator automatically and removes
only the devices it creates. It selects the newest installed iOS runtime by default.
Set `IOS_RUNTIME=27.2` locally to require that version. Hosted smoke coverage is separate
from the [compatibility matrix](../TESTING.md#iphone-and-ipad-compatibility).

## Build and selection

[The selector](../scripts/selectNative.mjs) skips simulators only for a nonempty diff
entirely in one of two groups. Documentation includes listed root Markdown files and
Markdown under docs. Tooling includes only the listed ticket workflow helpers, their
test and mock, and the documentation checker and its test. These tools have no role
in building or running the app. Mixing groups, changing app code, dependencies, config,
workflows or native tests, deleting app files, unknown paths and empty diffs all run
the full matrix. Both sides of renames count. A failed diff blocks the gate.
Other CI checks still run.

The build job uses the npm download cache and a strict clean install. Both suites use the same
native modules. The persistence build copies the [tracked fixture](../tests/native/NativePersistenceSmoke.tsx)
into the disposable Home route. Missing fixture data fails the build.

The exact native cache key includes toolchain versions and tracked file hashes except
TypeScript under src, Markdown under docs and YAML flows under tests/e2e.
The cached Release simulator app excludes the main bundle and bundled asset directory.
On every run, Expo generates fresh Home and fixture bundles and assets, then the runner
signs each copy locally. A run-specific archive carries all three apps and the tested revision.
Every simulator checks the revision before installation. No signing credentials are used.

## Device evidence

One build feeds independent iPhone 17e, iPhone 17 Pro Max and iPad Pro 13-inch (M5)
jobs. Each uses checksum-verified Maestro 2.13.0 with a six-minute driver startup limit.
Jobs run concurrently as hosted capacity allows. Each device runs all three flows.

- [Home](../tests/e2e/home.e2e.yaml) checks the title after clean launch and restart.
- [UI](../tests/e2e/ui.e2e.yaml) uses a [test-only Expo screen](../tests/native/NativeUiSmoke.tsx)
  in a separate disposable bundle. Review dark and light controls-and-error and empty screenshots in each
  native artifact for safe margins, wrapping, readable contrast and tablet column width.
  Only the fixture offers a light preview after the first Retry. Loading stays visible as an independent sample while Retry changes error to empty.
- [Persistence](../tests/e2e/persistence.e2e.yaml) requires a missing table before seeding,
  checks transaction and file creation, then verifies the committed row, absent rollback
  row and exact bytes after a process restart without clearing data. It ends with the read-only
  Manifest check, which allows up to 60 seconds and accepts only its pass message.

Inspect the printed evidence directory or seven-day Actions artifacts for run logs,
durations, exit codes, JUnit reports and screenshots collected before completion or failure.
The build archive expires after one day. Review logs before sharing them externally.

## Verification before enforcement

Record Actions URLs, base, head and tested merge SHA, cache hit, job durations and total
elapsed time including queueing. Compare a docs-only PR (1–3 minutes), a cold build
(20–30 minutes) and a same-PR source change with matching native inputs (5–10 minutes
for routine simulation). GitHub scopes PR-created caches to that PR. Cross-PR reuse
is not guaranteed. Record queue delays separately.

Protect main requires **Native smoke (iOS and iPadOS)**. The aggregate
accepts successful selection plus either successful build and matrix or an eligible
skip decision with both jobs skipped. On a disposable PR, change the title assertion to an
impossible value, verify assertion failure and blocked merge, then restore it and verify
fresh success. Local execution cannot override a failed hosted check.

## Hosted baseline on December 12, 2026

Both attempts at head `57cdfb7` tested merge revision `a47e7de` on standard macOS 26.
Both Home and persistence passed on all three devices. Times below use Actions job
timestamps. The total spans the first job start to the aggregate finish, including
transitions. Device jobs overlap, so their durations do not add up to the total.

| Attempt                                                                                                  | Build   | iPhone 17e | iPhone 17 Pro Max | iPad Pro 13-inch (M5) | Total   |
| -------------------------------------------------------------------------------------------------------- | ------- | ---------- | ----------------- | --------------------- | ------- |
| [Cold](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49028865725/attempts/1)   | 31m 14s | 14m 08s    | 7m 10s            | 12m 22s               | 45m 43s |
| [Cached](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49028865725/attempts/2) | 1m 40s  | 8m 34s     | 12m 03s           | 14m 30s               | 16m 37s |

The cached attempt saved 29m 06s overall. The cold build exceeded 30 minutes by 1m 14s.
The cached workflow exceeded the routine 10-minute target by 6m 37s. The slowest
simulator determined most of the cached duration. These are two observations on the
same revision, not evidence of typical timing across PRs.

## Control evidence

The [documentation control](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49036207261)
selected only documentation and completed the aggregate in 15 seconds including selection.
The [negative control](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49036207438/job/150831673678)
failed on the impossible title. The restored Home flow passed before cancellation.
The aggregate failed. The full recovery job did not complete. The owner accepted this
limitation. The [unmodified matrix](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/49036177544)
passed on all three devices independently.
