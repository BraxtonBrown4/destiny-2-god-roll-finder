# Static analysis setup

[Issue #16](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/16) tracks
SonarQube Cloud setup. [Issue #17](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/17)
tracks the new-code coverage verification and critical-behavior test mapping.

## CI and access

The owner selected the public-project OSS plan in the US region, scoped GitHub App access
to this repository and configured the repository Actions secret `SONAR_TOKEN`. The project
is [BraxtonBrown4_destiny-2-god-roll-finder](https://sonarqube.us/dashboard?id=BraxtonBrown4_destiny-2-god-roll-finder)
in organization `braxtonbrown4`. Confirm the plan's current limits and switch the project
from automatic analysis to CI-based analysis in SonarQube Cloud. Keep the token scoped to
analysis and rotate it through GitHub Actions if needed.

[PR validation](../.github/workflows/pr-validation.yml) uses standard public-repository
runners and a read-only GitHub workflow token. Linux checks out the PR head with full Git
history and credential persistence disabled. It runs Jest once, requires a nonempty LCOV
report and submits analysis with the pinned scanner and signature verification enabled.
Only the scan step receives `SONAR_TOKEN`. Pushes to `main` run the same Linux analysis
to refresh the target baseline. The macOS job continues to validate the PR merge ref.

Use the **Validation (Linux)** check on the submitted SHA for enforcement. The scanner waits
up to 180 seconds for the analyzed revision's gate. A missing report, unavailable analysis,
time limit or failing gate fails the job. Before making the check required, verify the
actual GitHub protection in [#23](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/23).

GitHub withholds the Actions secret from forks and Dependabot. Linux validation fails
explicitly for those PRs. A maintainer can inspect the proposed changes and submit them
through a trusted same-repository branch. Keep the original PR for provenance. No privileged
PR trigger or credential transfer is used.

## Analysis scope

[`sonar-project.properties`](../sonar-project.properties) analyzes application code and
engineering scripts. It classifies `*.test.*` files as tests and excludes declarations and
synthetic validator fixtures from production analysis. Dependencies, generated output and
assets sit outside the source roots. Duplication analysis covers all remaining sources.

Run `npm run test:ci` to produce `coverage/lcov.info`. Coverage excludes only `scripts/`
because their Node regression suite emits no Jest LCOV. Verify that the scanner imports
the reported application paths. Do not exclude application code to improve new-code metrics.

## Quality gate and evidence

Confirm the selected quality gate enforces applicable new-code reliability, security and
maintainability conditions and review of all new security hotspots. Record the actual gate,
hotspot review permission, plan limits and any condition the OSS plan cannot enforce.
Use a maximum of 3% new-code duplication. Coordinate the minimum 80% new-code coverage
condition and samples with #17.

1. Confirm the current `main` baseline and record its SHA. Verify that PR analysis matches
   the submitted head, that LCOV imported and that **Validation (Linux)** returned the gate.
2. Use an isolated draft PR with at least 20 new lines and 20 new lines to cover. Run a
   covered, nonduplicated sample. Record the actual per-condition metrics and gate output.
   Confirm the coverage and duplication conditions were evaluated. Sonar can ignore either
   condition below its respective small-change threshold.
3. In a disposable negative sample, add two copies of a covered TypeScript block with at
   least 10 consecutive duplicated statements and enough new lines to exercise the gate.
   Confirm measured duplication exceeds 3%, the duplication condition fails, and the Linux
   check fails on the same SHA. Keep the coverage sample independently testable under #17.
4. Record analysis and Actions links, SHA, metrics, cost and limitations for both samples.
   Keep fixture commits out of the implementation PR. Check the main CI baseline after
   merge and verify required check protection separately.

The owner's initial automatic baseline reported seven security and two reliability findings.
Inspect each issue's rule, location, impact and disposition against the baseline SHA. Review
hotspots in SonarQube Cloud with the appropriate project permission. Leave outstanding findings
open and document remediation ownership. The issue count alone does not establish their cause
or severity.
