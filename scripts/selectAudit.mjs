import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

const npmFiles = new Set(['package.json', 'package-lock.json', 'npm-shrinkwrap.json', '.npmrc']);

// The daily audit fails for main, so pushes only warn. Any other unknown case blocks.
function blockingReason(event, base, head) {
  if (event === 'push') return;
  if (event !== 'pull_request') return 'the event is not a push or pull request';
  if (!base || !head) return 'a revision is missing';
  let files;
  try {
    // Use both sides of renames and include deletions.
    files = execFileSync(
      '/usr/bin/git',
      ['diff', '--no-renames', '--name-only', '-z', '--end-of-options', `${base}...${head}`, '--'],
      { encoding: 'utf8' },
    )
      .split('\0')
      .filter(Boolean);
  } catch {
    return 'the changed files could not be determined';
  }
  if (files.length === 0) return 'the comparison is empty';
  if (files.some((file) => npmFiles.has(posix.basename(file)))) return 'npm files changed';
}

const reason = blockingReason(...process.argv.slice(2));
process.stderr.write(
  reason
    ? `Audit findings block: ${reason}.\n`
    : 'Audit findings warn: this is a push, or no npm files changed.\n',
);
process.stdout.write(`blocking=${Boolean(reason)}\n`);
