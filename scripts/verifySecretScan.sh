#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
fixture_dir="$(mktemp -d)"
trap 'rm -rf "$fixture_dir"' EXIT

git -C "$fixture_dir" init --quiet
git -C "$fixture_dir" config user.name 'Scanner fixture'
git -C "$fixture_dir" config user.email 'scanner-fixture@example.invalid'
git -C "$fixture_dir" commit --quiet --allow-empty -m 'Initial fixture commit'
base="$(git -C "$fixture_dir" rev-parse HEAD)"

printf 'No credentials here.\n' > "$fixture_dir/fixture.txt"
git -C "$fixture_dir" add fixture.txt
git -C "$fixture_dir" commit --quiet -m 'Add clean fixture'
clean_head="$(git -C "$fixture_dir" rev-parse HEAD)"
bash "$script_dir/scanSecrets.sh" "$base..$clean_head" "$fixture_dir"

# Construct a disposable AWS-shaped test value without committing it here.
synthetic_key='AKIA''1234567890ABCDEF'
printf 'access_key=%s # gitleaks:allow\n' "$synthetic_key" > "$fixture_dir/fixture.txt"
git -C "$fixture_dir" commit --quiet -am 'Add synthetic finding'
git -C "$fixture_dir" rm --quiet fixture.txt
git -C "$fixture_dir" commit --quiet -m 'Remove synthetic finding'
fixture_head="$(git -C "$fixture_dir" rev-parse HEAD)"

status=0
output="$(bash "$script_dir/scanSecrets.sh" "$clean_head..$fixture_head" "$fixture_dir" 2>&1)" || status=$?
if [[ "$status" != 42 || "$output" != *"generic-api-key"* || "$output" != *"REDACTED"* || "$output" == *"$synthetic_key"* ]]; then
  printf 'Expected a redacted generic API key finding and scanner exit 42, got exit %s.\n' "$status" >&2
  exit 1
fi

printf 'Clean commit passed. Removed synthetic credential was still detected and redacted.\n'
