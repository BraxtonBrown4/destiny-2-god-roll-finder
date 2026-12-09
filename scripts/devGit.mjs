import { lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const mainRef = 'refs/heads/main';
const originMainRef = 'refs/remotes/origin/main';
const repositoryUrl =
  /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)BraxtonBrown4\/destiny-2-god-roll-finder(?:\.git)?\/?$/i;
const operationMarkers = [
  'MERGE_HEAD',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD',
  'BISECT_START',
  'rebase-merge',
  'rebase-apply',
  'sequencer',
  'index.lock',
];

function exists(path) {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function canonicalPath(path) {
  try {
    return realpathSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT' || exists(path) || dirname(path) === path) throw error;
    return join(canonicalPath(dirname(path)), basename(path));
  }
}

function overlaps(first, second) {
  const includes = (parent, child) => {
    const difference = relative(parent, child);
    return difference !== '..' && !difference.startsWith(`..${sep}`) && !isAbsolute(difference);
  };
  return includes(first, second) || includes(second, first);
}

function resolvedGitPath(runGit, args, cwd) {
  return realpathSync(runGit(args, cwd).replace(/\r?\n$/, ''));
}

export function repositoryRoot(runGit) {
  return resolvedGitPath(runGit, ['rev-parse', '--show-toplevel']);
}

export function requireRepository(runGit) {
  const urls = runGit(['config', '--null', '--get-all', 'remote.origin.url']).split('\0');
  if (urls.at(-1) === '') urls.pop();
  if (urls.length !== 1 || !repositoryUrl.test(urls[0])) {
    throw new Error(
      'Run this command in a checkout with a single GitHub origin for BraxtonBrown4/destiny-2-god-roll-finder.',
    );
  }
}

export function worktrees(runGit, cwd) {
  return runGit(['worktree', 'list', '--porcelain', '-z'], cwd)
    .split('\0\0')
    .filter(Boolean)
    .map((record) => {
      const fields = new Map(
        record.split('\0').map((field) => {
          const separator = field.indexOf(' ');
          return separator < 0
            ? [field, '']
            : [field.slice(0, separator), field.slice(separator + 1)];
        }),
      );
      const path = fields.get('worktree');
      if (!path || !isAbsolute(path)) throw new Error('Git returned an invalid worktree path.');
      return {
        path,
        head: fields.get('HEAD'),
        branch: fields.get('branch'),
        locked: fields.has('locked'),
        prunable: fields.has('prunable'),
        bare: fields.has('bare'),
      };
    });
}

function checkedOutPath(runGit, worktree) {
  if (worktree.locked) throw new Error(`The worktree is locked: ${worktree.path}`);
  if (worktree.prunable || worktree.bare) {
    throw new Error(`The worktree is missing or invalid: ${worktree.path}`);
  }
  const path = realpathSync(worktree.path);
  const root = resolvedGitPath(runGit, ['rev-parse', '--show-toplevel'], path);
  const branch = runGit(['symbolic-ref', 'HEAD'], path).trim();
  if (path !== root || branch !== worktree.branch) {
    throw new Error(`The worktree registration and checkout disagree: ${worktree.path}`);
  }
  return path;
}

export function requireMainWorktree(runGit, root) {
  const candidates = worktrees(runGit, root).filter(({ branch }) => branch === mainRef);
  if (candidates.length !== 1 || checkedOutPath(runGit, candidates[0]) !== root) {
    throw new Error('Run this command from the uniquely registered worktree checked out on main.');
  }
  return root;
}

export function requireCleanWorktree(runGit, path, { includeIgnored = false } = {}) {
  const gitDir = resolvedGitPath(runGit, ['rev-parse', '--absolute-git-dir'], path);
  if (operationMarkers.some((marker) => exists(join(gitDir, marker)))) {
    throw new Error(`A Git operation is in progress in ${path}.`);
  }
  const args = [
    '--no-optional-locks',
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--ignore-submodules=none',
  ];
  if (includeIgnored) args.push('--ignored=matching');
  if (runGit(args, path)) {
    const detail = includeIgnored ? ' Move or remove ignored files too.' : '';
    throw new Error(`The worktree must be clean: ${path}.${detail}`);
  }
}

export function newWorktreePath(runGit, root, requestedPath) {
  const destination = resolve(root, requestedPath);
  if (exists(destination))
    throw new Error(`The worktree destination already exists: ${destination}`);
  const path = join(realpathSync(dirname(destination)), basename(destination));
  if (worktrees(runGit, root).some((worktree) => overlaps(path, canonicalPath(worktree.path)))) {
    throw new Error(`The destination overlaps a registered worktree: ${path}`);
  }
  return path;
}

export function requireTicketWorktree(runGit, root, branch, requestedPath, expectedHead) {
  const registered = worktrees(runGit, root);
  const candidates = registered.filter((worktree) => worktree.branch === `refs/heads/${branch}`);
  if (candidates.length !== 1) {
    throw new Error(`Expected one registered worktree for ${branch}, found ${candidates.length}.`);
  }
  const [ticket] = candidates;
  const path = checkedOutPath(runGit, ticket);
  if (requestedPath && resolve(root, requestedPath) !== path) {
    throw new Error(
      `The requested path does not match the registered worktree for ${branch}: ${path}`,
    );
  }
  if (
    overlaps(root, path) ||
    registered.some(
      (worktree) => worktree !== ticket && overlaps(path, canonicalPath(worktree.path)),
    )
  ) {
    throw new Error(`The ticket worktree overlaps another registered worktree: ${path}`);
  }
  const gitCommonDirArgs = ['rev-parse', '--path-format=absolute', '--git-common-dir'];
  if (
    resolvedGitPath(runGit, gitCommonDirArgs, path) !==
    resolvedGitPath(runGit, gitCommonDirArgs, root)
  ) {
    throw new Error(`The ticket worktree belongs to another repository: ${path}`);
  }
  const head = runGit(['rev-parse', '--verify', 'HEAD'], path).trim();
  if (ticket.head !== expectedHead || head !== expectedHead) {
    throw new Error(`The local branch ${branch} does not match the merged PR head.`);
  }
  return path;
}

export function fetchMain(runGit, root) {
  runGit(
    [
      'fetch',
      '--no-tags',
      '--no-prune',
      '--no-write-fetch-head',
      '--no-recurse-submodules',
      'origin',
      `${mainRef}:${originMainRef}`,
    ],
    root,
  );
  return runGit(['rev-parse', '--verify', originMainRef], root).trim();
}

export function requireFastForward(runGit, root, target) {
  try {
    runGit(['merge-base', '--is-ancestor', mainRef, target], root);
  } catch (error) {
    throw new Error('Local main cannot be fast-forwarded to the fetched origin/main.', {
      cause: error,
    });
  }
}

export function requireUnusedBranch(runGit, root, branch) {
  const ref = `refs/heads/${branch}`;
  runGit(['check-ref-format', ref], root);
  const localRefs = runGit(['for-each-ref', '--format=%(refname)', 'refs/heads/'], root).split(
    '\n',
  );
  if (
    localRefs.some(
      (name) => name === ref || name.startsWith(`${ref}/`) || ref.startsWith(`${name}/`),
    )
  ) {
    throw new Error(`A local branch already occupies the name ${branch}.`);
  }
  if (runGit(['ls-remote', '--heads', 'origin', ref], root).trim()) {
    throw new Error(`A remote branch already exists: ${branch}.`);
  }
}
