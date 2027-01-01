# Destiny 2 God Roll Finder

An independent mobile application for searching Destiny 2 weapons, perks, and god rolls.

## Tech Stack

- React Native
- TypeScript
- Expo
- Expo Router
- SQLite (planned)
- Bungie API (planned)

## Prerequisites

- Node.js 24.23.0
- NVM
- npm 11.21.3 (bundled with the pinned Node.js release)
- Expo Go on a compatible mobile device

## Local Development

```bash
nvm use
npm ci
npm start
```

Scan the generated QR code to open the application in Expo Go. The scaffold runs without environment
variables. See [Architecture](ARCHITECTURE.md#planned-data-flow) for planned Bungie configuration.

## Ticket worktree workflow

See the [project board guide](./docs/PROJECT_BOARD.md) for status definitions, planning fields, and owner verification.

Use Git, the pinned Node.js version, and GitHub CLI signed in to `github.com` with write access to [Project 9](https://github.com/users/BraxtonBrown4/projects/9). Run start and finish from the clean checkout on `main`. Run status from any checkout of this repository. The commands use GitHub CLI authentication and run locally at no additional cost.

For an open issue assigned to your GitHub account and marked **Ready**, run the start command with its issue number, ticket branch and a new worktree path. The parent directory must exist. For example:

```bash
npm run dev:start -- 42 feat/42-weapon-search ../god-roll-42
```

Start fetches `origin/main`, creates and locks the isolated worktree, then verifies the project move to **In progress**. It leaves local `main` at its current commit. Open the printed worktree path for the ticket session and use `nvm use` and `npm ci` there as needed. If the project write or its verification fails after creation, the command prints the retained worktree path. Check the issue and board before retrying.

After the selected pull request has squash merged, end all sessions using its worktree and check for local changes. Preserve anything needed outside the ticket worktree, including ignored files such as `.env.local`, dependencies, or Expo caches. Unlock the worktree explicitly, then pass the merged **PR number** and the exact registered path to finish.

```bash
git worktree unlock ../god-roll-42
npm run dev:finish -- 123 feat/42-weapon-search ../god-roll-42 --confirm-inactive
```

Finish verifies the selected same-repository PR targeted `main`, its merged head is the exact local branch tip, and its squash commit is reachable from freshly fetched `origin/main`. It fast-forwards clean local `main` when possible and removes only the verified local worktree and branch. Locked, dirty and ambiguous worktrees are refused. The confirmation records that you ended all sessions. The helper can check Git locks and in-progress operations and relies on your confirmation for external editors and agent sessions. If cleanup stops partway through, inspect the worktree and branch before trying again.

Use explicit status changes on open assigned issues. **Ready** is allowed from **Backlog** or **Blocked**. **Blocked** is allowed from **Ready** or **In progress**. The commands leave issue closure and the **Done** status to the reviewed merge workflow.

```bash
npm run dev:status -- 42 Ready
npm run dev:status -- 42 Blocked
```

Run the disposable Git and mocked GitHub integration tests with `node --test scripts/devWorkflow.test.mjs`.

## Local Validation

After a strict lockfile install, run `npm run validate` on Linux or macOS for the
[local checks](TESTING.md#local-checks). The command stops at the first failure.

```bash
npm run format:check
npm run typecheck
npm run lint
npm run check:names
npm run check:architecture
node --test scripts/checkArchitecture.test.mjs
node --test scripts/checkNames.test.mjs
node scripts/verify-eslint.cjs
```

Stage new files before running `npm run check:names` so Git includes their paths. The validator checks naming rules against tracked paths and reads relevant contents from the working tree. Colocate unit and component tests with their source, use `tests/integration/` for standalone integration suites, and use `tests/e2e/` for Maestro flows. See [Naming conventions](./CODING_STANDARDS.md#1-naming-conventions-approved) for exceptions and schema test usage.

Stage new files before running `npm run check:architecture` too. See [Architecture enforcement](./CODING_STANDARDS.md#required-architecture-enforcement-approved) for the allowed imports and the route review checklist.

Use `npm run lint:fix` to apply ESLint's automatic fixes. The fixture command checks that valid examples pass and that invalid examples trigger the expected rules.

Run `npm run format` to apply the shared Prettier settings. Use an EditorConfig-aware editor for consistent whitespace. Prettier skips the npm-generated lockfile and respects `.gitignore` for dependencies and generated Expo output.

### Git conventions

From a ticket branch, fetch the target branch and run the Git checks with Node.js and Git. Substitute your PR title and proposed squash subject for the examples.

```bash
git fetch origin main
npm run check:git -- branch "$(git branch --show-current)"
npm run check:git -- commits origin/main HEAD
npm run check:git -- title 'chore(git): validate Git metadata'
npm run check:git -- squash 'chore(git): validate Git metadata (#123)'
node --test scripts/validateGit.test.mjs
```

Use a checkout with full Git history. The commit check reports each invalid subject with its commit ID and exits with status 1 if any fail. See [Git conventions](./CODING_STANDARDS.md#6-git-and-pull-requests) for the accepted formats and generated metadata policy.

### Issue linkage and evidence

Link an open implementation issue. Use `Closes #N` when all criteria are met and `Refs #N` for partial work. Describe remaining scope and provide test results, logs or manual observations that support the criteria.

During technical review, compare the latest issue, PR title, code and evidence. Resolve discrepancies before owner approval. The template is guidance and evidence may use any clear format.

## Testing

After `nvm use` and `npm ci`, run the Jest suites with:

```bash
npm test
npm test -- --watch
npm run test:ci
```

`test:ci` runs noninteractively in one process and returns a nonzero exit code on failure. It
prints coverage for application source under `src/` and writes `coverage/coverage-summary.json` and
`coverage/lcov.info`. The reports are generated locally and ignored by Git.

`jest.config.cjs` uses the Expo SDK 58 preset. The unit suite uses fixed inputs and expected
outputs. The smoke suite renders the existing Home route and layout with Expo Router's testing
library and checks that the title is visible. Both suites run without live API calls. Unit tests
belong beside their source outside `src/app/`. Router integration suites live in
`tests/integration/`.

Use `npm run typecheck` to check test and app types. Run `npx expo install --check` to check Expo
package versions. Jest renders in Node with native mocks. Device behavior and layout require
separate Expo Go, simulator, or device verification.

To verify testing dependencies, run `npm ci --strict-peer-deps --strict-allow-scripts`, `npm audit`,
and `npm audit --omit=dev`. Expo Router declares Testing Library as an optional peer, so both
audits can include Jest tooling. The package overrides pin patched `glob` and `minimatch` versions
and select `test-exclude` 8 for coverage tooling. Recheck the overrides when upgrading Expo,
Jest or the coverage packages.

### Pull request validation

The [PR validation workflow](.github/workflows/pr-validation.yml) runs on opening, reopening,
and pushing commits to a PR targeting `main`. Its stable checks are `Validation (Linux)` on
`ubuntu-24.04` and `Validation (macOS)`, using standard GitHub-hosted runners that are free for
this public repository. The `macOS checks` job runs on `macos-15` after `Validation (Linux)` passes.
`Validation (macOS)` always runs on Linux and passes only when both jobs succeeded.

The Linux and Mac jobs use `.nvmrc` and verify the bundled npm version before a strict lockfile
install. They run Jest with coverage, all Node regression suites under `scripts/`, and
`node scripts/checkNativeDependencies.mjs`. The native check verifies file-event delivery
through the prebuilt `@parcel/watcher` binding and loads the prebuilt `fsevents` binding on
macOS. npm denies both packages’ install hooks. See the prior compatibility and audit evidence
in [PR #94](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/94).

Linux also runs type checking, lint, ESLint fixture verification, formatting, naming, architecture,
documentation, Expo package compatibility, Expo Doctor and both dependency audits. Audit findings
block only under the [audit policy](docs/DEPENDENCY_AND_SECRET_CHECKS.md#npm-audits).
The separate `SonarQube quality gate` job uses Linux Jest coverage and fails on missing results or a failed scan.
The Actions log shows the runner architecture and toolchain versions,
and each step reports its own diagnostics. Jest prints coverage in the job log. Simulator and
device tests are described in [Testing](TESTING.md). See [merge checks](TESTING.md#merge-checks) for required contexts.

### Unassigned macOS jobs

The [recovery workflow](.github/workflows/retry-macos.yml) runs from the default branch.
For a failed first run it requires one cancelled macOS job with zero runner IDs, blank
runner names and no steps. Multiple cancelled jobs require manual investigation.
Only the known prerequisite guards may fail. It rejects
whole-run cancellations, changed workflow definitions on PRs, forks, stale heads or
bases, incomplete data and competing attempts. Keep the job names, runner
labels and guard steps in [the policy](scripts/retryMacos.mjs) synchronized with CI.

GitHub's [job rerun API](https://docs.github.com/en/rest/actions/workflow-runs#re-run-a-job-from-a-workflow-run)
also schedules dependents. Because [token events](https://docs.github.com/en/actions/concepts/security/github_token)
can suppress new workflows, the same Linux job checks attempt two once per minute
for up to 90 minutes. Only a bot-triggered second attempt can qualify for a final retry.
A retried native build is followed by all three simulators in sequence. If that takes longer
than 90 minutes, recovery stops without a second retry.

GitHub can refresh historical runs' linked PR metadata. Before each retry the controller
checks that the open PR still points to the run head and current `main`, then compares
those exact commits. The head must include all of `main` (`behind_by` must be zero).
Missing comparison evidence blocks recovery. It rechecks the PR, `main` and run attempt
immediately before submission. GitHub cannot make these reads and the rerun atomic.
A push, closure or manual rerun can still race the request. Avoid concurrent manual reruns.
GitHub exposes no definitive cause for an individual unassigned cancellation.

Inspect the recovery log for the run ID, retry requests or stop reason. If blocked,
verify the current PR and attempt, check runner and step evidence and investigate any
failure before requesting approval for manual recovery. Use the individual job rerun
on the current revision only. Never bypass a gate. After deployment, verify the
[first completion event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run),
token acceptance, preserved jobs, dependent gates and attempt ceiling on natural
cancellations. A PR alone cannot activate this listener.

## Documentation

- [MVP Requirements](./MVP.md)
- [Coding Standards](./CODING_STANDARDS.md)
- [Architecture](./ARCHITECTURE.md)
- [Testing Guide](./TESTING.md)
- [Private local data](./docs/PRIVATE_DATA.md)
- [Changelog](./CHANGELOG.md)

## Project Status

Currently in initial development.

## Disclaimer

This is an unofficial fan-made application and is not affiliated with or endorsed by Bungie.
