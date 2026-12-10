# Static analysis setup

[Issue #16](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/16) tracks
initial setup. The repository is public and its Jest prerequisite
[#14](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/14) is closed.
The scanner configuration is prepared for review. Hosted analysis and gate activation remain
pending.

## Confirm the free plan before enabling analysis

1. Verify with the [current SonarQube Cloud plan documentation](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
   and the organization's plan screen that the public project can analyze `main` and PRs within
   free limits. Record whether the analyzed line limit applies, any analysis or PR quotas, gate
   customization and hotspot review availability. The Cloud development environment returned
   HTTP 403 for Sonar pricing, documentation and API requests. Those limits and the project's
   eligibility remain unverified.
2. Have the SonarQube Cloud organization owner import or verify the public project, confirm the
   project and organization keys and select CI-based analysis. Scope the GitHub App installation
   to this repository. Verify the app's requested permissions and the smallest available scope
   for the analysis token before granting access. Store the token as an Actions secret and use
   it only in the scan step. The current GitHub integration returned HTTP 403 when listing secret
   names, so the presence of the token is unverified.
3. For CI-based analysis, follow the
   [official SonarQube Scan action](https://github.com/SonarSource/sonarqube-scan-action#quick-start).
   Pin the action to a verified commit, use full Git history and disable checkout credential
   persistence. Run the locked Jest coverage command before the scan. Use a read-only workflow
   token and a standard public-repository runner. Check the baseline on `main` and analyze PRs
   targeting `main`, including drafts from same-repository branches.
4. Verify fork and bot PR behavior before making the scan required. GitHub normally withholds
   repository secrets from forks and treats Dependabot PRs as fork PRs. Do not expose the scan
   token to untrusted PR code or switch to a privileged trigger to work around that restriction.
   Record the supported path for those PRs and ensure a missing scan cannot report a passing gate.
   Required-check rollout is tracked separately in
   [the coding standards](../CODING_STANDARDS.md#11-automated-enforcement-and-quality-gates-standard-8-approved-implementation-pending).

If the plan or security constraints prevent adoption, confirm the fallback in [MVP §9.4](../MVP.md#94-code-quality-and-coverage-recommended-tooling-validate-during-bootstrap)
before activating new checks. The current free checks include TypeScript, ESLint, Prettier and
Jest coverage. SonarJS rules and a local duplication checker are the specified candidates for
additional checks. Record the measured differences in new-code duplication and hotspot review.
No paid service, runner, or plan change is required for the preparation here.

## Analysis scope

[`sonar-project.properties`](../sonar-project.properties) scopes analysis to application source and
engineering scripts. It classifies colocated and standalone `*.test.*` files as tests. It excludes
declarations and synthetic validator fixtures from production analysis. Dependencies, generated
output and template assets sit outside the source roots. Duplication analysis uses the full
remaining source scope, including engineering scripts.

Run `npm run test:ci` to produce `coverage/lcov.info` for application source. The config excludes
`scripts/` only from coverage because their separate Node regression tests do not emit Jest LCOV.
The scanner job should fail if the expected report is missing. Verify coverage import using the
reported files and coverage values.

## Gate and rollout evidence

1. Confirm the selected gate evaluates new-code reliability, security and maintainability and
   requires security hotspots on new code to be reviewed. Require zero outstanding blocking
   security findings. Record the actual gate conditions and who can review hotspots.
2. Configure or verify a maximum of 3% duplication and a minimum of 80% coverage on new code.
   Check any small-change suppression and document its impact before requiring the gate. If
   available free gate settings cannot enforce the approved conditions, return the gap for a
   fallback decision.
3. Run an owner-approved passing sample against the analyzed `main` baseline. Use a PR with a
   small covered source change and confirm both the analysis and the gate report success for the
   submitted head.
4. Run an owner-approved failing duplication sample by adding two separate copies of a sizable
   non-sensitive TypeScript function on a disposable draft branch. Confirm the scanner’s
   minimum block size and use matching blocks above that size and the gate’s change-size floor. Verify that duplication
   exceeds 3%, the duplication condition fails and the overall gate reports failure for that
   head. Also verify that a scanner failure or missing report cannot pass the hosted check.
5. Record head SHAs, analysis and Actions links, new-code metrics, any limitations and the plan
   cost. Keep required-check configuration and merges in the established owner approval workflow.
