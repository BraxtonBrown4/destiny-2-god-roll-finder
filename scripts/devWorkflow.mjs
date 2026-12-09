import { spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  fetchMain,
  newWorktreePath,
  repositoryRoot,
  requireCleanWorktree,
  requireFastForward,
  requireMainWorktree,
  requireRepository,
  requireTicketWorktree,
  requireUnusedBranch,
  worktrees,
} from './devGit.mjs';
import {
  readProjectIssue,
  repository,
  requireProjectTransition,
  updateProjectStatus,
} from './devProject.mjs';

const usage = [
  'npm run dev:start -- <issue-number> <branch> <worktree-path>',
  'npm run dev:finish -- <pr-number> <branch> <worktree-path> --confirm-inactive',
  'npm run dev:status -- <issue-number> <Ready|Blocked>',
].join('\n');
const branchPattern =
  /^(feat|fix|refactor|test|docs|chore|ci|perf|spike)\/([1-9]\d*)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const shaPattern = /^[a-f0-9]{40}$/;

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GH_PROMPT_DISABLED: '1',
      GH_HOST: 'github.com',
    },
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) {
    throw new Error(`${command} ${args[0]} could not run: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args[0]} failed: ${result.stderr.trim() || `exit ${result.status}`}`,
    );
  }
  return result.stdout;
}

function runGit(args, cwd) {
  return run('git', args, cwd);
}

function runGh(args) {
  const output = run('gh', args);
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`GitHub CLI returned invalid JSON for gh ${args[0]}.`);
  }
}

function parseNumber(input, label) {
  const number = Number(input);
  if (!/^[1-9]\d*$/.test(input) || !Number.isSafeInteger(number)) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return number;
}

function requireBranch(branch, issueNumber) {
  const match = branchPattern.exec(branch);
  if (!match || (issueNumber !== undefined && Number(match[2]) !== issueNumber)) {
    throw new Error('Use a ticket branch named <type>/<issue-number>-<short-kebab-description>.');
  }
}

function withRepositoryLock(root, action) {
  const common = realpathSync(
    runGit(['rev-parse', '--path-format=absolute', '--git-common-dir'], root).trim(),
  );
  const lock = join(common, 'dev-workflow.lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(`Another dev workflow command may be running. Inspect the lock at ${lock}.`);
    }
    throw error;
  }
  try {
    action();
  } finally {
    rmdirSync(lock);
  }
}

function start(root, issueNumber, branch, requestedPath) {
  requireBranch(branch, issueNumber);
  requireMainWorktree(runGit, root);
  requireCleanWorktree(runGit, root);
  const path = newWorktreePath(runGit, root, requestedPath);
  const issue = readProjectIssue(runGh, issueNumber);
  requireProjectTransition(issue, 'In progress', { starting: true });

  const base = fetchMain(runGit, root);
  requireUnusedBranch(runGit, root, branch);
  if (newWorktreePath(runGit, root, requestedPath) !== path) {
    throw new Error('The worktree destination changed during setup.');
  }
  runGit(
    [
      'worktree',
      'add',
      '--lock',
      '--reason',
      'Active ticket worktree',
      '-b',
      branch,
      '--',
      path,
      base,
    ],
    root,
  );
  try {
    updateProjectStatus(runGh, issue, 'In progress', { starting: true });
  } catch (error) {
    throw new Error(
      `Worktree created at ${path}. The project status update could not be verified. Check GitHub before retrying. ${error.message}`,
    );
  }
  process.stdout.write(
    `Created ${branch} at ${path} from origin/main (${base}). Project status verified: In progress.\n`,
  );
}

function mergedPullRequest(number, branch) {
  const pull = runGh(['api', '--hostname', 'github.com', `repos/${repository}/pulls/${number}`]);
  const sameRepository = (name) =>
    typeof name === 'string' && name.toLowerCase() === repository.toLowerCase();
  if (
    pull?.number !== number ||
    pull.state !== 'closed' ||
    pull.merged !== true ||
    !pull.merged_at
  ) {
    throw new Error(`PR #${number} must be verified as merged on GitHub.`);
  }
  if (
    pull.base?.ref !== 'main' ||
    pull.head?.ref !== branch ||
    !sameRepository(pull.base?.repo?.full_name) ||
    !sameRepository(pull.head?.repo?.full_name)
  ) {
    throw new Error(`PR #${number} must merge the selected same-repository branch into main.`);
  }
  if (!shaPattern.test(pull.head.sha) || !shaPattern.test(pull.merge_commit_sha)) {
    throw new Error(`PR #${number} has missing or invalid commit IDs.`);
  }
  return { head: pull.head.sha, squash: pull.merge_commit_sha };
}

function requireReachableSquash(root, squash, fetchedMain) {
  try {
    runGit(['merge-base', '--is-ancestor', squash, fetchedMain], root);
  } catch {
    throw new Error(
      'The recorded squash commit must be reachable from freshly fetched origin/main.',
    );
  }
  const parents = runGit(['rev-list', '--parents', '-n', '1', squash], root).trim().split(' ');
  if (parents.length !== 2) {
    throw new Error('The recorded squash commit must have exactly one parent.');
  }
}

function finish(root, number, branch, requestedPath) {
  requireBranch(branch);
  requireMainWorktree(runGit, root);
  requireCleanWorktree(runGit, root);

  const { head, squash } = mergedPullRequest(number, branch);
  const target = requireTicketWorktree(runGit, root, branch, requestedPath, head);
  requireCleanWorktree(runGit, target, { includeIgnored: true });

  const fetchedMain = fetchMain(runGit, root);
  requireReachableSquash(root, squash, fetchedMain);
  requireFastForward(runGit, root, fetchedMain);
  requireMainWorktree(runGit, root);
  requireCleanWorktree(runGit, root);
  runGit(['merge', '--ff-only', '--no-overwrite-ignore', fetchedMain], root);
  if (runGit(['rev-parse', 'HEAD'], root).trim() !== fetchedMain) {
    throw new Error('Local main did not finish at the verified origin/main commit.');
  }

  const verifiedTarget = requireTicketWorktree(runGit, root, branch, target, head);
  requireCleanWorktree(runGit, verifiedTarget, { includeIgnored: true });
  runGit(['worktree', 'remove', '--', verifiedTarget], root);

  const branchRef = `refs/heads/${branch}`;
  try {
    if (worktrees(runGit).some((entry) => entry.branch === branchRef)) {
      throw new Error('The branch is checked out in a worktree.');
    }
    // A squash merge preserves the work without making the PR head an ancestor of main.
    runGit(['update-ref', '-d', branchRef, head], root);
  } catch (error) {
    throw new Error(
      `Removed worktree ${verifiedTarget}. Branch deletion was stopped. ${error.message}`,
    );
  }
  const branchConfig = `branch.${branch}`;
  const configKeys = runGit(['config', '--local', '--name-only', '--list'], root).split('\n');
  if (configKeys.some((key) => key.startsWith(`${branchConfig}.`))) {
    runGit(['config', '--local', '--remove-section', branchConfig], root);
  }
  process.stdout.write(
    `Verified merged PR #${number}. Removed ${verifiedTarget} and local branch ${branch}. main is at ${fetchedMain}.\n`,
  );
}

function changeStatus(issueNumber, target) {
  if (target !== 'Ready' && target !== 'Blocked') {
    throw new Error('dev:status accepts only Ready or Blocked.');
  }
  const current = readProjectIssue(runGh, issueNumber);
  const updated = updateProjectStatus(runGh, current, target);
  process.stdout.write(`Project status for issue #${issueNumber} verified: ${updated.status}.\n`);
}

function main([command, ...args]) {
  if (command === '--help' || (args.length === 1 && args[0] === '--help')) {
    process.stdout.write(`${usage}\n`);
    return;
  }
  if (
    ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_NAMESPACE'].some(
      (name) => process.env[name] !== undefined,
    )
  ) {
    throw new Error('Unset environment variables that override Git repository or worktree paths.');
  }
  const root = repositoryRoot(runGit);
  requireRepository(runGit);
  const [number, value, path, confirmation] = args;
  if (command === 'start' && args.length === 3) {
    withRepositoryLock(root, () => start(root, parseNumber(number, 'Issue number'), value, path));
  } else if (command === 'finish' && args.length === 4 && confirmation === '--confirm-inactive') {
    withRepositoryLock(root, () => finish(root, parseNumber(number, 'PR number'), value, path));
  } else if (command === 'status' && args.length === 2) {
    withRepositoryLock(root, () => changeStatus(parseNumber(number, 'Issue number'), value));
  } else {
    throw new Error(`Invalid arguments. Finish requires explicit --confirm-inactive.\n${usage}`);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`Development workflow: ${error.message}\n`);
  process.exitCode = 1;
}
