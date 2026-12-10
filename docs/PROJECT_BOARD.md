# Project board

[God Roll Finder Project 9](https://github.com/users/BraxtonBrown4/projects/9) is the private GitHub Projects board for the repository. Use the board to track work across bootstrap and MVP issues. It uses GitHub's built-in Projects features on the free plan.

## Status workflow

| Status      | When to use it                                                                        |
| ----------- | ------------------------------------------------------------------------------------- |
| Backlog     | The issue is open and still needs triage, prioritization, or preparation.             |
| Ready       | The issue is scoped, assigned, and its prerequisites are satisfied.                   |
| In progress | Implementation has started in the issue's isolated branch and workspace.              |
| In review   | A linked PR is available for review. Check its draft state and evidence on the PR.    |
| Blocked     | A dependency or external decision prevents progress. Record the blocker on the issue. |
| Done        | The issue is closed after its completion requirements have been verified.             |

Use the [ticket worktree workflow](../README.md#ticket-worktree-workflow) for local status commands. Cloud work can update status through the board when the person coordinating has access. An unblocked ticket can return to Ready once its prerequisites are satisfied.

The owner reported that the built-in workflows add open repository issues, move added and reopened issues to Backlog, move issues with linked pull requests to In review, and move closed issues to Done. Project status indicates where work stands. Keep board-driven issue closing disabled and follow the repository's [review and merge instructions](../AGENTS.md#implementation-and-handoff). [Initial configuration evidence](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/81#issuecomment-7560993206)

## Planning fields

Use each issue's Planning section as the source for priority, story-point estimates, implementation order, and dependencies. Use the board's Priority and Estimate fields for sorting or filtering when the issue provides those values. Follow dependency references from the issue. Keep prerequisites, acceptance criteria, scope, and evidence in the issue and its linked PRs.

## Owner verification for issue #81

Use the authenticated project UI and existing issues to verify the following. Record the results with issue or PR links in [issue #81](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/81).

- **AC-1** — Confirm repository linkage and compare the board's items with the current repository issues. Check for missing or duplicate items and verify completed issues are visible or archived with accurate status. The owner reported the initial import of 74 open issues and four completed issues.
- **AC-2** — Confirm the six statuses, the repository scope of auto-add, the configured workflows, and that no workflow closes issues based on a status change. Record observed Add, Close, and Reopen transitions as existing issues reach them in ordinary work. The owner already observed issue #6 move to In review when its PR was linked. [Observed linked-PR transition](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/80#issuecomment-7564177350)
- **AC-3** — Compare priorities and estimates on the board with their issue Planning sections and verify that dependency references remain on the issues. Confirm this guide is discoverable from the repository documentation.
