#!/bin/bash
# Export committed inputs only. Each runner owns just its disposable simulator.
set -euo pipefail
export CI=1 EXPO_NO_TELEMETRY=1 MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DRIVER_STARTUP_TIMEOUT=360000
root=$(git rev-parse --show-toplevel)
cd "$root"
mode=${1:-local}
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
    xcrun simctl spawn "$device" log show --last 2m --style compact --predicate 'process CONTAINS[c] "GodRollFinder" OR process CONTAINS[c] "XCTest"' > "$out/device.log"
  fi
  release_device
  printf '{"exitCode":%d,"seconds":%d}\n' "$result" "$SECONDS" > "$out/result.json"
  rm -rf -- "$work"
  exit "$result"
}
trap finish EXIT
exec > >(tee "$out/run.log") 2>&1
uname -sm
revision=$(git rev-parse HEAD)
echo "$revision"
[[ $(uname -s) == Darwin ]] || { echo 'Requires macOS with Xcode'; exit 1; }
[[ $(node -v) == "v$(cat .nvmrc)" && $(npm -v) == 11.21.3 ]]
xcodebuild -version
id=dev.godrollfinder.persistencesmoke
payload="$work/payload"
archive="${RUNNER_TEMP:-$work}/native.tar.gz"
mkdir "$payload"

build() (
  src="$work/source"
  mkdir "$src"
  git archive "$revision" | tar -x -C "$src"
  fixture=tests/native/NativePersistenceSmoke.tsx
  if [[ ! -f "$src/$fixture" ]]; then
    # Temporary #121 bridge. Apply only the dependency delta, never replace PR manifests.
    ref=1b2502e38f3cadb35aa06c396b6f6ffcc617ca87
    git init -q "$work/fixture"
    git -C "$work/fixture" fetch --depth=2 https://github.com/BraxtonBrown4/destiny-2-god-roll-finder.git "$ref"
    git -C "$work/fixture" diff "$ref^" "$ref" -- "$fixture" package.json package-lock.json > "$work/fixture.patch"
    git -C "$src" apply --no-index "$work/fixture.patch"
  fi
  cd "$src"
  node -e 'const app=require("./app.json");app.expo.ios.bundleIdentifier=process.argv[1];require("fs").writeFileSync("app.json",JSON.stringify(app))' "$id"
  npm ci --strict-peer-deps --strict-allow-scripts
  shell="$work/shell.app"
  cache="${RUNNER_TEMP:-$work}/native-shell.tar.gz"
  if [[ "$mode" == build && ${CACHE_HIT:-false} == true ]]; then
    tar -xzf "$cache" -C "$work"
  else
    node_modules/.bin/expo run:ios --configuration Release --no-bundler --device generic --output "$work/build"
    apps=("$work"/build/*.app)
    [[ ${#apps[@]} == 1 && -d "${apps[0]}" ]]
    mv "${apps[0]}" "$shell"
    rm -f "$shell/main.jsbundle"
    rm -rf "$shell/assets"
    tar -czf "$cache" -C "$work" shell.app
  fi
  [[ -d "$shell" && ! -e "$shell/main.jsbundle" ]]
  entry=$(node -e 'require("expo/scripts/resolveAppEntry")' "$src" ios absolute)
  for suite in home persistence; do
    if [[ "$suite" == persistence ]]; then cp "$fixture" src/app/index.tsx; fi
    app="$payload/$suite.app"
    ditto "$shell" "$app"
    node_modules/.bin/expo export:embed --platform ios --entry-file "$entry" --dev false \
      --reset-cache --bytecode --bundle-output "$app/main.jsbundle" --assets-dest "$app"
    [[ -s "$app/main.jsbundle" ]]
    codesign --force --sign - "$app"
  done
  if cmp -s "$payload/home.app/main.jsbundle" "$payload/persistence.app/main.jsbundle"; then
    echo 'Identical Home and persistence bundles' >&2
    exit 1
  fi
  echo "$revision" > "$payload/revision"
  tar -czf "$archive" -C "$payload" .
)

case "$mode" in
  build) build; exit 0 ;;
  local) build; models=('iPhone 17e' 'iPhone 17 Pro Max' 'iPad Pro 13-inch (M5)') ;;
  test) tar -xzf "$archive" -C "$payload"; models=("$2") ;;
  *) exit 2 ;;
esac
[[ $(cat "$payload/revision") == "$revision" ]]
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
curl --proto '=https' --proto-redir '=https' -fsSL https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip -o "$work/maestro.zip"
echo "ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff  $work/maestro.zip" | shasum -a 256 -c -
unzip -q "$work/maestro.zip" -d "$work"
export PATH="$work/maestro/bin:$PATH"
maestro --version
for model in "${models[@]}"; do
  echo "$model"
  device=$(xcrun simctl create "Smoke-$$" "$model" "$runtime")
  xcrun simctl boot "$device"
  open -a Simulator --args -CurrentDeviceUDID "$device"
  xcrun simctl bootstatus "$device" -b
  for suite in home persistence; do
    xcrun simctl install "$device" "$payload/$suite.app"
    report="$out/$suite-$model"
    mkdir "$report"
    (
      cd "$report"
      maestro --device "$device" test --format junit --output results.xml --debug-output debug \
        --test-output-dir . -e APP_ID="$id" "$root/tests/e2e/$suite.e2e.yaml"
      python3 - <<'PYTHON'
import xml.etree.ElementTree as xml
report = xml.parse("results.xml")
if not report.findall(".//testcase") or any(
    report.findall(".//" + tag) for tag in ("failure", "error", "skipped")
):
    raise SystemExit("Missing, failed or skipped Maestro case")
PYTHON
      xcrun simctl io "$device" screenshot final.png
    )
    xcrun simctl uninstall "$device" "$id"
  done
  release_device
done
