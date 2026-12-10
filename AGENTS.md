# Agent development instructions

## Source of truth

- Read [MVP.md](MVP.md), [CODING_STANDARDS.md](CODING_STANDARDS.md), the [README](README.md), and the assigned GitHub issue before implementation. Read architecture and testing documentation when available and relevant.
- Implement only the authorized ticket and its acceptance criteria. Respect dependencies and approved product scope; stop and report conflicts or missing prerequisites.
- Follow the pinned Node version in `.nvmrc`, committed lockfile and applicable established validation scripts. Use `npm ci` for reproducible installs. Pin new dependencies as required; do not make unrelated upgrades.
- No paid services, additional credits, secrets in Git, protection bypasses, weakened checks, hidden findings, or unapproved dependency overrides. Report known security findings and limitations; never run `npm audit fix --force`.

## Isolated parallel work

- Codex Cloud is the provisional default for implementation; use local development for native/device checks or when Cloud is unsuitable. ChatGPT coordinates, reviews and handles non-conflicting GitHub changes; the owner approves each merge.
- Start with at most two concurrent top-level Codex implementation sessions, in addition to ChatGPT coordination. Keep at most two active ticket implementation lanes initially, including when a parent delegates independent tickets to subagents. This is a project policy, not a product limit. Increase concurrency with owner agreement when enough independent tickets are ready and usage and review capacity permit.
- Prefer one implementation agent per ticket. Use specialized subagents only for clearly independent, bounded work where the expected benefit outweighs usage; the parent remains responsible for scope, coordinating edits and verification. Do not create additional independent ticket lanes without coordination.
- Choose independent issues only after reviewing their dependencies and likely changed files. Never allow concurrent agents or subagents to modify the same shared files without coordination. Keep shared configuration, dependency lockfiles, database schema, common interfaces and documentation under one active writer at a time.
- Use included Codex usage only. Parallel sessions and subagents can consume the allowance faster. Check remaining usage (for example, CLI `/status`) and reduce concurrency or pause new work near the limit. Do not switch to paid API usage, buy credits, or enable additional spending without explicit owner approval.
- One issue per development branch and isolated working directory. Follow `<type>/<issue-number>-<short-kebab-description>` and Conventional Commits. Never commit or push directly to `main`.
- For parallel local work, use a separate Git worktree from current `origin/main`. For example, from the primary repository, after confirming the branch name and directory are unused:

  ```sh
  git fetch origin --prune
  git worktree add -b docs/80-agent-development-workflow ../god-roll-80 origin/main
  cd ../god-roll-80
  nvm use
  ```

  Substitute the assigned issue's branch and directory; do not execute the example for an existing branch. Install dependencies only as needed for that worktree. Do not switch, reset, clean or delete another active worktree or branch. Do not overwrite uncommitted changes.

- For routine local worktree setup, verified post-merge cleanup, and project status changes, use the [ticket workflow commands](README.md#ticket-worktree-workflow).
- Use the existing Codex Cloud environment named `destiny-2-god-roll-finder` for isolated implementation tasks. Its instructions supplement these repository requirements. The owner can relay assignments and handoffs when ChatGPT cannot submit Cloud tasks directly. The local worktree commands remain available as a fallback; verify their live Project integration when needed.
- Before review and again if the base changes before merge, incorporate current main using an agreed safe Git strategy and rerun affected checks. Do not force push or resolve conflicting concurrent edits without coordination. Merge one PR at a time.

## Efficiency and blocked work

- Prefer the smallest maintainable solution that satisfies the acceptance criteria. Avoid unrelated refactoring, speculative infrastructure, redundant investigation and duplicate validation without a relevant change.
- Automate repeatable checks in CI; ask the owner for manual testing only when automation cannot establish the required behavior. Do not ask the owner to repeat passing checks without a specific reason.
- After an operation fails, inspect the actual error. Do not repeat unchanged failing operations without a new diagnosis or a credible transient cause; permit at most two retries for the same failure signature, then hand off the blocker. Stop immediately when an external permission, billing, policy or configuration change requires owner action.
- After pushing, check CI status, perform other useful in-scope work, then make at most one final status check before handoff if the run is still queued or running. Do not sleep, continuously poll, cancel queued jobs to obtain a different runner, or make unrelated commits to trigger retries. A queued run is not a code failure. A retry of a failed job requires an actionable diagnosis or credible transient failure; preserve passing jobs when possible.
- If verification is pending externally, preserve progress in the existing draft PR and end the session with the head SHA, run/job URLs, completed evidence, missing evidence, exact blocker and next action. Do not claim completion or consume usage merely waiting for infrastructure. The coordinator or owner can inspect the completed run later.

## Implementation and handoff

- An explicit owner instruction to implement an issue authorizes edits in that issue's scope. Unless the task explicitly restricts publication, it also authorizes a compliant commit, push of the issue branch and creation of a PR for review, subject to tool and sandbox approvals. Read-only requests are not implementation authorization.
- Open PRs as drafts while implementation or pre-review verification is incomplete. Drafts run the applicable code validation checks, including tests, static checks and dependency audits. Keep the PR in draft until all acceptance criteria in its declared scope have actual passing evidence and all applicable checks that run on drafts have passed on the current head. Record the evidence, current acceptance criteria fingerprint and limitations in the PR description before marking it ready.
- Issue evidence metadata validation is intentionally deferred until the PR is ready for review. A skipped, pending or not-yet-run metadata check on a draft is expected and is not a blocker to marking it ready; do not wait for that check to pass while still in draft. Marking the PR ready triggers metadata validation. Any future check explicitly designed to run only after readiness follows the same sequence; this does not waive any check required for merging.
- After marking ready, verify all applicable checks, including metadata validation, have passed before recommending an owner-approved merge. Correct metadata-only failures in the ready PR description and verify the resulting check. Return the PR to draft if implementation or pre-review verification becomes incomplete again. Never merge with missing, pending, failed or stale required checks.
- Use the repository PR template, including actual AC-to-test/manual-evidence mapping, commands and results, documentation updates, security findings and limitations. Use `Closes #N` for completed tickets and `Refs #N` for interim work. Never claim tests were run when they were not.
- Run applicable existing checks, including `git diff --check`, and `npm run validate` once established. For changed application code, include relevant positive, negative and edge-case tests. Report missing or unavailable checks and distinguish cloud bundling, simulators and real-device evidence.
- Do not merge, enable auto-merge, close issues prematurely or change repository protections. Owner approval is required for each merge. Completed tickets close through their final PR; post-merge-only verification must be recorded before closing manually.
- Return the PR URL, changed files, AC evidence, checks and unresolved blockers. Review-only GitHub changes need not be checked out locally. After an approved merge, remove a worktree or local branch only after confirming no uncommitted or unmerged work would be lost.
