# Issue evidence revalidation

The Issue evidence workflow publishes the `issue-evidence/metadata` commit status to the PR head SHA. It uses the issue linkage and AC evidence rules from [the #12 validator](../scripts/validateIssueEvidence.mjs).

## Bind the evidence to the requirements

For each issue in the PR's Linked issue section, fetch the current issue and generate a fingerprint line with the repository's pinned Node version:

```sh
gh api repos/BraxtonBrown4/destiny-2-god-roll-finder/issues/13 > /tmp/issue-13.json
node scripts/validateIssueEvidence.mjs --fingerprint /tmp/issue-13.json
```

Add an `## Acceptance criteria revisions` section to the PR body and paste one generated line per issue. The fingerprint covers AC IDs and text. AC order and checklist state are ignored. When criteria change, review the evidence against the new requirements and update the mapping and fingerprint together. Maintainers verify the evidence and the judgment behind any update.

## Event and status strategy

- `pull_request_target` handles opening, reopening, editing, synchronizing, draft transitions and closing a PR targeting `main`. The event identifies the head to recheck. Validation fetches current metadata instead of using the event's PR body. New commits have a new SHA and need their own result.
- Default-branch `issues` events for body edits and issue lifecycle changes select open PRs by the same explicit link syntax the validator uses. The discovery job deduplicates heads. A default-branch manual workflow dispatch rechecks all open PRs into `main` when reconciling after an outage or initial rollout.
- The validation job serializes updates per head, posts pending before reading the current evidence and confirms a second live snapshot before publishing success. Any open PR into `main` sharing that SHA must pass because a commit status is shared across PRs. An invalid or failed check publishes failure. If a job stops after publishing pending, a subsequent run can reconcile it.
- GitHub Actions delivers events asynchronously. A previous success can remain visible until the workflow publishes pending, including during queue delays, missed events or API failures before the first write. An edit can also occur after the final API read but before the status write. The event-driven status therefore has a residual stale window. Review the current evidence before merging, especially after a metadata edit or an Actions failure.
- Issue events use REST pagination over open PRs into `main`. Issue transfer/deletion routing depends on the event exposing the original issue number. Manual dispatch can reconcile all open PRs. The workflow can fan out to at most 256 distinct heads per run under GitHub's matrix limit. API limits and GitHub availability also apply.

## Security and rollout

The workflow uses a trusted workflow revision on the base/default branch. It checks out that revision by SHA with checkout credentials persistence disabled. Actions are pinned to commit SHAs, and Node comes from `.nvmrc`. Jobs do not install repository dependencies or execute PR code. PR and issue content enter only as data from GitHub's API. The token stays within the step, uses narrow repository read permissions, and only the validation job can write commit statuses. GitHub issue lookup and status publication use repository-scoped URLs and reject redirects.

The stable status is intended for required-check configuration in #23. Workflow integration with the broader checks is tracked in #22. Verify on GitHub after this workflow is on `main`, including same-SHA transitions after editing a PR and its linked issue, a synchronize event, fork head status publication, and the required-check source and merge behavior. The local regressions simulate discovery, current API data and status transitions. They do not verify GitHub delivery, token behavior or merge enforcement.

This uses standard GitHub-hosted runners and built-in GitHub APIs. No additional paid services are required.
