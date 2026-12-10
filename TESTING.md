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
smoke launch is recorded in the MVP. Android feasibility is tracked separately in
[#20](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/20).

`npm run test:ci` runs Jest noninteractively and measures application source under `src/`. It prints
coverage and writes `coverage/coverage-summary.json` and `coverage/lcov.info`. The approved 80%
new-code coverage target and exclusions are tracked in
[#17](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/17).

## iPhone and iPad compatibility

For [#18](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/18), select iOS and iPadOS
16.4 as the minimum target. The locked Expo 58.1.2 package ships an iOS template with deployment
target 16.4 in both `project.pbxproj` and the `Podfile`. Check the generated native build settings
when adding native dependencies, which may raise the effective minimum. Use 27.2 as the current
iOS/iPadOS bootstrap target. The [Xcode 27 image inventory](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md)
lists Xcode 27.2 and the 27.2 simulator devices below. This inventory establishes reference device
availability. Check the actual runtime and devices on the Mac used for testing.

The scaffold declares portrait and tablet support in [`app.json`](app.json). Expo's resolved
native configuration lists portrait and upside-down portrait for iPhone. On iPad it lists both
portrait and both landscape orientations and allows multitasking. Verify upright portrait on iPhone,
and portrait, landscape and a resized window on iPad. Check safe areas, title visibility, clipping
and layout at larger accessibility text sizes. Recheck keyboard, scrolling and touch targets when
relevant screens are added.

| Target                | OS and device or simulator                      | Intended evidence                                                     | Bootstrap result         |
| --------------------- | ----------------------------------------------- | --------------------------------------------------------------------- | ------------------------ |
| Minimum compact phone | iOS 16.4, iPhone SE (3rd generation)            | Simulator with 16.4 runtime or matching physical device               | Pending                  |
| Minimum large phone   | iOS 16.4, iPhone 14 Plus                        | Simulator with 16.4 runtime or matching physical device               | Pending                  |
| Minimum tablet        | iPadOS 16.4, iPad (10th generation)             | Simulator with 16.4 runtime or matching physical device               | Pending                  |
| Current compact phone | iOS 27.2, iPhone 17e                            | Simulator                                                             | Pending                  |
| Current large phone   | iOS 27.2, iPhone 18 Pro Max                     | Simulator                                                             | Pending                  |
| Current tablet        | iPadOS 27.2, iPad (A16)                         | Simulator                                                             | Pending                  |
| Physical iPhone       | Available supported iPhone, record model and OS | Expo Go scaffold smoke and built-app smoke when local signing permits | Pending on this revision |
| Physical iPad         | Available supported iPad, record model and OS   | Optional device smoke when hardware is available                      | Pending availability     |

The iOS simulator runtime also supplies iPad simulator devices. If 16.4 is unavailable on the
current Mac, check for a compatible Xcode and macOS installation or a device already on 16.4. Record
the missing rows as pending. A run on a newer OS can supplement the minimum rows and must be
recorded with its actual version.

### Native smoke run

On the local Mac, use the pinned dependencies from the local checks above. Record the output of:

```bash
xcodebuild -version
xcrun simctl list runtimes available
xcrun simctl list devices available
xcrun xctrace list devices
```

For each simulator row, run `npx expo run:ios --device` and select the target simulator by its
name and runtime from the inventory. The first build generates native files locally and may ask
for a bundle identifier. Use a local development identifier and keep generated native files
outside the PR. Open the app and confirm the Home route displays `God Roll Finder` in the
orientations listed above. Terminate and relaunch the app, and confirm the same result. Run
`npm start` and scan the local QR code on a physical iPhone with a compatible Expo Go version.
Record that result as an Expo Go smoke. For built-app device evidence, connect the phone, select it with
`npx expo run:ios --device`, and use Xcode local development signing if available.

Record the Git SHA, app version and build identifier, Expo and React Native versions, Node and
Xcode versions, runtime or physical OS, model, launch type and actual result for each run. The
initial app version is 1.0.0. The historical Expo Go smoke lacks this per-row evidence. Linux Cloud
resolved the native orientation and tablet configuration and bundled iOS JavaScript. All simulator
and device rows on the current revision still require native execution.

Run applicable automated suites on PRs. Repeat affected device rows after changes to the Expo SDK,
native dependencies, layout or OS support. Run the full minimum/current matrix before release.
The existing standard `macos-15` workflow runs Node-level checks within a 15-minute job timeout.
Its [published image inventory](https://github.com/actions/runner-images/blob/main/images/macos/macos-15-arm64-Readme.md)
does not list 16.4 or 27.2 simulator runtimes. Use local Xcode for the matrix. Personal Team
signing is subject to Apple's device and provisioning limits. No paid membership, larger runner,
or device farm is required for this plan.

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
