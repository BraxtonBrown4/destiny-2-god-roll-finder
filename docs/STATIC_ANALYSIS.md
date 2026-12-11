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

## Initial finding review

The owner recorded seven security and two reliability findings from automatic analysis of
`main` at `2b7bc391` on December 11, 2026. A temporary GitHub Actions report confirmed the rule IDs. The severity column reports Sonar's software-quality impact. All findings remain open for project review.

| Baseline location                                                                 | Reported severity                      | Trust boundary and disposition                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Issue evidence discovery checkout](../.github/workflows/issue-evidence.yml#L25)  | High security                          | The base/default branch workflow checks out `github.workflow_sha` with credential persistence off and executes the checked-out discovery script with a read-only token. Fork inputs supply event JSON and PR metadata. The candidate head only becomes matrix data after a 40-hex SHA check. No fork checkout or code execution path was found. Preserve that boundary and the pinned action.                                                       |
| [Issue evidence validation checkout](../.github/workflows/issue-evidence.yml#L56) | High security                          | This job can write commit statuses, so the trust distinction matters. It checks out the same trusted workflow SHA. The matrix SHA enters as an environment value and is validated again before it can select a same-repository status endpoint. PR titles and bodies are parsed as data. No PR artifact, dependency, command or checkout executes with the write token. Keep status permission confined to this job.                                |
| [Fingerprint file read](../scripts/validateIssueEvidence.mjs#L274)                | High security                          | `--fingerprint` intentionally reads the local caller's selected issue JSON. Neither workflow passes this option or derives it from PR metadata. The CLI prints a digest of parsed ACs under the invoking user's existing file permissions. No remote file-selector boundary was found. Document arbitrary local input as intentional and retain it for temporary-file users.                                                                        |
| [Event snapshot file read](../scripts/validateIssueEvidence.mjs#L289)             | High security                          | The standalone CLI takes an explicit local event JSON path or the runner-provided `GITHUB_EVENT_PATH`. GitHub can supply attacker-controlled fields inside the event, but they cannot select the file path. The workflow uses the revalidation entry point, which fetches PR metadata through the GitHub API. The standalone regression exercises both explicit and environment-based paths. Preserve both trusted inputs and the repository check. |
| [Closing-reference regex](../scripts/validateIssueEvidence.mjs#L11)               | `javascript:S8786`, medium reliability | PR authors control the body passed to this unanchored regex, including content joined across lines. Multiple variable-width pieces can retry partitions when a reference nearly matches. Treat excess parser work as a credible availability risk. Replace the ambiguous extraction with a bounded-work tokenizer that retains the same closing forms, and test accepted and rejected forms plus long benign input.                                 |
| [Fence marker regex](../scripts/validateIssueEvidence.mjs#L22)                    | `javascript:S8786`, medium reliability | PR and issue bodies enter this parser as untrusted text. The marker run overlaps with the trailing wildcard, and the line splitter does not remove every JavaScript line terminator. A failing match can retry marker/suffix partitions. Parse indentation and the run of fence characters with a forward-only scan. Preserve fence length, marker kind, and trailing whitespace rules in regressions.                                              |
| [Architecture validator Git lookup](../scripts/checkArchitecture.mjs#L209)        | Low security                           | `execFileSync` invokes Git without a shell. The command and argument list are fixed, and the checkout root is only the working directory. Tracked names arrive after Git executes. The caller's PATH selects Git, so this is conditional on a poisoned execution environment. Preserve index-based discovery and provision Git through a trusted PATH for privileged use.                                                                           |
| [Naming validator Git lookup](../scripts/checkNames.mjs#L197)                     | Low security                           | This independent entry point uses the same fixed index query and no shell. Repository names are parsed from NUL-delimited output and do not select the executable or arguments. PATH is inherited from the caller. Preserve staged-path behavior and use a trusted PATH rather than a repository-relative Git executable.                                                                                                                           |
| [Git metadata validator executable lookup](../scripts/validateGit.mjs#L14)        | Low security                           | The host PATH selects Git. The CLI resolves caller-provided refs with `--end-of-options`, then builds the log range from resolved commit IDs and passes an argument array without a shell. The privileged evidence workflow imports only the title validator, which never calls Git. Preserve option separation and use trusted Git provisioning in CI or privileged environments.                                                                  |

Review and reproduce the two parser reliability cases in a dedicated hardening change.
The other findings have context-dependent trust assumptions. No Sonar finding was dismissed,
suppressed or marked fixed by this review.
