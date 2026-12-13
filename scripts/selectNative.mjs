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

// Only developer ticket helpers and the documentation checker have no native role.
const tooling = new Set([
  'scripts/checkDocumentation.mjs',
  'scripts/checkDocumentation.test.mjs',
  'scripts/devGit.mjs',
  'scripts/devProject.mjs',
  'scripts/devWorkflow.mjs',
  'scripts/devWorkflow.test.mjs',
  'scripts/fixtures/dev-workflow/mock-gh.cjs',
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
const docsOnly = files.every(
  (name) => documentation.has(name) || (name.startsWith('docs/') && name.endsWith('.md')),
);
const toolingOnly = files.every((name) => tooling.has(name));
const skip = files.length > 0 && (docsOnly || toolingOnly);
process.stdout.write(`native=${!skip}\n`);
