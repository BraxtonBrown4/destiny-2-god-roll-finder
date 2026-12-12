import { execFileSync } from 'node:child_process';

const documentation = new Set([
  'README.md',
  'CHANGELOG.md',
  'AGENTS.md',
  'TESTING.md',
  'MVP.md',
  'ARCHITECTURE.md',
  'CODING_STANDARDS.md',
]);

// Use both sides of renames and include deletions. A failed diff must stop the job.
const [base, head] = process.argv.slice(2);
const files = execFileSync(
  '/usr/bin/git',
  ['diff', '--no-renames', '--name-only', '-z', '--end-of-options', `${base}...${head}`, '--'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);
const docsOnly =
  files.length > 0 &&
  files.every(
    (name) => documentation.has(name) || (name.startsWith('docs/') && name.endsWith('.md')),
  );
process.stdout.write(`native=${!docsOnly}\n`);
