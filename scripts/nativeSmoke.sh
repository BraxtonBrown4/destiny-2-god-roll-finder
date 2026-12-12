#!/bin/bash
# Run from the repo root. Only disposable simulators and exported sources are modified.
set -euo pipefail
export CI=1 EXPO_NO_TELEMETRY=1 MAESTRO_CLI_NO_ANALYTICS=1
root=$(git rev-parse --show-toplevel)
cd "$root"
work=$(mktemp -d)
out=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/native-evidence.XXXXXXXX")
echo "Evidence: $out"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then echo "evidence=$out" >> "$GITHUB_OUTPUT"; fi
device=
release_device() {
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" || true
    xcrun simctl delete "$device"
    device=
  fi
}
finish() {
  result=$?
  set +e
  if [[ -n "$device" ]]; then
    xcrun simctl io "$device" screenshot "$out/failure.png"
    xcrun simctl spawn "$device" log show --last 2m --style compact --predicate 'process CONTAINS[c] "GodRollFinder"' > "$out/device.log"
  fi
  release_device
  printf '{"exitCode":%d,"seconds":%d}\n' "$result" "$SECONDS" > "$out/result.json"
  rm -rf -- "$work"
  exit "$result"
}
trap finish EXIT
exec > >(tee "$out/run.log") 2>&1
uname -sm
git rev-parse HEAD
[[ $(uname -s) == Darwin ]] || { echo 'Requires macOS with Xcode'; exit 1; }
[[ $(node -v) == "v$(cat .nvmrc)" && $(npm -v) == 11.21.3 ]]
node -v
npm -v
xcodebuild -version
pod --version
java -version
xcrun simctl list runtimes available
runtime=$(xcrun simctl list runtimes -j | node -e '
const list = JSON.parse(require("fs").readFileSync(0,"utf8")).runtimes
const runtime = list.filter(r => r.isAvailable && r.identifier.includes(".iOS-") &&
  (!process.env.IOS_RUNTIME || r.version === process.env.IOS_RUNTIME))
  .sort((a,b) => b.version.localeCompare(a.version,"en",{numeric:true}))[0]
if (!runtime) throw Error("Requested iOS runtime unavailable")
console.log(runtime.identifier)')
echo "$runtime"
curl -fsSL https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip -o "$work/maestro.zip"
echo "ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff  $work/maestro.zip" | shasum -a 256 -c -
unzip -q "$work/maestro.zip" -d "$work"
export PATH="$work/maestro/bin:$PATH"
maestro --version
for suite in home persistence; do
  src="$work/$suite"
  mkdir "$src"
  git archive HEAD | tar -x -C "$src"
  id=dev.godrollfinder.home
  if [[ $suite == persistence ]]; then
    id=dev.godrollfinder.persistencesmoke
    fixture=tests/native/NativePersistenceSmoke.tsx
    # Temporary bridge for draft #121. Remove once #19 reaches main.
    if [[ ! -f "$src/$fixture" ]]; then
      revision=1b2502e38f3cadb35aa06c396b6f6ffcc617ca87
      echo "Using #19 fixture and lockfile at $revision"
      git init -q "$work/fixture"
      git -C "$work/fixture" fetch --depth=1 https://github.com/BraxtonBrown4/destiny-2-god-roll-finder.git "$revision"
      git -C "$work/fixture" archive "$revision" "$fixture" package.json package-lock.json | tar -x -C "$src"
    fi
    cp "$src/$fixture" "$src/src/app/index.tsx"
  fi
  (
    cd "$src"
    node -e 'const app=require("./app.json");app.expo.ios.bundleIdentifier=process.argv[1];require("fs").writeFileSync("app.json",JSON.stringify(app))' "$id"
    npm ci --strict-peer-deps --strict-allow-scripts
    node_modules/.bin/expo run:ios --configuration Release --no-bundler --device generic --output "$src/build"
  )
  apps=("$src"/build/*.app)
  [[ ${#apps[@]} == 1 && -d "${apps[0]}" ]]
  for model in 'iPhone 17e' 'iPad Pro 13-inch (M5)'; do
    echo "$suite / $model"
    device=$(xcrun simctl create "Smoke-$$" "$model" "$runtime")
    xcrun simctl boot "$device"
    xcrun simctl bootstatus "$device" -b
    xcrun simctl install "$device" "${apps[0]}"
    report="$out/$suite-${model%% *}"
    mkdir "$report"
    (
      cd "$report"
      maestro --device "$device" test --format junit --output results.xml --debug-output debug --test-output-dir . \
        -e APP_ID="$id" "$src/tests/e2e/$suite.e2e.yaml"
      test -s results.xml
      xcrun simctl io "$device" screenshot final.png
    )
    release_device
  done
done
