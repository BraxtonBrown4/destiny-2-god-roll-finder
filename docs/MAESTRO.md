# Native simulator checks

On a Mac with Xcode, CocoaPods, JDK 17 or newer and the [pinned Node and npm](../TESTING.md),
run this from the repository root after committing the revision to test.

```bash
bash scripts/nativeSmoke.sh
```

The runner exports HEAD twice into temporary directories. It installs locked dependencies,
downloads checksum-verified Maestro 2.13.0 and builds two Release apps without Metro or signing.
It creates and removes dedicated iPhone 17e and iPad Pro 13-inch (M5) simulators for each
suite. No existing simulator is erased. Leave the Mac logged in. No Device Hub interaction
is required. The newest available iOS runtime is selected by default. Set
`IOS_RUNTIME=27.2` to require that version. Missing prerequisites fail the run.

- [Home](../tests/e2e/home.e2e.yaml) checks the title after clean launch and restart.
- [Persistence](../tests/e2e/persistence.e2e.yaml) expects a missing SQLite table before
  seeding, checks the transaction and file write, stops the process, launches without
  clearing state and checks the persisted row, absent rollback row and exact bytes.
  Until [PR #121](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/121)
  lands, the disposable persistence build imports its fixture and dependency manifests
  from revision 1b2502e. Remove this temporary bridge when the fixture reaches main.

The [PR workflow](../.github/workflows/native-smoke.yml) runs on standard public
GitHub Actions macOS 26, with read-only repository access. This intermediate smoke
does not cover the full [compatibility matrix](../TESTING.md#iphone-and-ipad-compatibility).
The printed evidence directory contains the run log, exit code and duration, per-suite
JUnit reports and screenshots as far as execution progressed. On error the runner also
attempts a device screenshot and log capture. CI retains evidence for seven days.
Inspect logs before sharing externally.

For a deliberate gate test on a disposable PR, change the Home title assertion to an
impossible value, confirm a failed assertion and blocked merge, then restore the flow
and verify fresh success. Record head and base SHAs, run URLs, runtime and duration.
Require **Native smoke (iOS and iPadOS)** in Protect main after live verification.
A local pass cannot override a failed hosted check.
