import assert from 'node:assert/strict';
import test from 'node:test';
import { recover } from './retryMacos.mjs';

function fixture(kind = 'validation') {
  const head = { repo: { id: 1 }, sha: 'a'.repeat(40), ref: 'ci/142-example' };
  const base = { repo: { id: 1 }, sha: 'b'.repeat(40), ref: 'main' };
  const pr = { number: 4, head, base, state: 'open' };
  const validation = kind === 'validation';
  const run = {
    id: 5,
    workflow_id: 6,
    head_repository: { id: 1 },
    head_sha: head.sha,
    head_branch: head.ref,
    event: 'pull_request',
    pull_requests: [structuredClone(pr)],
    path: `.github/workflows/${validation ? 'pr-validation' : 'native-smoke'}.yml`,
    status: 'completed',
    conclusion: 'failure',
    run_attempt: 1,
  };
  const names = validation
    ? ['Validation (macOS)', 'Validation (Linux)', 'SonarQube quality gate']
    : kind === 'build'
      ? ['build', 'select', 'Native smoke (iOS and iPadOS)', 'simulator']
      : ['simulator', 'select', 'Native smoke (iOS and iPadOS)', 'build'];
  const jobs = names.map((name, i) => ({
    id: i + 10,
    name,
    run_id: 5,
    head_sha: head.sha,
    run_attempt: 1,
    status: 'completed',
    conclusion: 'success',
    steps: [],
  }));
  Object.assign(jobs[0], {
    conclusion: 'cancelled',
    runner_id: 0,
    runner_name: '',
    runner_group_id: 0,
    runner_group_name: '',
    labels: [validation ? 'macos-15' : 'macos-26'],
  });
  Object.assign(jobs[2], {
    conclusion: 'failure',
    steps: [
      {
        name: validation ? 'Require successful validation' : 'Require every selected job',
        conclusion: 'failure',
      },
    ],
  });
  if (kind === 'build') jobs[3].conclusion = 'skipped';
  const workflowBlob = 'd'.repeat(40);
  const data = {
    run,
    pr,
    jobs,
    latest: structuredClone(run),
    newest: 5,
    blob: workflowBlob,
    branch: base.sha,
    behind: 0,
    comparisons: [],
    posts: [],
    second: 'success',
    actor: 'github-actions[bot]',
    waits: 0,
  };
  async function api(path, method) {
    if (method === 'POST') {
      data.posts.push(path);
      data.latest = {
        ...run,
        run_attempt: data.posts.length + 1,
        conclusion: data.second,
        triggering_actor: { login: data.actor },
        status: data.status ?? 'completed',
      };
      return;
    }
    if (path === 'actions/runs/5') return data.latest;
    if (path.startsWith('compare/')) {
      data.comparisons.push(path);
      if (data.unavailable) throw new Error('Comparison unavailable');
      const result = { base_commit: { sha: data.branch }, behind_by: data.behind };
      data.afterCompare?.();
      return result;
    }
    if (path === 'branches/main') return { commit: { sha: data.branch } };
    if (path === 'pulls/4') return pr;
    if (path.startsWith('contents/'))
      return { sha: path.endsWith(run.head_sha) ? data.blob : workflowBlob };
    if (path.startsWith('actions/workflows/6/runs?'))
      return { workflow_runs: [{ id: data.newest }] };
    if (path === 'actions/runs/5/attempts/1/jobs')
      return { jobs, total_count: data.count ?? jobs.length };
    if (path === 'actions/runs/5/attempts/2/jobs')
      return {
        jobs: jobs.map((job) => ({ ...job, run_attempt: 2, id: job.id + 10 })),
        total_count: jobs.length,
      };
    assert.fail(path);
  }
  data.execute = () =>
    recover({ repository: { id: 1 }, workflow_run: run }, api, async () => {
      data.waits++;
    });
  return data;
}

for (const kind of ['validation', 'build', 'simulator'])
  test(`retry only the cancelled ${kind} job`, async () => {
    const f = fixture(kind);
    await f.execute();
    await f.execute();
    assert.deepEqual(f.posts, ['actions/jobs/10/rerun']);
  });
test('two attempts without relying on another completion event', async () => {
  const f = fixture();
  f.second = 'failure';
  await f.execute();
  assert.deepEqual(f.posts, ['actions/jobs/10/rerun', 'actions/jobs/20/rerun']);
});
test('only current main pushes', async () => {
  const f = fixture();
  for (const run of [f.run, f.latest])
    Object.assign(run, { event: 'push', head_branch: 'main', pull_requests: [] });
  f.branch = 'c'.repeat(40);
  await f.execute();
  assert.equal(f.posts.length, 0);
  f.branch = f.run.head_sha;
  await f.execute();
  assert.equal(f.posts.length, 1);
});
for (const [name, change] of Object.entries({
  failure: (f) => (f.jobs[0].conclusion = 'failure'),
  timeout: (f) => (f.jobs[0].conclusion = 'timed_out'),
  success: (f) => (f.jobs[0].conclusion = 'success'),
  mixed: (f) => (f.jobs[1].conclusion = 'failure'),
  multiple: (f) => (f.jobs[1].conclusion = 'cancelled'),
  runner: (f) => (f.jobs[0].runner_id = 1),
  assigned: (f) => (f.jobs[0].runner_name = 'host'),
  steps: (f) => (f.jobs[0].steps = [{}]),
  missing: (f) => delete f.jobs[0].runner_id,
  label: (f) => (f.jobs[0].labels = ['self-hosted']),
  gate: (f) => (f.jobs[2].steps[0].name = 'Analysis'),
  incomplete: (f) => (f.count = 4),
  duplicate: (f) => (f.jobs[1].id = 10),
  unrelated: (f) => (f.jobs[0].run_id = 42),
  closed: (f) => (f.pr.state = 'closed'),
  head: (f) => (f.pr.head.sha = 'c'.repeat(40)),
  base: (f) => (f.pr.base.sha = 'c'.repeat(40)),
  fork: (f) => (f.run.head_repository.id = 2),
  ambiguous: (f) => (f.run.pull_requests = []),
  modified: (f) => (f.blob = 'c'.repeat(40)),
  spoof: (f) => (f.run.path = '.github/workflows/other.yml'),
  manual: (f) => (f.run.event = 'workflow_dispatch'),
  cancelled: (f) => (f.run.conclusion = 'cancelled'),
  race: (f) => (f.latest.status = 'in_progress'),
  superseded: (f) => (f.newest = 7),
  ceiling: (f) => (f.run.run_attempt = 3),
  replay: (f) => (f.latest.run_attempt = 2),
}))
  test(`reject ${name}`, async () => {
    const f = fixture();
    change(f);
    await f.execute();
    assert.deepEqual(f.posts, []);
  });
test('stop at observation limit or unrelated retry', async () => {
  for (const status of ['queued', 'completed']) {
    const f = fixture();
    f.second = 'failure';
    f.status = status;
    f.actor = 'user';
    await f.execute();
    assert.equal(f.posts.length, 1);
    assert.equal(f.waits, status === 'queued' ? 90 : 1);
  }
});

test('refreshed base on both the historical run and live PR cannot hide a stale head', async () => {
  const f = fixture();
  f.branch = 'c'.repeat(40);
  f.pr.base.sha = f.branch;
  for (const run of [f.run, f.latest]) run.pull_requests = [structuredClone(f.pr)];
  f.behind = 1;
  await f.execute();
  assert.deepEqual(f.comparisons, [`compare/${f.branch}...${f.run.head_sha}`]);
  assert.deepEqual(f.posts, []);
});

test('a refreshed linked PR head cannot replace the original run SHA', async () => {
  const f = fixture();
  f.pr.head.sha = 'c'.repeat(40);
  f.run.pull_requests = [structuredClone(f.pr)];
  f.latest.pull_requests = [structuredClone(f.pr)];
  await f.execute();
  assert.deepEqual(f.posts, []);
});

test('require a numeric zero from the comparison on every retry', async () => {
  for (const behind of [undefined, null, '0', 1]) {
    const f = fixture();
    f.second = 'failure';
    f.afterCompare = () => {
      f.behind = behind;
    };
    await f.execute();
    assert.deepEqual(f.comparisons, Array(2).fill(`compare/${f.branch}...${f.run.head_sha}`));
    assert.deepEqual(f.posts, ['actions/jobs/10/rerun']);
  }
});

for (const [revision, change] of Object.entries({
  main: (f) => (f.branch = 'c'.repeat(40)),
  head: (f) => (f.pr.head.sha = 'c'.repeat(40)),
  base: (f) => (f.pr.base.sha = 'c'.repeat(40)),
  state: (f) => (f.pr.state = 'closed'),
}))
  test(`recheck ${revision} after comparison and before POST`, async () => {
    const f = fixture();
    f.afterCompare = () => change(f);
    await f.execute();
    assert.equal(f.comparisons.length, 1);
    assert.deepEqual(f.posts, []);
  });

test('unassigned build and simulator cancellations together require manual investigation', async () => {
  const f = fixture('simulator');
  const { id, name } = f.jobs[3];
  f.jobs[3] = { ...f.jobs[0], id, name };
  await f.execute();
  assert.deepEqual(f.posts, []);
});

for (const [name, change] of Object.entries({
  'a device failure': (f) =>
    Object.assign(f.jobs[0], { conclusion: 'failure', runner_id: 7, steps: [{}] }),
  'a cancellation on a runner': (f) => (f.jobs[0].runner_id = 7),
  'a skipped job after a successful build': (f) => (f.jobs[0].conclusion = 'skipped'),
  'the former matrix job names': (f) => (f.jobs[0].name = 'simulator (iPhone 17e)'),
}))
  test(`never retry the simulator job for ${name}`, async () => {
    const f = fixture('simulator');
    change(f);
    await f.execute();
    assert.deepEqual(f.posts, []);
  });

test('comparison API errors stop recovery without a POST', async () => {
  const f = fixture();
  f.unavailable = true;
  await assert.rejects(f.execute(), /Comparison unavailable/);
  assert.deepEqual(f.posts, []);
});
