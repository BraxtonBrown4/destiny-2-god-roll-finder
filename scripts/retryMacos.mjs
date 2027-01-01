import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const validation = '.github/workflows/pr-validation.yml';
const native = '.github/workflows/native-smoke.yml';
const positive = (id) => Number.isSafeInteger(id) && id > 0;
const sha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);

function eligibleJob(run, { jobs, total_count }) {
  const validate = run.path === validation;
  // Each gate runs after the Mac job and may fail only at its prerequisite guard.
  const guards = new Map(
    validate
      ? [
          ['Validation (macOS)', 'Require the Linux and macOS jobs'],
          ['SonarQube quality gate', 'Require successful validation'],
        ]
      : [['Native smoke (iOS and iPadOS)', 'Require every selected job']],
  );
  const results = new Map(jobs.map((job) => [job.name, job]));
  const building = results.get('build')?.conclusion === 'cancelled';
  const target = validate ? 'macOS checks' : building ? 'build' : 'simulator';
  const expected = [
    ...guards.keys(),
    target,
    ...(validate ? ['Validation (Linux)'] : ['select', 'linux', building ? 'simulator' : 'build']),
  ];
  if (
    total_count !== expected.length ||
    jobs.length !== total_count ||
    results.size !== total_count ||
    new Set(jobs.map((job) => job.id)).size !== total_count
  )
    return;

  let candidate;
  for (const name of expected) {
    const job = results.get(name);
    if (
      !positive(job?.id) ||
      job.status !== 'completed' ||
      job.run_id !== run.id ||
      job.run_attempt !== run.run_attempt ||
      job.head_sha !== run.head_sha ||
      !Array.isArray(job.steps)
    )
      return;
    if (guards.has(name)) {
      const failed = job.steps.filter((step) => step.conclusion === 'failure');
      if (
        job.conclusion !== 'failure' ||
        failed.length !== 1 ||
        failed[0].name !== guards.get(name) ||
        job.steps.some((step) => !['success', 'failure', 'skipped'].includes(step.conclusion))
      )
        return;
    } else if (building && name === 'simulator') {
      if (job.conclusion !== 'skipped') return;
    } else if (job.conclusion !== 'success') {
      if (
        candidate ||
        name !== target ||
        job.conclusion !== 'cancelled' ||
        !Array.isArray(job.labels) ||
        job.labels.length !== 1 ||
        job.labels[0] !== (validate ? 'macos-15' : 'macos-26') ||
        job.runner_id !== 0 ||
        job.runner_name !== '' ||
        job.runner_group_id !== 0 ||
        job.runner_group_name !== '' ||
        job.steps.length !== 0
      )
        return;
      candidate = job.id;
    }
  }
  return candidate;
}

async function current(run, repo, api) {
  if (run.event === 'push') {
    return (
      run.path === validation &&
      run.head_branch === 'main' &&
      (await api('branches/main')).commit.sha === run.head_sha
    );
  }
  const [link] = run.pull_requests;
  if (
    run.event !== 'pull_request' ||
    run.pull_requests.length !== 1 ||
    !positive(link.number) ||
    !sha(link.base.sha) ||
    link.base.ref !== 'main' ||
    link.head.sha !== run.head_sha ||
    !run.head_branch ||
    link.head.ref !== run.head_branch
  )
    return false;
  const pr = await api(`pulls/${link.number}`);
  return (
    pr.number === link.number &&
    pr.state === 'open' &&
    pr.head.repo.id === repo &&
    pr.base.repo.id === repo &&
    pr.head.ref === run.head_branch &&
    pr.head.sha === run.head_sha &&
    pr.base.ref === 'main' &&
    pr.base.sha === link.base.sha &&
    (await api('branches/main')).commit.sha === link.base.sha
  );
}

async function eligibleRevision(run, repo, api) {
  if (!(await current(run, repo, api))) return false;
  if (run.event === 'push') return true;

  // GitHub can refresh the associated PR even on historical runs.
  const [link] = run.pull_requests;
  const comparison = await api(`compare/${link.base.sha}...${run.head_sha}`);
  if (comparison.base_commit?.sha !== link.base.sha || comparison.behind_by !== 0) return false;

  // A PR must not redefine the allowlisted jobs or their dependencies.
  const file = `contents/${run.path}?ref=`;
  const base = await api(file + link.base.sha);
  const head = await api(file + run.head_sha);
  return sha(base.sha) && base.sha === head.sha;
}

export async function recover({ workflow_run: run, repository }, api, wait = delay) {
  const repo = repository.id;
  if (
    !positive(repo) ||
    run.head_repository?.id !== repo ||
    !positive(run.id) ||
    !positive(run.workflow_id) ||
    !sha(run.head_sha) ||
    ![native, validation].includes(run.path) ||
    run.run_attempt !== 1 ||
    run.status !== 'completed' ||
    run.conclusion !== 'failure'
  )
    return 'Ineligible event';
  const path = `actions/runs/${run.id}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const id = eligibleJob(
      { ...run, run_attempt: attempt },
      await api(`${path}/attempts/${attempt}/jobs`),
    );
    if (!id) return 'Ambiguous jobs or no isolated unassigned cancellation';
    if (!['pull_request', 'push'].includes(run.event)) return 'Unsupported event';
    const recent = await api(
      `actions/workflows/${run.workflow_id}/runs?event=${run.event}&head_sha=${run.head_sha}&per_page=1`,
    );
    if (recent.workflow_runs[0]?.id !== run.id) return 'Superseded run';
    if (!(await eligibleRevision(run, repo, api))) return 'Closed, stale or unsupported revision';
    const [latest, stillCurrent] = await Promise.all([api(path), current(run, repo, api)]);
    if (!stillCurrent) return 'Revision changed before retry';
    if (
      latest.id !== run.id ||
      latest.workflow_id !== run.workflow_id ||
      latest.path !== run.path ||
      latest.head_sha !== run.head_sha ||
      latest.event !== run.event ||
      latest.run_attempt !== attempt ||
      latest.status !== 'completed' ||
      latest.conclusion !== 'failure' ||
      (attempt === 2 && latest.triggering_actor?.login !== 'github-actions[bot]')
    )
      return 'Run changed or already retried';
    process.stdout.write(`Requesting retry ${attempt} for run ${run.id}, job ${id}\n`);
    await api(`actions/jobs/${id}/rerun`, 'POST');
    if (attempt === 2) return 'Retry ceiling reached';
    // GITHUB_TOKEN may suppress downstream workflow_run events.
    for (let minute = 0; minute < 90; minute++) {
      await wait(60000);
      const next = await api(path);
      if (next.run_attempt !== 2) return 'Unexpected attempt';
      if (next.status === 'completed') {
        if (next.conclusion !== 'failure') return 'No further retry needed';
        break;
      }
      if (minute === 89) return 'Observation window expired';
    }
  }
}

async function request(path, method = 'GET') {
  const response = await fetch(
    `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`,
    {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` },
    },
  );
  if (response.status !== (method === 'POST' ? 201 : 200))
    throw new Error(`${method} ${path} returned ${response.status}`);
  if (method === 'GET') return response.json();
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  process.stdout.write(`Run ${event.workflow_run.id}: ${await recover(event, request)}\n`);
}
