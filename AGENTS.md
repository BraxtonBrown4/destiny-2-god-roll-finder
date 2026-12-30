# Agent development instructions

## Source of truth

- Read [MVP.md](MVP.md), [CODING_STANDARDS.md](CODING_STANDARDS.md), the [README](README.md), and the assigned GitHub issue before implementation. Read architecture and testing documentation when available and relevant.
- Issues #46 and #65 are reserved for the owner to implement personally. Do not implement them unless the owner changes this.
- Implement only the authorized ticket and its acceptance criteria. Respect dependencies and approved product scope; stop and report conflicts or missing prerequisites.
- Follow the pinned Node version in `.nvmrc`, committed lockfile and applicable established validation scripts. Use `npm ci` for reproducible installs. Pin new dependencies as required; do not make unrelated upgrades.
- No paid services, additional credits, secrets in Git, protection bypasses, weakened checks, hidden findings, or unapproved dependency overrides. Report known security findings and limitations; never run `npm audit fix --force`.

## Isolated parallel work

- Claude coordinates the work and delegates implementation to subagents. The owner oversees it, approves the plan for each ticket before implementation and approves each merge, unless an [approved batch](#owner-approved-batches) covers them. For every ticket, the coordinator proposes a short plan, assigns one subagent to implement it, runs the [review sequence](#review-sequence-for-every-pr), then verifies the results and CI before asking for merge approval.
- Outside an approved batch, work on one ticket at a time by default and never more than two active implementation lanes, including lanes delegated to subagents. This is a project policy, not a product limit. Increase it only with owner agreement, when enough independent tickets are ready and usage and review capacity permit.
- Prefer one implementation agent per ticket. Use specialized subagents only for clearly independent, bounded work where the expected benefit outweighs usage; the parent remains responsible for scope, coordinating edits and verification. Do not create additional independent ticket lanes without coordination.
- Choose independent issues only after reviewing their dependencies and likely changed files. Never allow concurrent agents or subagents to modify the same shared files without coordination. Keep shared configuration, dependency lockfiles, database schema, common interfaces and documentation under one active writer at a time.
- Use the owner's included Claude usage only. Subagents share the same allowance and consume it faster. Reduce concurrency or pause new work near the limit. Do not switch to paid API usage, buy credits, or enable additional spending without explicit owner approval.
- One issue per development branch and isolated working directory, unless an approved batch groups tickets into one PR. Follow `<type>/<issue-number>-<short-kebab-description>` and Conventional Commits. Never commit or push directly to `main`.
- Make small, atomic commits of logically related changes at meaningful implementation milestones. Keep implementation, tests and documentation together when they form one coherent change; avoid mixing unrelated work or arbitrary tiny commits. Review the staged diff and run appropriate focused checks before committing. Local commits need not each be pushed: batch related commits for review and avoid unnecessary CI runs. Retain squash merging for `main`.
- For parallel local work, use a separate Git worktree from current `origin/main`. For example, from the primary repository, after confirming the branch name and directory are unused:

  ```sh
  git fetch origin --prune
  git worktree add -b docs/80-agent-development-workflow ../god-roll-80 origin/main
  cd ../god-roll-80
  nvm use
  ```

  Substitute the assigned issue's branch and directory; do not execute the example for an existing branch. Install dependencies only as needed for that worktree. Do not switch, reset, clean or delete another active worktree or branch. Do not overwrite uncommitted changes.

- For routine local worktree setup, verified post-merge cleanup, and project status changes, use the [ticket workflow commands](README.md#ticket-worktree-workflow).
- Claude's cloud workspace runs Linux, so it cannot build or run the iOS app. Use hosted macOS CI or the owner's machine for native and device evidence. It also cannot reach the GitHub project board, so the owner makes project status changes there or with the ticket workflow commands.
- Before review and again if the base changes before merge, incorporate current main using an agreed safe Git strategy and rerun affected checks. Do not force push or resolve conflicting concurrent edits without coordination. Merge one PR at a time.

## Owner-approved batches

The owner can approve a batch: a written plan that lists its tickets, PRs and file ownership. The approval covers only that plan and ends with it. All other work keeps the per-ticket plan and merge approvals.

- Run at most four implementation lanes at once. Each file has one owning agent at a time.
- A PR can cover several tickets when the plan groups them. Name the branch after one of its issues and link every ticket.
- The coordinator can merge the batch's PRs without asking again, once both reviewers approve and all required checks pass on the current head.
- The owner keeps the final say on important decisions. Stop and ask about scope or product changes, dependencies or permissions the plan does not list, data-loss risk, weaker safety, or changes to GitHub's required checks.

## Review sequence for every PR

1. One agent builds the change with tests and runs every local check.
2. Two independent reviewers check it. Neither is an author. The first covers correctness, data safety and failure cases. The second covers acceptance criteria, test strength, simplicity, standards and documentation.
3. A worker fixes every blocking and should-fix finding, adding a failing test first where possible. Fix minor findings when cheap and record the rest.
4. Both reviewers check the new version. Repeat until both approve. After three rounds without agreement, stop and ask the owner.
5. The coordinator reads the result, pushes once and waits for all required checks. Then it merges within an approved batch, or asks the owner for merge approval.

Review locally before pushing where possible, because each push can cost a full macOS run.

## Efficiency and blocked work

- Prefer the smallest maintainable solution that satisfies the acceptance criteria. Avoid unrelated refactoring, speculative infrastructure, redundant investigation and duplicate validation without a relevant change.
- Automate repeatable checks in CI; ask the owner for manual testing only when automation cannot establish the required behavior. Do not ask the owner to repeat passing checks without a specific reason.
- After an operation fails, inspect the actual error. Do not repeat unchanged failing operations without a new diagnosis or a credible transient cause; permit at most two retries for the same failure signature, then hand off the blocker. Stop immediately when an external permission, billing, policy or configuration change requires owner action.
- After pushing, check CI status, perform other useful in-scope work, then make at most one final status check before handoff if the run is still queued or running. Do not sleep, continuously poll, cancel queued jobs to obtain a different runner, or make unrelated commits to trigger retries. A queued run is not a code failure. A retry of a failed job requires an actionable diagnosis or credible transient failure; preserve passing jobs when possible.
- If verification is pending externally, preserve progress in the existing regular PR and end the session with the head SHA, run/job URLs, completed evidence, missing evidence, exact blocker and next action. Do not claim completion or consume usage merely waiting for infrastructure. The coordinator or owner can inspect the completed run later.

## Implementation and handoff

- An explicit owner instruction to implement an issue authorizes edits in that issue's scope. Unless the task explicitly restricts publication, it also authorizes a compliant commit, push of the issue branch and creation of a PR for review, subject to tool and sandbox approvals. Read-only requests are not implementation authorization.
- Open regular pull requests, not drafts. A regular PR is a review and collaboration record, not a declaration that implementation or verification is complete. Record outstanding work, pending or failed checks, and limitations in the PR; update evidence as work progresses. Leave the PR open during corrections and validation.
- Link the implementation issue and explain how the results address its acceptance criteria. Use any clear format. Review the latest ticket, implementation, tests and results together before merge.
- Verify fresh passing checks on the current head and base, complete acceptance-criteria evidence and technical review before merging or recommending a merge. If evidence becomes incomplete, update the PR and withhold the merge recommendation; do not switch it to draft. Never merge with missing, pending, failed or stale required checks.
- Use the PR template as guidance. Include commands, results, documentation changes and security findings. Use `Closes #N` for completed tickets and `Refs #N` for interim work. Never claim tests were run when they were not.
- Run applicable existing checks, including `git diff --check`, and `npm run validate` once established. For changed application code, include relevant positive, negative and edge-case tests. Report missing or unavailable checks and distinguish cloud bundling, simulators and real-device evidence.
- Do not enable auto-merge, close issues prematurely or change repository protections. Owner approval is required for each merge, given for that PR or through an approved batch. The coordinator may merge a pull request only with that approval and after all required checks pass on its current head. Subagents never merge. Completed tickets close through their final PR; post-merge-only verification must be recorded before closing manually.
- Return the PR URL, changed files, AC evidence, checks and unresolved blockers. Review-only GitHub changes need not be checked out locally. After an approved merge, remove a worktree or local branch only after confirming no uncommitted or unmerged work would be lost.
