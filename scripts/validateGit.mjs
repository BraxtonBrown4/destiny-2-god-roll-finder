import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const BRANCH_PATTERN =
  /^(feat|fix|refactor|test|docs|chore|ci|perf|spike)\/[1-9]\d*-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SUBJECT_PATTERN =
  /^(feat|fix|build|chore|ci|docs|perf|refactor|revert|style|test)(?:\([^()\s]+\))?!?: \S(?:.*\S)?$/u;
const SUBJECT_GUIDANCE = 'Use a Conventional Commit subject, e.g. "chore(git): validate metadata".';
const USAGE = `Usage: node scripts/validateGit.mjs <branch|title|squash> <value>
       node scripts/validateGit.mjs commits <base-ref> <head-ref>`;

function git(...args) {
  try {
    return execFileSync('/usr/bin/git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new Error(
      `Git could not read the commit range. ${error.stderr?.trim() || error.message}`,
    );
  }
}

function validateSubject(subject, label) {
  if (/[\r\n\u2028\u2029]/u.test(subject) || !SUBJECT_PATTERN.test(subject)) {
    return `${label} ${JSON.stringify(subject)} is invalid. ${SUBJECT_GUIDANCE}`;
  }
}

export function validatePrTitle(title) {
  return validateSubject(title, 'PR title');
}

function validateCommits(base, head) {
  if (!base || !head) throw new Error(USAGE);
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    throw new Error(
      'Commit validation needs full Git history. Fetch with depth 0 in CI or unshallow the checkout.',
    );
  }

  const resolveCommit = (ref) =>
    git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim();
  const range = `${resolveCommit(base)}..${resolveCommit(head)}`;
  const records = git('log', '-z', '--format=%H%x00%B', range, '--');
  const fields = records.split('\0');
  fields.pop();
  const errors = [];

  for (let index = 0; index < fields.length; index += 2) {
    const [hash, message] = [fields[index], fields[index + 1]];
    const subject = message.split(/\r?\n/, 1)[0];
    const error = validateSubject(subject, `Commit ${hash.slice(0, 12)}`);
    if (error) errors.push(error);
  }
  return errors;
}

function validate([command, ...args]) {
  if (command === 'commits' && args.length === 2) return validateCommits(...args);
  if (args.length !== 1) throw new Error(USAGE);

  const [value] = args;
  switch (command) {
    case 'branch':
      if (value === value.trim() && BRANCH_PATTERN.test(value)) return [];
      return [
        `Branch ${JSON.stringify(value)} is invalid. Use <type>/<issue-number>-<kebab-description>, e.g. chore/11-git-validation. Allowed types: feat, fix, refactor, test, docs, chore, ci, perf, spike.`,
      ];
    case 'title':
    case 'squash': {
      const error =
        command === 'title' ? validatePrTitle(value) : validateSubject(value, 'Squash subject');
      return error ? [error] : [];
    }
    default:
      throw new Error(USAGE);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const errors = validate(process.argv.slice(2));
    if (errors.length) {
      process.stderr.write(`${errors.join('\n')}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write('Git validation passed.\n');
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
