# Testing

Use Node.js 24.23.0 from [.nvmrc](.nvmrc) and its bundled npm 11.21.3. The lockfile resolves Expo
58.1.2, React Native 0.88.2, TypeScript 6.0.3, Jest 30.5.2, jest-expo 58.0.16 and React Native
Testing Library 14.1.1.

## Local checks

Run these commands from the repository root after staging new files so the tracked-path checks
include them.

```bash
nvm use
npm ci --strict-peer-deps --strict-allow-scripts
npm run typecheck
npm run lint
node scripts/verify-eslint.cjs
npm run format:check
npm run check:names
npm run check:architecture
node --test scripts/*.test.mjs
node scripts/checkNativeDependencies.mjs
npm run test:ci
npm audit
npm audit --omit=dev
```

Use `npm test` for the Jest suite and `npm test -- --watch` during development. Use
`npx expo install --check` to check package compatibility. For Git metadata checks and PR
evidence, see the [README](README.md#git-conventions) and the
[issue evidence workflow](docs/ISSUE_EVIDENCE_REVALIDATION.md).

## Tests and evidence

| Layer                                | Current checks or planned use                                                                                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jest unit                            | Deterministic search-query fixture. Colocate feature unit tests with their source.                                                                                                                                      |
| Router and component                 | The Home smoke test in `tests/integration/` renders the Home route and layout and checks the visible title. Jest runs in Node with native mocks.                                                                        |
| Node tooling                         | `scripts/*.test.mjs` exercises validators and developer tooling with passing and failing fixtures.                                                                                                                      |
| Native dependency probe              | Checks a file creation event through the prebuilt `@parcel/watcher` binding and loads the prebuilt `fsevents` binding on macOS.                                                                                         |
| Native integration and built-app E2E | SQLite and persistent file tests are tracked in [#19](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/19) and Maestro in [#21](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/21). |

Use deterministic fixtures in required CI. For device and simulator evidence, record the app build,
OS version, device or simulator model, toolchain and observed behavior. The initial iPhone Expo Go
smoke launch is recorded in the MVP. The iPhone and iPad matrix and Android feasibility are
tracked in [#18](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18) and
[#20](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/20).

`npm run test:ci` runs Jest noninteractively and measures application source under `src/`. It prints
coverage and writes `coverage/coverage-summary.json` and `coverage/lcov.info`. The approved 80%
new-code coverage target and exclusions are tracked in
[#17](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/17).

## Bootstrap limits and cost

The [PR validation workflow](.github/workflows/pr-validation.yml) runs on free standard Linux and
macOS runners for the public repository. The macOS job runs the native dependency probe, Jest and
Node regressions. Linux also runs type checking, lint and its fixtures, formatting, naming,
architecture and both npm audits. The simulator and device checks use local tooling first. Expo Go
only supports its bundled native modules, and local iOS signing has free-account limitations.
Paid device farms and cloud builds require explicit approval.

The aggregate `npm run validate` command and complete CI wiring are pending
[#22](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/22). Required status checks
and their live merge-gate proof are pending
[#23](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/23). During bootstrap, run
applicable established checks and report actual results in the PR, including any host or device
limitations. Follow the active [repository protections](CODING_STANDARDS.md#61-active-repository-protections).
