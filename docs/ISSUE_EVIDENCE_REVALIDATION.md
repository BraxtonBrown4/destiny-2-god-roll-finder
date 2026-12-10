# Issue evidence revalidation

The Issue evidence workflow publishes the `issue-evidence/metadata` commit status to the PR head SHA. It uses the [#11 Conventional Commit title validator](../scripts/validateGit.mjs) and the [#12 issue linkage and AC evidence validator](../scripts/validateIssueEvidence.mjs).

## Bind the evidence to the requirements

For each issue in the PR's Linked issue section, fetch the current issue and generate a fingerprint line with the repository's pinned Node version:

```sh
gh api repos/BraxtonBrown4/destiny-2-god-roll-finder/issues/13 > /tmp/issue-13.json
node scripts/validateIssueEvidence.mjs --fingerprint /tmp/issue-13.json
```

Add an `## Acceptance criteria revisions` section to the PR body and paste one generated line per issue. The fingerprint covers AC IDs and text. AC order and checklist state are ignored. When criteria change, review the evidence against the new requirements and update the mapping and fingerprint together. Maintainers verify the evidence and the judgment behind any update.

To check a local PR event snapshot against the same fingerprint rules used by the workflow, set `GITHUB_TOKEN` to a token with Issues read access and run:

```sh
GITHUB_REPOSITORY=BraxtonBrown4/destiny-2-god-roll-finder \
  node scripts/validateIssueEvidence.mjs --strict /tmp/pull-request-event.json
```

The snapshot must contain `pull_request.body` and `pull_request.base.repo.full_name`. The command uses the supplied PR body and fetches current issues. It validates evidence and fingerprints without publishing a status. Run `node scripts/validateGit.mjs title "$pr_title"` separately to check the title. The original CLI behavior remains available by omitting `--strict`.

## Migrate and reconcile open PRs

1. Inventory open PRs targeting `main` with `gh pr list --state open --base main --limit 100` or the GitHub PR list. If the CLI returns 100 results, increase the limit until the inventory is complete.
2. For each PR, review its linked issues and evidence against the current criteria. Add one fingerprint line per linked issue in the PR body and correct any invalid titles. The template update applies to newly composed PRs. Existing PRs without the revision section fail the strict gate when first evaluated.
3. After the workflow is on the default branch, use **Actions → Issue evidence → Run workflow** and select `main`, or run `gh workflow run issue-evidence.yml --ref main`. This rechecks all open PR heads targeting `main`. Use the same procedure after missed events, outages, or a run stuck in pending.
4. Inspect the resulting run and the `issue-evidence/metadata` status on each PR's current head. Follow the status link to confirm it came from the expected run. Correct failed metadata and rerun reconciliation if needed. If discovery fails or there is no fresh status, hold the affected PRs for review. If the matrix limit blocks a repository-wide run, a new PR edit event can trigger revalidation per affected head.

## Event and status strategy

- `pull_request_target` handles opening, reopening, editing, synchronizing, draft transitions and closing a PR targeting `main`. The event identifies the head to recheck. Validation fetches current metadata instead of using the event's PR body. New commits have a new SHA and need their own result.
- Default-branch `issues` events for body edits and issue lifecycle changes select ready open PRs by the same explicit link syntax the validator uses. The discovery job deduplicates heads. A default-branch manual workflow dispatch reconciles all open PR heads into `main`, including drafts, after an outage or initial rollout.
- Routine draft-only PR events stop after discovery without checking issue evidence. Draft conversion, ready-for-review and closing events reconcile the head. Draft heads receive a pending status rather than a failed evidence check; ready PRs must pass fresh validation. A head shared by a draft and a ready PR remains pending until no draft shares it. Code validation continues independently on drafts.
- The validation job serializes updates per head, posts pending before reading the current evidence and confirms a second live snapshot before publishing success. Every open PR into `main` sharing that SHA must be ready and pass because a commit status is shared across PRs. An invalid or failed check publishes failure. If a job stops after publishing pending, a subsequent run can reconcile it.
- When the initial lookup finds no open PR into `main` on the head, the job publishes a `failure` status with a retirement description and completes successfully. This supersedes any earlier success after closure or merge. If another open PR shares the head, normal validation still applies. A head that loses its last open PR between validation snapshots fails validation. A reopened PR starts fresh validation on its current head, subject to the usual draft behavior.
- GitHub Actions delivers events asynchronously. A previous success can remain visible until the workflow publishes pending, including during queue delays, missed events or API failures before the first write. An edit can also occur after the final API read but before the status write. The event-driven status therefore has a residual stale window. Review the current evidence before merging, especially after a metadata edit or an Actions failure.
- Issue events use REST pagination over open PRs into `main`. Issue transfer/deletion routing depends on the event exposing the original issue number. Manual dispatch can reconcile all open PRs. The workflow can fan out to at most 256 distinct heads per run under GitHub's matrix limit. API limits and GitHub availability also apply.

## Security boundary

The workflow uses a trusted workflow revision on the base/default branch. It checks out that revision by SHA with checkout credentials persistence disabled. Actions are pinned to commit SHAs, and Node comes from `.nvmrc`. Jobs do not install repository dependencies or execute PR code. PR and issue content enter only as data from GitHub's API. The token stays within the step, uses narrow repository read permissions, and only the validation job can write commit statuses. GitHub issue lookup and status publication use repository-scoped URLs and reject redirects.

This uses standard GitHub-hosted runners and built-in GitHub APIs. No additional paid services are required. Public repositories require an active Actions policy targeting only `.github/workflows/issue-evidence.yml` that permits `pull_request_target`, `issues` and `workflow_dispatch`. Do not relax this policy for other workflows.

## Live and merge-time verification

After the workflow reaches the default branch, use a controlled PR and linked issue to record live run URLs and the status context, source, head SHA and resulting states. Establish success first, then test an invalid title, invalid PR body and a same-ID AC text change independently on the same SHA. Confirm pending and failure supersede success and that corrected evidence restores success. Test a new push and confirm a manual dispatch reconciles an open PR. Also verify routine draft events defer evidence checks, conversion to draft removes previous success, and ready-for-review triggers fresh validation. Dedicated fork testing is not required for the solo-development MVP; do not claim fork behavior is verified until tested. After [#97](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/97) reaches the default branch, record a closure or merge run with a successful workflow conclusion and the retired, non-passing metadata status on its former head. The local regressions simulate these status transitions. Live delivery and token behavior need separate evidence.

The event-driven status has no atomic binding to the PR and issue metadata at merge time. The repository owner should hold a merge unless the gate has succeeded for the current head after the latest relevant PR title, body and linked-issue changes. Immediately before merging, review the current title, evidence and linked criteria, verify the status source and run, and reconcile again if anything changed or freshness is uncertain. This manual check is the accepted solo-development MVP control.

Issue #13 establishes the implementation with deterministic regression tests and workflow inspection. Record the live event and reconciliation results above under issue #23 as part of the end-to-end merge gate verification. The owner accepts the documented asynchronous stale-status window; no custom atomic merge-time gate or deliberate race test is required. Do not merge if the current evidence is incomplete or checks are not fresh; reconcile first if needed. A required check scoped only to the head SHA cannot independently prove metadata freshness. Required-check configuration and ordinary pass/fail enforcement after revalidation are tracked in #23. Full commit-range and aggregate CI integration is tracked in #22.
