# Dependency and secret checks

## Secret scanning

The [Secret scanning workflow](../.github/workflows/secret-scanning.yml) installs Gitleaks CLI
8.30.1 on a standard GitHub-hosted Linux runner and verifies the archive against a pinned SHA-256
digest. The `Gitleaks` check scans commits introduced by a pull request, including a credential
added and later deleted within the same PR or introduced while resolving a merge conflict. It diffs
each merge against its first parent and traverses all commits in the PR range. The stock rules run
without a project baseline or allowlist, and inline `gitleaks:allow` comments do not suppress
findings. A finding fails the check and reports the rule, file, line and commit with the secret
redacted. The workflow does not upload a report.

Install the [pinned release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) for your
platform, verify its archive against the release checksums, and put `gitleaks` on your PATH. Fetch
the base branch before running the same checks from the repository root:

```sh
git fetch origin main
gitleaks version
bash scripts/verifySecretScan.sh
bash scripts/scanSecrets.sh origin/main..HEAD
```

The verification script checks clean commits, a synthetic finding later removed, and a synthetic
finding introduced only in a merge conflict resolution. A separate range excludes that merge and
scans clean. Exit code 42 indicates a detected secret. Other nonzero statuses indicate scanner or
execution errors. The PR gate
does not scan older history on main, uncommitted files or nested archives. If a real secret is
found, revoke or rotate it with the provider, remove it from affected commits, and verify the
replacement range before requesting review. Keep the credential itself out of logs and tickets.

## npm audits

[PR validation](../.github/workflows/pr-validation.yml) runs both npm audits on Linux after a
successful strict lockfile install, even when another validation step fails. Reproduce with the
Node version in [`.nvmrc`](../.nvmrc) and its bundled npm:

```sh
npm ci --strict-peer-deps --strict-allow-scripts
npm audit
npm audit --omit=dev
```

On December 10, 2026, both commands exited 0 and reported zero vulnerabilities after a strict
install of the lockfile from main at `d0b681a`.

Both audits keep npm's full output and use npm's default severity threshold.
[The selector](../scripts/selectAudit.mjs) decides whether a failed audit also fails the run:

| Change                                                                     | Failed audit                              |
| -------------------------------------------------------------------------- | ----------------------------------------- |
| Any `package.json`, `package-lock.json`, `npm-shrinkwrap.json` or `.npmrc` | Fails the check                           |
| Unknown event, unknown changed files or an empty comparison                | Fails the check                           |
| Push to `main`                                                             | Warning; the daily audit fails for `main` |
| Any other PR                                                               | Warning annotation and job summary entry  |

Both sides of a rename count, and changes that only `main` made do not. The
[daily audit](../.github/workflows/dependency-audit.yml) checks the lockfile on `main` at 09:37 UTC
and fails when there are findings. It creates no issues, so watch for GitHub's failed-run
notification. You can also start it from the Actions tab. GitHub disables scheduled workflows in a
public repository after 60 days without activity.

`npm run validate` still fails on any advisory. Run both commands even if the first fails. For a
finding, use the advisory link and affected dependency path from npm's report to identify a
compatible remediation, then rerun the audits and applicable tests. An audit registry error counts
as a failed audit. Do not force a downgrade, mute advisories, or use `npm audit fix --force`.

## Dependabot

[Dependabot configuration](../.github/dependabot.yml) turns off version updates for npm and GitHub
Actions with
[`open-pull-requests-limit: 0`](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-version-updates).
GitHub reads this configuration from the default branch. Dependabot alerts and security updates are
separate repository settings that the limit does not affect. The owner confirmed that alerts and
grouped security updates are enabled and that the low-impact development alert auto-dismiss preset
is disabled.
[Owner verification](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/15#issuecomment-7601436015)
[Auto-dismiss verification](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/15#issuecomment-7601488358)

Keep findings visible and use the repository's normal PR validation when reviewing updates. The
workflow uses public release assets and a standard public repository runner. No paid service or
scanner license is required.

## Completed glob and minimatch remediation

[PR #94](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/94) resolved the affected
transitive dependencies without an active exception. The scoped overrides in
[`package.json`](../package.json) are:

- Expo `@expo/fingerprint@0.22.0` uses `minimatch@11.0.31`.
- `@jest/reporters@30.5.2`, `jest-config@30.5.2` and `jest-runtime@30.5.2` each use `glob@14.0.9`.
- `babel-plugin-istanbul` uses `test-exclude@8.0.0`, with `glob@14.0.9` and `minimatch@11.0.31` scoped
  to that subtree. The older `test-exclude` required callable CommonJS APIs and failed when only
  its `glob` dependency was overridden.
- Unaffected lint consumers continue to use `minimatch@3.1.5` as resolved by the lockfile.

Reviewed upstream advisories:

- glob: [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4),
  [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c),
  [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).
- minimatch: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249),
  [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4),
  [GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75),
  [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw),
  [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w).

Reassess each override when upgrading Expo, Jest or coverage tooling. Remove it when a compatible
upstream release resolves to patched versions without it. Verify the resolved paths with
`npm ls glob minimatch test-exclude --all` after refreshing the lockfile, then repeat strict install,
both audits, the affected parent compatibility checks from PR #94, and Jest coverage. The
production npm audit can include Jest through Expo Router's optional peer dependency chain.

## Active parse5 override

`jest-expo` installs `jest-environment-jsdom`, whose `jsdom@26.1.0` and `@types/jsdom@21.1.7` resolve
`parse5` 7.3.0. [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) affects
`parse5` 7.0.0 through 8.1.0, and `npm audit fix` finds no compatible release. The scoped overrides
select `parse5@8.1.1` for both packages. The affected packages are development tooling, and the
configured Jest preset does not use the jsdom environment.

The override crosses a major version. Remove it when `jest-expo` resolves a patched `parse5` without
it. Verify with `npm ls parse5 --all` and both audits. See
[#165](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/165).

## Native libraries held in the lockfile

`react-native-reanimated` 4.8.1, `react-native-worklets` 0.14.1 and `react-native-gesture-handler`
3.5.1 are optional peers of Expo Router and `expo-modules-core`, and they are compiled into the iOS
app. A lockfile refresh can move them. Worklets 0.15.0 failed the Release build with
`expo-modules-core` 58.2.4 because the `ExpoModulesWorkletsAdapter` pod does not define
`WORKLETS_STABLE_API_TARGET`. After any lockfile refresh, check them with
`npm ls react-native-reanimated react-native-worklets react-native-gesture-handler` and require
native smoke before merging. See [#165](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/165).

Release verification remains in [#75](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/75).
Before release, repeat the audits and upstream checks and export target production bundles with
source maps to verify Fingerprint/minimatch exposure. Verify applicable native smoke cases there.
