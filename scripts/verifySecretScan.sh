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

assert_redacted_finding() {
  local revision_range="$1" expected_commit="$2" output status=0
  output="$(bash "$script_dir/scanSecrets.sh" "$revision_range" "$fixture_dir" 2>&1)" || status=$?
  if [[ "$status" != 42 || "$output" != *"$expected_commit"* || "$output" != *"generic-api-key"* ||
        "$output" != *"REDACTED"* || "$output" == *"$synthetic_key"* ]]; then
    printf 'Expected a redacted finding at %s and scanner exit 42, got exit %s.\n' "$expected_commit" "$status" >&2
    exit 1
  fi
}

assert_redacted_finding "$clean_head..$fixture_head" "$(git -C "$fixture_dir" rev-parse HEAD^)"
printf 'Clean commit passed. Removed synthetic credential was still detected and redacted.\n'

git -C "$fixture_dir" switch --quiet --create fixture-side "$clean_head"
printf 'Clean side-branch text.\n' > "$fixture_dir/fixture.txt"
git -C "$fixture_dir" commit --quiet -am 'Edit fixture on side branch'

git -C "$fixture_dir" switch --quiet --detach "$clean_head"
printf 'Clean first-parent text.\n' > "$fixture_dir/fixture.txt"
git -C "$fixture_dir" commit --quiet -am 'Edit fixture on first parent'
first_parent="$(git -C "$fixture_dir" rev-parse HEAD)"
bash "$script_dir/scanSecrets.sh" "$clean_head..fixture-side" "$fixture_dir"
bash "$script_dir/scanSecrets.sh" "$clean_head..$first_parent" "$fixture_dir"

if git -C "$fixture_dir" merge --no-edit fixture-side >/dev/null 2>&1 ||
  [[ -z "$(git -C "$fixture_dir" ls-files --unmerged -- fixture.txt)" ]]; then
  printf 'Expected a merge conflict in the fixture file.\n' >&2
  exit 1
fi
printf 'access_key=%s\n' "$synthetic_key" > "$fixture_dir/fixture.txt"
git -C "$fixture_dir" add fixture.txt
git -C "$fixture_dir" commit --quiet -m 'Resolve conflict with synthetic finding'
merge_commit="$(git -C "$fixture_dir" rev-parse HEAD)"
assert_redacted_finding "$clean_head..$merge_commit" "$merge_commit"
printf 'Both merge parents passed. Synthetic credential introduced in conflict resolution was detected and redacted.\n'

printf 'Clean post-merge file.\n' > "$fixture_dir/after-merge.txt"
git -C "$fixture_dir" add after-merge.txt
git -C "$fixture_dir" commit --quiet -m 'Add clean file after merge'
bash "$script_dir/scanSecrets.sh" "$merge_commit..HEAD" "$fixture_dir"
printf 'A finding at the range base was excluded.\n'
