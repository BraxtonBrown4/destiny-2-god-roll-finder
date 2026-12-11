# Static analysis setup

[Issue #16](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/16) tracks
SonarQube Cloud setup. [Issue #17](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/17)
tracks the new-code coverage verification and critical-behavior test mapping.

## CI and access

The owner selected the public-project OSS plan in the US region, scoped GitHub App access
to this repository and configured the repository Actions secret `SONAR_TOKEN`. The project
is [BraxtonBrown4_destiny-2-god-roll-finder](https://sonarqube.us/dashboard?id=BraxtonBrown4_destiny-2-god-roll-finder)
in organization `braxtonbrown4`. The owner confirmed the OSS plan and group-based project
permissions. Members can administer issues and security hotspots. Owners can administer
the project and execute analysis. CI-based PR analysis has been verified on this plan,
using standard public-repository runners without a paid upgrade. Keep the token scoped
to analysis and rotate it through GitHub Actions if needed.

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

The [hosted gate report](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/48814765735)
confirmed six evaluated new-code conditions on both disposable samples. The gate requires A
ratings for reliability, security and maintainability, at least 80% coverage, no more than
3% duplication and 100% security hotspot review. Sonar can skip coverage and duplication
conditions for small changes. The samples were large enough to evaluate both conditions.

- [PR #100 analysis](https://sonarqube.us/dashboard?id=BraxtonBrown4_destiny-2-god-roll-finder&pullRequest=100)
  and [hosted platform validation](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/48809831068)
  verified PR analysis, SCM revision and Jest LCOV import on `1baaaa2`.
- [Positive sample #114](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/114)
  passed the scanner and gate at `0bbf02c` with 100% new-code coverage and 0% duplication.
  A sample-only reporting step failed after the scanner passed. That step is absent from the implementation.
- [Negative sample #115](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/pull/115)
  failed the scanner and Linux validation at `cb4b9ee` on 55.8% duplication. Coverage was 100%
  and the other five gate conditions passed. Keep the under-covered sample separate under #17.

After merge, verify the first CI analysis on `main` against the merged SHA. Record the LCOV
import and gate result to establish the target baseline. The earlier automatic main analysis
reported gate status `NONE`. Required-check protection verification remains under #23.

## First CI-based main analysis

The [first main CI scan](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/48889789564)
imported LCOV at `d3904de8c908358a90218da75d6e2d2938ee6371`. The sole failed gate
condition was New Code Security Rating B against the required A. The [public API report](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/actions/runs/48898660856)
returned one open New Code finding, `javascript:S4036` at [the documentation checker's Git lookup](../scripts/checkDocumentation.mjs#L19).
Reliability, maintainability, duplication and hotspot review passed. The main gate response did
not include a coverage condition.
The checker now calls system Git at `/usr/bin/git` on Linux and macOS and continues to read staged
paths. Its regression fixtures run with an empty `PATH`. #16 remains open until a later main scan
passes the gate at the remediated revision.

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

Address the two parser reliability findings in a dedicated hardening change.
The other findings have context-dependent trust assumptions. No Sonar finding was dismissed,
suppressed or marked fixed by this review.
