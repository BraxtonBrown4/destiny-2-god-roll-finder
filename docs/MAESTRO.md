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

Only changes confined to the explicit Markdown list in [the selector](../scripts/selectNative.mjs)
omit native jobs. A mixed diff, unknown file, empty diff or rename out of application code
runs the full suite. A failed diff blocks the gate. Other validation workflows are unchanged.

The build job uses the npm download cache and a strict clean install. Until
[PR #121](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/121) lands, a
disposable export applies only its fixture and dependency delta at 1b2502e.
Remove that bridge when #19 lands. Both suites use the same native modules.

The exact native cache key includes toolchain versions and tracked file hashes except
TypeScript under src, Markdown under docs and YAML flows under tests/e2e.
The cached Release simulator app excludes the main bundle and bundled asset directory.
On every run, Expo generates fresh Home and fixture bundles and assets, then the runner
signs each copy locally. A run-specific archive carries both apps and the tested revision.
Every simulator checks the revision before installation. No signing credentials are used.

## Device evidence

One build feeds independent iPhone 17e, iPhone 17 Pro Max and iPad Pro 13-inch (M5)
jobs. Each uses checksum-verified Maestro 2.13.0 with a six-minute driver startup limit.
Jobs run concurrently as hosted capacity allows. Each device runs both flows.

- [Home](../tests/e2e/home.e2e.yaml) checks the title after clean launch and restart.
- [Persistence](../tests/e2e/persistence.e2e.yaml) requires a missing table before seeding,
  checks transaction and file creation, then verifies the committed row, absent rollback
  row and exact bytes after a process restart without clearing data.

Inspect the printed evidence directory or seven-day Actions artifacts for run logs,
durations, exit codes, JUnit reports and screenshots collected before completion or failure.
The build archive expires after one day. Review logs before sharing them externally.

## Verification before enforcement

Record Actions URLs, base, head and tested merge SHA, cache hit, job durations and total
elapsed time including queueing. Compare a docs-only PR (1–3 minutes), a cold build
(20–30 minutes) and a same-PR source change with matching native inputs (5–10 minutes
for routine simulation). GitHub scopes PR-created caches to that PR. Cross-PR reuse
is not guaranteed. Record queue delays separately.

Use **Native smoke (iOS and iPadOS)** as the required context in #23. The aggregate
accepts successful selection plus either successful build and matrix or documentation-only
selection with both jobs skipped. On a disposable PR, change the title assertion to an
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
