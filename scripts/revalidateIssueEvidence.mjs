import { appendFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { validatePrTitle } from './validateGit.mjs';
import {
  githubIssueLoader,
  linkedIssueNumbers,
  validateIssueEvidence,
} from './validateIssueEvidence.mjs';

const STATUS_CONTEXT = 'issue-evidence/metadata';
const HEAD_SHA = /^[a-f0-9]{40}$/;
const RETIRED = Symbol('No open PR into main');

function targetsMain(pull, repository) {
  return (
    pull.base?.ref === 'main' &&
    pull.base.repo?.full_name?.toLowerCase() === repository.toLowerCase()
  );
}

function referencesIssue(pull, number) {
  try {
    return linkedIssueNumbers(pull.body).includes(number);
  } catch {
    // Invalid linkage cannot pass this gate. A PR edit event will recheck it.
    return false;
  }
}

export async function discoverHeads({ eventName, event, repository, listPulls }) {
  if (eventName === 'pull_request_target') {
    const pull = event.pull_request;
    if (!pull || !targetsMain(pull, repository)) return [];
    // Defer routine draft-only events. Check current data for delayed events or shared heads.
    const transition = ['converted_to_draft', 'closed', 'ready_for_review'].includes(event.action);
    if (pull.draft && !transition) {
      const pulls = await listPulls();
      if (!pulls.some((current) => current.head.sha === pull.head.sha && !current.draft)) return [];
    }
    // Include the event head so delayed runs can retire a result for it.
    return [pull.head.sha];
  }
  if (eventName === 'issues') {
    if (event.action === 'edited' && !Object.hasOwn(event.changes ?? {}, 'body')) return [];
    const number = event.issue.number;
    const pulls = await listPulls();
    return [
      ...new Set(
        pulls
          .filter((pull) => !pull.draft && referencesIssue(pull, number))
          .map((pull) => pull.head.sha),
      ),
    ];
  }
  if (eventName === 'workflow_dispatch') {
    return [...new Set((await listPulls()).map((pull) => pull.head.sha))];
  }
  throw new Error('Unsupported GitHub event.');
}

async function validateSnapshot({ sha, repository, listPulls, loadIssue }) {
  const pulls = (await listPulls()).filter((pull) => pull.head.sha === sha);
  if (!pulls.length) return RETIRED;
  // Commit statuses are shared by head SHA. A draft must never confer a green status.
  if (pulls.some((pull) => pull.draft)) return null;
  const issues = new Map();
  const snapshot = [];
  for (const pull of pulls.sort((left, right) => left.number - right.number)) {
    const titleError = validatePrTitle(pull.title);
    if (titleError) throw new Error(`PR #${pull.number}: ${titleError}`);
    await validateIssueEvidence({
      body: pull.body,
      repository,
      requireRevisions: true,
      loadIssue: async (number) => {
        if (!issues.has(number)) issues.set(number, await loadIssue(number));
        return issues.get(number);
      },
    });
    snapshot.push([pull.number, pull.title, pull.body, pull.base.ref, pull.draft]);
  }
  return JSON.stringify([
    snapshot,
    [...issues.values()].map((issue) => [issue.number, issue.body, issue.state]),
  ]);
}

export async function revalidateHead(options) {
  const { publish } = options;
  if (!HEAD_SHA.test(options.sha)) throw new Error('Invalid PR head SHA.');
  await publish('pending', 'Revalidating current PR metadata and linked issues');
  try {
    const before = await validateSnapshot(options);
    if (before === RETIRED) {
      await publish('failure', 'Metadata retired: no open PR targeting main has this head');
      return;
    }
    const after = before === null ? null : await validateSnapshot(options);
    if (before === null || after === null) {
      await publish('pending', 'Draft PR: issue evidence deferred until ready for review');
      return;
    }
    if (before !== after) throw new Error('PR or issue metadata changed during validation.');
    await publish('success', 'Current issue evidence metadata passed');
  } catch (error) {
    await publish('failure', 'Issue evidence validation failed. See the workflow run.');
    throw error;
  }
}

function githubApi(repository, token) {
  if (!/^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i.test(repository) || !token?.trim()) {
    throw new Error('Expected GITHUB_REPOSITORY and GITHUB_TOKEN.');
  }
  const root = `https://api.github.com/repos/${repository}`;
  async function request(path, options) {
    const response = await fetch(`${root}/${path}`, {
      ...options,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`GitHub API request failed (HTTP ${response.status}).`);
    return response.json();
  }

  return {
    listPulls: async () => {
      const pulls = [];
      for (let page = 1; ; page += 1) {
        const batch = await request(`pulls?state=open&base=main&per_page=100&page=${page}`);
        pulls.push(...batch);
        if (batch.length < 100) return pulls;
      }
    },
    loadIssue: githubIssueLoader(repository, token),
    publish: (sha, state, description) =>
      request(`statuses/${sha}`, {
        method: 'POST',
        body: JSON.stringify({
          state,
          description,
          context: STATUS_CONTEXT,
          target_url: `https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`,
        }),
      }),
  };
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY;
  const api = githubApi(repository, process.env.GITHUB_TOKEN);
  if (process.argv[2] === 'discover') {
    const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const heads = await discoverHeads({
      eventName: process.env.GITHUB_EVENT_NAME,
      event,
      repository,
      listPulls: api.listPulls,
    });
    if (!heads.every((sha) => HEAD_SHA.test(sha))) throw new Error('Invalid PR head SHA.');
    await appendFile(process.env.GITHUB_OUTPUT, `heads=${JSON.stringify(heads)}\n`);
    return;
  }
  if (process.argv[2] !== 'validate') throw new Error('Expected discover or validate.');
  const sha = process.env.HEAD_SHA;
  await revalidateHead({
    sha,
    repository,
    listPulls: api.listPulls,
    loadIssue: api.loadIssue,
    publish: (state, description) => api.publish(sha, state, description),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Runner commands recognize line prefixes in stdout. Render errors as one JSON string.
    process.stderr.write(`${JSON.stringify(error.message)}\n`);
    process.exitCode = 1;
  }
}
