import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = 'BraxtonBrown4/destiny-2-god-roll-finder';
const origin = `https://github.com/${repository}.git`;
const ticketBranch = 'chore/80-dev-worktrees';
const cli = fileURLToPath(new URL('./devWorkflow.mjs', import.meta.url));
const mock = readFileSync(new URL('./fixtures/dev-workflow/mock-gh.cjs', import.meta.url), 'utf8');
const options = [
  { id: 'opt_pending_3', name: 'Backlog' },
  { id: 'opt_go_7', name: 'Ready' },
  { id: 'opt_active_2', name: 'In progress' },
  { id: 'opt_hold_5', name: 'Blocked' },
  { id: 'opt_done_6', name: 'Done' },
];

function git(cwd, env, ...args) {
  const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

function initialState(worktreePath, status = 'Ready') {
  const projectId = 'PVT_fixture_9';
  const repositoryId = 'R_fixture_11';
  const issueId = 'I_fixture_7';
  const fieldId = 'PVTSSF_fixture_38';
  return {
    worktreePath,
    graphql: {
      viewer: { login: 'BraxtonBrown4' },
      user: {
        login: 'BraxtonBrown4',
        projectV2: {
          id: projectId,
          number: 9,
          closed: false,
          viewerCanUpdate: true,
          fields: {
            nodes: [
              {
                __typename: 'ProjectV2SingleSelectField',
                id: fieldId,
                name: 'Status',
                options,
              },
            ],
            pageInfo: { hasNextPage: false },
          },
        },
      },
      repository: {
        id: repositoryId,
        nameWithOwner: repository,
        issue: {
          id: issueId,
          number: 80,
          state: 'OPEN',
          url: `https://github.com/${repository}/issues/80`,
          assignees: {
            nodes: [{ login: 'BraxtonBrown4' }],
            pageInfo: { hasNextPage: false },
          },
          projectItems: {
            nodes: [
              {
                id: 'PVTI_fixture_42',
                isArchived: false,
                type: 'ISSUE',
                project: { id: projectId },
                content: { __typename: 'Issue', id: issueId, repository: { id: repositoryId } },
                fieldValueByName: {
                  name: status,
                  optionId: options.find(({ name }) => status === name).id,
                  field: { id: fieldId },
                },
              },
            ],
            pageInfo: { hasNextPage: false },
          },
        },
      },
    },
  };
}

function fixture(t) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'dev-workflow-test-')));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const remote = join(directory, 'origin.git');
  const maintainer = join(directory, 'maintainer');
  const root = join(directory, 'primary checkout');
  const worktree = join(directory, 'ticket worktree');
  const bin = join(directory, 'bin');
  const statePath = join(directory, 'project.json');
  const logPath = join(directory, 'gh.ndjson');
  const env = {
    ...process.env,
    PATH: [bin, process.env.PATH].join(delimiter),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    DEV_WORKFLOW_MOCK_STATE: statePath,
    DEV_WORKFLOW_MOCK_LOG: logPath,
  };
  for (const variable of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) {
    delete env[variable];
  }
  mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), mock, { mode: 0o755 });
  writeFileSync(logPath, '');
  const setState = (state) => writeFileSync(statePath, JSON.stringify(state));
  const state = () => JSON.parse(readFileSync(statePath, 'utf8'));
  const calls = () =>
    readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  setState(initialState(worktree));
  git(directory, env, 'init', '--bare', '--initial-branch=main', remote);
  git(directory, env, 'clone', pathToFileURL(remote).href, maintainer);
  const commitAsFixture = (repo) => {
    git(repo, env, 'config', 'user.name', 'Fixture Author');
    git(repo, env, 'config', 'user.email', 'fixture@example.invalid');
    git(repo, env, 'config', 'commit.gpgsign', 'false');
  };
  commitAsFixture(maintainer);
  writeFileSync(join(maintainer, '.gitignore'), '.env.local\n');
  writeFileSync(join(maintainer, 'README.md'), 'Disposable workflow fixture\n');
  git(maintainer, env, 'add', '.gitignore', 'README.md');
  git(maintainer, env, 'commit', '-m', 'fixture base');
  git(maintainer, env, 'push', 'origin', 'main');
  git(directory, env, 'clone', pathToFileURL(remote).href, root);
  commitAsFixture(root);
  git(root, env, 'remote', 'set-url', 'origin', origin);
  git(root, env, 'config', `url.${pathToFileURL(remote).href}.insteadOf`, origin);
  const command = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    return { ...result, output: result.stdout + result.stderr };
  };
  const gitAt = (cwd, ...args) => git(cwd, env, ...args);
  const head = (cwd) => gitAt(cwd, 'rev-parse', 'HEAD');
  const branchExists = () => Boolean(gitAt(root, 'branch', '--list', ticketBranch));
  const advanceMain = () => {
    writeFileSync(join(maintainer, 'upstream.txt'), 'New commit on remote main\n');
    gitAt(maintainer, 'add', 'upstream.txt');
    gitAt(maintainer, 'commit', '-m', 'advance remote main');
    gitAt(maintainer, 'push', 'origin', 'main');
    return head(maintainer);
  };
  const start = () => command('start', '80', ticketBranch, worktree);
  const finish = () => command('finish', '83', ticketBranch, worktree, '--confirm-inactive');
  return {
    directory,
    root,
    worktree,
    maintainer,
    state,
    setState,
    calls,
    command,
    gitAt,
    head,
    branchExists,
    advanceMain,
    start,
    finish,
  };
}

function succeeded(result) {
  assert.equal(result.status, 0, result.output);
}

function refused(result, reason) {
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, reason);
}

function statusOf(state) {
  return state.graphql.repository.issue.projectItems.nodes[0].fieldValueByName.name;
}

function edits(calls) {
  return calls.filter(({ args }) => args[0] === 'project' && args[1] === 'item-edit');
}

function mergedFixture(t) {
  const f = fixture(t);
  const { root, worktree, maintainer, gitAt, head } = f;
  const originalMain = head(root);
  gitAt(root, 'worktree', 'add', '-b', ticketBranch, worktree, 'origin/main');
  writeFileSync(join(worktree, 'implementation.txt'), 'Two commits on one ticket\n');
  gitAt(worktree, 'add', 'implementation.txt');
  gitAt(worktree, 'commit', '-m', 'implement ticket');
  writeFileSync(join(worktree, 'verification.txt'), 'Ticket verification\n');
  gitAt(worktree, 'add', 'verification.txt');
  gitAt(worktree, 'commit', '-m', 'verify ticket');
  const ticketTip = head(worktree);
  gitAt(worktree, 'push', 'origin', ticketBranch);
  f.advanceMain();
  gitAt(maintainer, 'fetch', 'origin');
  gitAt(maintainer, 'merge', '--squash', `origin/${ticketBranch}`);
  gitAt(maintainer, 'commit', '-m', 'squash completed ticket');
  const mergeCommit = head(maintainer);
  gitAt(maintainer, 'push', 'origin', 'main');
  gitAt(maintainer, 'push', 'origin', '--delete', ticketBranch);
  const state = f.state();
  state.pullRequest = {
    number: 83,
    merged: true,
    state: 'closed',
    merged_at: '2026-12-09T17:00:00Z',
    merge_commit_sha: mergeCommit,
    head: { ref: ticketBranch, sha: ticketTip, repo: { full_name: repository } },
    base: { ref: 'main', repo: { full_name: repository } },
  };
  f.setState(state);
  return { ...f, originalMain, ticketTip, mergeCommit };
}

test('start creates a locked worktree from fresh origin/main before updating the project', (t) => {
  const f = fixture(t);
  const originalMain = f.head(f.root);
  const latestMain = f.advanceMain();
  f.setState({ ...f.state(), requireWorktree: true });
  succeeded(f.start());
  assert.equal(f.head(f.root), originalMain);
  assert.equal(f.head(f.worktree), latestMain);
  assert.equal(f.gitAt(f.worktree, 'branch', '--show-current'), ticketBranch);
  assert.match(f.gitAt(f.root, 'worktree', 'list', '--porcelain'), /\nlocked(?: |\n)/);
  assert.equal(statusOf(f.state()), 'In progress');
  assert.equal(edits(f.calls()).length, 1);
  assert.equal(edits(f.calls())[0].worktreeExists, true);
  assert.equal(f.calls()[0].worktreeExists, false);
});

test('start refuses existing directories, local branches, and remote branches', (t) => {
  const f = fixture(t);
  mkdirSync(f.worktree);
  refused(f.start(), /destination already exists/);
  assert.equal(f.branchExists(), false);
  assert.equal(existsSync(f.worktree), true);
  rmSync(f.worktree, { recursive: true });
  f.gitAt(f.root, 'branch', ticketBranch);
  refused(f.start(), /local branch already occupies/);
  assert.equal(f.branchExists(), true);
  assert.equal(existsSync(f.worktree), false);
  f.gitAt(f.root, 'push', 'origin', ticketBranch);
  f.gitAt(f.root, 'branch', '-d', ticketBranch);
  refused(f.start(), /remote branch already exists/);
  assert.equal(f.branchExists(), false);
  assert.equal(existsSync(f.worktree), false);
  assert.equal(edits(f.calls()).length, 0);
  assert.equal(statusOf(f.state()), 'Ready');
});

test('start refuses a non-Ready issue and preserves a worktree when the status write fails', (t) => {
  const f = fixture(t);
  f.setState(initialState(f.worktree, 'Blocked'));
  refused(f.start(), /cannot move from "Blocked" to "In progress"/);
  assert.equal(f.branchExists(), false);
  assert.equal(existsSync(f.worktree), false);
  assert.equal(edits(f.calls()).length, 0);

  f.setState({ ...initialState(f.worktree), failEdit: true });
  const result = f.start();
  refused(result, /project status update could not be verified/);
  assert.ok(result.output.includes(f.worktree), result.output);
  assert.equal(f.branchExists(), true);
  assert.equal(existsSync(f.worktree), true);
  assert.equal(edits(f.calls()).length, 1);
  assert.equal(statusOf(f.state()), 'Ready');
});

test('status resolves opaque project field and option IDs and verifies authorized Ready and Blocked edits', (t) => {
  const f = fixture(t);
  f.setState(initialState(f.worktree, 'Blocked'));
  succeeded(f.command('status', '80', 'Ready'));
  assert.equal(statusOf(f.state()), 'Ready');
  succeeded(f.command('status', '80', 'Blocked'));
  assert.equal(statusOf(f.state()), 'Blocked');
  assert.equal(edits(f.calls()).length, 2);
  assert.ok(edits(f.calls())[0].args.includes('opt_go_7'));
  assert.ok(edits(f.calls())[1].args.includes('opt_hold_5'));
  assert.equal(f.branchExists(), false);
  assert.equal(existsSync(f.worktree), false);
});

test('status refuses invalid targets, unassigned and closed issues, and missing or ambiguous items', (t) => {
  const f = fixture(t);
  const state = initialState(f.worktree);
  const issue = state.graphql.repository.issue;
  const item = issue.projectItems.nodes[0];

  refused(f.command('status', '80', 'Done'), /accepts only Ready or Blocked/);
  issue.assignees.nodes = [{ login: 'another-developer' }];
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /must be assigned to the authenticated account/);

  issue.assignees.nodes = [{ login: 'BraxtonBrown4' }];
  issue.state = 'CLOSED';
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /must be open/);

  issue.state = 'OPEN';
  issue.projectItems.nodes = [];
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /exactly one item.*found 0/);

  issue.projectItems.nodes = [item, { ...item, id: 'another-item' }];
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /exactly one item.*found 2/);

  issue.projectItems.nodes = [
    {
      ...item,
      content: { ...item.content, repository: { id: 'another-repository' } },
    },
  ];
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /reference the verified issue/);

  issue.projectItems.nodes = [item];
  issue.projectItems.pageInfo.hasNextPage = true;
  f.setState(state);
  refused(f.command('status', '80', 'Blocked'), /issue project items.*incomplete data/);
  assert.equal(edits(f.calls()).length, 0);
});

test('status refuses authentication failure and reports when the edit does not persist', (t) => {
  const f = fixture(t);
  f.setState({ ...f.state(), failLookup: true });
  refused(f.command('status', '80', 'Blocked'), /requires authentication/);
  assert.equal(edits(f.calls()).length, 0);
  f.setState({ ...initialState(f.worktree), ignoreEdit: true });
  refused(f.command('status', '80', 'Blocked'), /Could not verify "Blocked"/);
  assert.equal(edits(f.calls()).length, 1);
  assert.equal(statusOf(f.state()), 'Ready');
});

test('finish verifies a real squash, fast-forwards clean main, and leaves another worktree untouched', (t) => {
  const f = mergedFixture(t);
  const other = join(f.directory, 'other worktree');
  f.gitAt(f.root, 'worktree', 'add', '-b', 'chore/81-other', other, 'main');
  writeFileSync(join(other, 'in-progress.txt'), 'Keep this unrelated work\n');

  assert.notEqual(f.mergeCommit, f.ticketTip);
  succeeded(f.finish());
  assert.equal(f.head(f.root), f.mergeCommit);
  assert.equal(f.branchExists(), false);
  assert.equal(existsSync(f.worktree), false);
  assert.equal(f.head(other), f.originalMain);
  assert.equal(readFileSync(join(other, 'in-progress.txt'), 'utf8'), 'Keep this unrelated work\n');
  assert.equal(f.gitAt(other, 'branch', '--show-current'), 'chore/81-other');
  assert.equal(edits(f.calls()).length, 0);
});

test('finish refuses missing confirmation, another path, locked, untracked, and ignored work', (t) => {
  const f = mergedFixture(t);
  const assertPreserved = () => {
    assert.equal(f.head(f.root), f.originalMain);
    assert.equal(f.head(f.worktree), f.ticketTip);
    assert.equal(f.branchExists(), true);
  };
  refused(
    f.command('finish', '83', ticketBranch, f.worktree),
    /requires explicit --confirm-inactive/,
  );
  refused(
    f.command('finish', '83', ticketBranch, f.root, '--confirm-inactive'),
    /requested path does not match/,
  );
  f.gitAt(f.root, 'worktree', 'lock', '--reason', 'simulated active session', f.worktree);
  refused(f.finish(), /worktree is locked/);
  assertPreserved();
  f.gitAt(f.root, 'worktree', 'unlock', f.worktree);
  for (const file of ['untracked.txt', '.env.local']) {
    writeFileSync(join(f.worktree, file), 'Preserve this file\n');
    refused(f.finish(), /worktree must be clean/);
    assertPreserved();
    assert.equal(readFileSync(join(f.worktree, file), 'utf8'), 'Preserve this file\n');
    unlinkSync(join(f.worktree, file));
  }
});

test('finish refuses closed-only and fork PRs, unreachable squash and unexpected local commits', (t) => {
  const f = mergedFixture(t);
  const state = f.state();
  const originalPR = state.pullRequest;
  const fork = { ...originalPR.head, repo: { full_name: 'fork/other' } };
  const staging = { ...originalPR.base, ref: 'staging' };
  for (const [pullRequest, reason] of [
    [{ ...originalPR, merged: false }, /must be verified as merged/],
    [{ ...originalPR, head: fork }, /same-repository branch into main/],
    [{ ...originalPR, base: staging }, /same-repository branch into main/],
    [{ ...originalPR, merge_commit_sha: f.ticketTip }, /squash commit must be reachable/],
  ]) {
    f.setState({ ...state, pullRequest });
    refused(f.finish(), reason);
    assert.equal(f.head(f.root), f.originalMain);
    assert.equal(f.head(f.worktree), f.ticketTip);
    assert.equal(f.branchExists(), true);
  }
  f.setState(state);
  f.gitAt(f.worktree, 'commit', '--allow-empty', '-m', 'unexpected local commit');
  const unexpectedCommit = f.head(f.worktree);
  refused(f.finish(), /does not match the merged PR head/);
  assert.equal(f.head(f.worktree), unexpectedCommit);
  assert.equal(f.head(f.root), f.originalMain);
  assert.equal(f.branchExists(), true);
});

test('finish preserves the ticket worktree when main is dirty or cannot fast-forward', (t) => {
  const f = mergedFixture(t);
  const uncommitted = join(f.root, 'local-only.txt');
  writeFileSync(uncommitted, 'Keep this main work\n');
  refused(f.finish(), /worktree must be clean/);
  assert.equal(readFileSync(uncommitted, 'utf8'), 'Keep this main work\n');
  assert.equal(f.head(f.root), f.originalMain);
  unlinkSync(uncommitted);
  f.gitAt(f.root, 'commit', '--allow-empty', '-m', 'diverge local main');
  const divergedMain = f.head(f.root);
  refused(f.finish(), /main cannot be fast-forwarded/);
  assert.equal(f.head(f.root), divergedMain);
  assert.equal(f.head(f.worktree), f.ticketTip);
  assert.equal(f.branchExists(), true);
});
