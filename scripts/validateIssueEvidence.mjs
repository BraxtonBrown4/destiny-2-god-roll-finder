import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const REPOSITORY = /^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i;
const ISSUE_NUMBER = /^[1-9]\d*$/;
const CRITERION = /^AC-[1-9]\d*$/;
const LINK = /^(Refs|Closes) #([1-9]\d*)$/i;
const CLOSING_REFERENCE =
  /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)(?:\s*:\s*|\s+)(?:<|\[[^\]\n]*\]\()?\s*(?:https?:\/\/[^\s<>]+\/issues\/|[\w.-]+\/[\w.-]+#|#)\d+/i;
const EVIDENCE_HEADER = ['Issue', 'AC', 'Test or manual evidence', 'Result'];
const EVIDENCE_PLACEHOLDER = /^(?:n\/?a|none|tbd|todo|pending)$/i;

function markdownLines(body) {
  if (typeof body !== 'string') throw new Error('Expected a Markdown body.');
  let fence;
  return body
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .split(/\r?\n/)
    .filter((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (
          marker &&
          marker[1][0] === fence[0] &&
          marker[1].length >= fence.length &&
          !marker[2].trim()
        ) {
          fence = undefined;
        }
        return false;
      }
      if (marker) {
        fence = marker[1];
        return false;
      }
      return !/^ {4}|^\t/.test(line);
    });
}

function sectionRange(lines, name) {
  const matches = lines.flatMap((line, index) => (line.trimEnd() === `## ${name}` ? [index] : []));
  if (matches.length !== 1) throw new Error(`Expected one ## ${name} section.`);
  const start = matches[0] + 1;
  const nextHeading = lines.findIndex(
    (line, index) => index >= start && /^ {0,3}#{1,2}(?:\s|$)/.test(line),
  );
  return [start, nextHeading === -1 ? lines.length : nextHeading];
}

function section(lines, name, { preserveBlankLines = false } = {}) {
  const contents = lines.slice(...sectionRange(lines, name)).map((line) => line.trim());
  return preserveBlankLines ? contents.join('\n').trim().split('\n') : contents.filter(Boolean);
}

function readCriteria(issue) {
  const criteria = new Map();
  for (const line of section(markdownLines(issue.body), 'Acceptance criteria')) {
    const match = /^[-*+] \[[ xX]\] (AC-[1-9]\d*):\s*(\S.*)$/u.exec(line);
    if (!match || criteria.has(match[1])) {
      throw new Error(
        `Issue #${issue.number} requires unique, numbered, nonempty AC checklist items.`,
      );
    }
    criteria.set(match[1], match[2]);
  }
  if (!criteria.size) throw new Error(`Issue #${issue.number} has no acceptance criteria.`);
  return criteria;
}

export function issueCriteriaFingerprint(issue) {
  const criteria = [...readCriteria(issue)].sort(([left], [right]) =>
    left.localeCompare(right, 'en'),
  );
  return createHash('sha256').update(JSON.stringify(criteria)).digest('hex');
}

function readLinks(lines) {
  const links = new Map();
  const [start, end] = sectionRange(lines, 'Linked issue');
  for (const line of lines.slice(start, end)) {
    if (!line.trim()) continue;
    const match = LINK.exec(line.trim());
    if (!match || links.has(match[2]) || !Number.isSafeInteger(Number(match[2]))) {
      throw new Error('List each linked issue once as Refs #N or Closes #N on its own line.');
    }
    links.set(match[2], match[1].toLowerCase());
  }
  if (!links.size) throw new Error('Link at least one open issue.');
  const outsideSections = [lines.slice(0, start), lines.slice(end)];
  if (outsideSections.some((outside) => CLOSING_REFERENCE.test(outside.join('\n')))) {
    throw new Error('Place every closing reference in the Linked issue section using Closes #N.');
  }
  return links;
}

export function linkedIssueNumbers(body) {
  return [...readLinks(markdownLines(body)).keys()].map(Number);
}

function readFingerprints(lines, links) {
  const fingerprints = new Map();
  for (const line of section(lines, 'Acceptance criteria revisions')) {
    const match = /^- #([1-9]\d*): ([a-f0-9]{64})$/.exec(line);
    if (!match || !links.has(match[1]) || fingerprints.has(match[1])) {
      throw new Error('List each linked issue once with its current AC fingerprint.');
    }
    fingerprints.set(match[1], match[2]);
  }
  if (fingerprints.size !== links.size) {
    throw new Error('Include the AC fingerprint for every linked issue.');
  }
  return fingerprints;
}

function tableCells(line) {
  if (!line.startsWith('|') || !line.endsWith('|')) return [];
  return line
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

function readEvidence(lines, links) {
  const [header = '', separator = '', ...rows] = section(lines, 'Acceptance criteria evidence', {
    preserveBlankLines: true,
  });
  const columns = tableCells(header);
  const divider = tableCells(separator);
  if (
    columns.length !== EVIDENCE_HEADER.length ||
    columns.some((column, index) => column !== EVIDENCE_HEADER[index]) ||
    divider.length !== EVIDENCE_HEADER.length ||
    divider.some((cell) => !/^:?-{3,}:?$/.test(cell)) ||
    !rows.length
  ) {
    throw new Error('Use the PR template evidence table with at least one row.');
  }
  const evidence = new Map([...links.keys()].map((issue) => [issue, new Set()]));
  for (const row of rows) {
    const cells = tableCells(row);
    const [issue, criterion, proof, result] = cells;
    const mapped = evidence.get(issue?.slice(1));
    if (
      cells.length !== EVIDENCE_HEADER.length ||
      !issue.startsWith('#') ||
      !mapped ||
      !CRITERION.test(criterion) ||
      mapped.has(criterion) ||
      !/[^\s`*_~:—–-]/u.test(proof) ||
      EVIDENCE_PLACEHOLDER.test(proof.replace(/[`*_~]/g, '').trim()) ||
      !/^(pass|verified)$/i.test(result)
    ) {
      throw new Error(
        'Evidence rows require a linked #N, a unique AC-N, evidence, and Pass or Verified.',
      );
    }
    mapped.add(criterion);
  }
  return evidence;
}

function readRemaining(lines, links) {
  const remaining = new Map();
  const interim = [...links.values()].includes('refs');
  if (!interim && !lines.some((line) => line.trimEnd() === '## Remaining acceptance criteria')) {
    return remaining;
  }

  for (const line of section(lines, 'Remaining acceptance criteria')) {
    const match = /^- #([1-9]\d*): (none|AC-[1-9]\d*(?:, AC-[1-9]\d*)*)$/.exec(line);
    if (!match || links.get(match[1]) !== 'refs' || remaining.has(match[1])) {
      throw new Error('List remaining AC for each Refs issue as - #N: AC-1, AC-2 or - #N: none.');
    }
    const ids = match[2] === 'none' ? [] : match[2].split(', ');
    if (new Set(ids).size !== ids.length)
      throw new Error(`Issue #${match[1]} repeats a remaining AC.`);
    remaining.set(match[1], ids);
  }
  return remaining;
}

/** Check declared metadata against the actual current issues. Evidence truth requires review. */
export async function validateIssueEvidence({
  body,
  repository,
  loadIssue,
  requireRevisions = false,
}) {
  if (typeof repository !== 'string' || !REPOSITORY.test(repository)) {
    throw new Error('Expected a GitHub repository in owner/repo format.');
  }

  const lines = markdownLines(body);
  const links = readLinks(lines);
  const evidence = readEvidence(lines, links);
  const fingerprints = requireRevisions ? readFingerprints(lines, links) : undefined;
  const remaining = readRemaining(lines, links);
  const issueRepository = `https://api.github.com/repos/${repository.toLowerCase()}`;

  for (const [number, mode] of links) {
    const issue = await loadIssue(Number(number));
    if (
      issue?.number !== Number(number) ||
      issue.repository_url?.toLowerCase() !== issueRepository ||
      issue.state !== 'open' ||
      Object.hasOwn(issue, 'pull_request')
    ) {
      throw new Error(`#${number} must resolve to an open issue in ${repository}.`);
    }

    const criteria = readCriteria(issue);
    if (fingerprints && fingerprints.get(number) !== issueCriteriaFingerprint(issue)) {
      throw new Error(
        `Issue #${number} acceptance criteria changed. Review the evidence and update the fingerprint.`,
      );
    }
    const mapped = evidence.get(number);
    if (!mapped.size || [...mapped].some((criterion) => !criteria.has(criterion))) {
      throw new Error(`Issue #${number} requires evidence for known AC in the PR's scope.`);
    }
    const missing = [...criteria.keys()].filter((criterion) => !mapped.has(criterion));
    if (mode === 'closes' && missing.length) {
      throw new Error(`Closing #${number} requires evidence for ${missing.join(', ')}.`);
    }
    if (mode === 'refs') {
      const declared = remaining.get(number);
      if (
        !declared ||
        declared.length !== missing.length ||
        missing.some((id) => !declared.includes(id))
      ) {
        throw new Error(
          `Refs #${number} must declare the exact remaining AC: ${missing.join(', ') || 'none'}.`,
        );
      }
    }
  }
}

/** Build a read-only lookup that never takes a request destination from PR text. */
export function githubIssueLoader(repository, token, fetchIssue = fetch) {
  if (typeof repository !== 'string' || !REPOSITORY.test(repository)) {
    throw new Error('Expected GITHUB_REPOSITORY in owner/repo format.');
  }
  if (!token?.trim()) throw new Error('Set GITHUB_TOKEN to a token with Issues read access.');

  return async (number) => {
    if (!ISSUE_NUMBER.test(String(number)) || !Number.isSafeInteger(number)) {
      throw new Error('Expected a positive safe issue number.');
    }
    const response = await fetchIssue(
      `https://api.github.com/repos/${repository}/issues/${number}`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'x-github-api-version': '2022-11-28',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) {
      throw new Error(`GitHub issue #${number} lookup failed (HTTP ${response.status}).`);
    }
    return response.json();
  };
}

async function main() {
  if (process.argv[2] === '--fingerprint' && process.argv.length === 4) {
    const issue = JSON.parse(await readFile(process.argv[3], 'utf8'));
    process.stdout.write(`- #${issue.number}: ${issueCriteriaFingerprint(issue)}\n`);
    return;
  }
  const { values, positionals } = parseArgs({
    options: { strict: { type: 'boolean' } },
    allowPositionals: true,
  });
  const eventPath = positionals[0] ?? process.env.GITHUB_EVENT_PATH;
  if (!eventPath || positionals.length > 1) {
    throw new Error(
      'Usage: node scripts/validateIssueEvidence.mjs [--strict] [pull-request-event.json]',
    );
  }
  const repository = process.env.GITHUB_REPOSITORY;
  const event = JSON.parse(await readFile(eventPath, 'utf8'));
  if (
    !event.pull_request ||
    event.pull_request.base?.repo?.full_name?.toLowerCase() !== repository?.toLowerCase()
  ) {
    throw new Error('Expected a pull request event targeting GITHUB_REPOSITORY.');
  }
  await validateIssueEvidence({
    body: event.pull_request.body,
    repository,
    loadIssue: githubIssueLoader(repository, process.env.GITHUB_TOKEN),
    requireRevisions: values.strict,
  });
  process.stdout.write('Issue linkage and evidence metadata passed. Review the actual evidence.\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
