# Private local data

Keep API keys, downloaded Manifests, databases containing game data and anything derived from them
outside this repository wherever possible, for example in `~/god-roll-private/`. Files outside
the checkout cannot be staged by accident and are unaffected by worktree cleanup.

If a tool needs private files inside the checkout, use `private-data/` at the repository root. Git
ignores the whole directory. Use `.env.local` for local environment values.

## Ignored files

[.gitignore](../.gitignore) excludes these in every directory unless noted:

- `.env`, every `.env.*` variant and `.envrc`. The placeholder `.env.example` stays tracked.
- Manifest `.content` files and `.content.zip` archives.
- SQLite `.db`, `.sqlite` and `.sqlite3` files.
- The `-wal`, `-shm` and `-journal` sidecars of those Manifest and SQLite files.
- `private-data/` at the repository root.

Other archives, such as a plain `.zip`, and renamed or exported data are not matched. Keep them
outside the repository or in `private-data/`.

Ignore rules are a safeguard, not access control. `git add --force` bypasses them, they do not
affect files already tracked, and `git clean -x` deletes ignored files.

## Synthetic fixtures

Prefer building synthetic databases in test code. If a binary fixture is necessary, get owner
approval, then add an exception for its exact path in the same PR. Never add an exception for a
directory or file type, real game data or a secret.

## Checks

The [private data test](../tests/integration/privateData.integration.test.ts) checks representative
paths with `git check-ignore` and fails if any tracked file matches an ignore rule. Run it with
`npm test -- privateData`. It also runs in `npm run validate` and PR validation.
To check one path, run `git check-ignore -v <path>`.

If private content is ever committed, stop and report it without copying the content into an
issue, PR or log. Removing the file or ignoring it does not remove it from Git history. Rotate an
exposed key immediately. See [secret scanning](DEPENDENCY_AND_SECRET_CHECKS.md#secret-scanning).
