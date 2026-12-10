#!/usr/bin/env bash
set -euo pipefail

revision_range="${1:?Usage: bash scripts/scanSecrets.sh <base>..<head> [repository]}"
repository="${2:-.}"

scanner_config="$(mktemp -d)"
trap 'rm -rf "$scanner_config"' EXIT

# Use stock rules and avoid letting files or annotations in a PR waive findings.
printf '[extend]\nuseDefault = true\n' > "$scanner_config/gitleaks.toml"
touch "$scanner_config/.gitleaksignore"
gitleaks git --config "$scanner_config/gitleaks.toml" \
  --gitleaks-ignore-path "$scanner_config/.gitleaksignore" --ignore-gitleaks-allow \
  --redact=100 --verbose --no-color --no-banner --exit-code 42 \
  --log-opts="--diff-merges=first-parent $revision_range" "$repository"
