import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    ? ['macOS checks', 'Validation (Linux)', 'SonarQube quality gate', 'Validation (macOS)']
    : kind === 'build'
      ? ['build', 'select', 'Native smoke (iOS and iPadOS)', 'simulator', 'linux']
      : ['simulator', 'select', 'Native smoke (iOS and iPadOS)', 'build', 'linux'];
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
  if (validation)
    Object.assign(jobs[3], {
      conclusion: 'failure',
      steps: [{ name: 'Require the Linux and macOS jobs', conclusion: 'failure' }],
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
  'an unknown macOS gate failure': (f) => (f.jobs[3].steps[0].name = 'Other'),
  'a passing macOS gate': (f) => Object.assign(f.jobs[3], { conclusion: 'success', steps: [] }),
  'a skipped macOS gate': (f) => Object.assign(f.jobs[3], { conclusion: 'skipped', steps: [] }),
  'a missing macOS gate': (f) => f.jobs.splice(3, 1),
  'the former macOS job name': (f) => (f.jobs[0].name = 'Validation (macOS)'),
  incomplete: (f) => (f.count = 5),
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

for (const kind of ['build', 'simulator'])
  for (const conclusion of ['failure', 'cancelled', 'skipped', undefined])
    test(`never retry the ${kind} job when the native Linux job is ${conclusion}`, async () => {
      const f = fixture(kind);
      if (conclusion) f.jobs[4].conclusion = conclusion;
      else f.jobs.splice(4, 1);
      await f.execute();
      assert.deepEqual(f.posts, []);
    });

test('comparison API errors stop recovery without a POST', async () => {
  const f = fixture();
  f.unavailable = true;
  await assert.rejects(f.execute(), /Comparison unavailable/);
  assert.deepEqual(f.posts, []);
});

// The policy above depends on the workflows' job names, runner labels and guard steps.
const workflows = new URL('../.github/workflows/', import.meta.url);
const readJobs = (file) => {
  const [, source] = readFileSync(new URL(file, workflows), 'utf8').split(/^jobs:\n/m);
  const parts = source.split(/^ {2}([a-z-]+):\n/m).slice(1);
  return Object.fromEntries(
    parts.flatMap((id, i) => (i % 2 ? [] : [[id, parts[i + 1].replace(/^ *#.*\n/gm, '')]])),
  );
};
const readSteps = (job) =>
  job
    .split(/^ {6}- /m)
    .slice(1)
    .map((step) => {
      const block = /^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(step)?.[1].replace(/^ {10}/gm, '');
      return {
        name: /^name: (.*)$/m.exec(step)?.[1],
        run: block ?? /^(?: {8})?run: (.*)$/m.exec(step)?.[1],
        step,
      };
    });
const validationJobs = readJobs('pr-validation.yml');
const nativeJobs = readJobs('native-smoke.yml');
const passes = (job, step, env) => {
  const { run } = readSteps(job).find(({ name }) => name === step);
  return spawnSync('/bin/bash', ['-e', '-c', run], { env }).status === 0;
};
const results = ['success', 'failure', 'cancelled', 'skipped', ''];

test('Validation (macOS) passes only when the Linux and macOS jobs both succeed', () => {
  const gate = validationJobs['macos-gate'];
  assert.match(
    gate,
    /^ {4}name: Validation \(macOS\)\n {4}needs: \[linux, macos\]\n {4}if: always\(\)\n/,
  );
  assert.match(
    gate,
    /LINUX: \$\{\{ needs\.linux\.result \}\}\n +MACOS: \$\{\{ needs\.macos\.result \}\}/,
  );
  for (const LINUX of results)
    for (const MACOS of results)
      assert.equal(
        passes(gate, 'Require the Linux and macOS jobs', { LINUX, MACOS }),
        LINUX === 'success' && MACOS === 'success',
        `${LINUX}:${MACOS}`,
      );
});

test('the native gate passes only for a full run or a complete, selected skip', () => {
  const { gate } = nativeJobs;
  assert.match(gate, /needs: \[select, linux, build, simulator\]\n {4}if: always\(\)\n/);
  for (const id of ['select', 'linux', 'build', 'simulator'])
    assert.ok(gate.includes(`${id.toUpperCase()}: \${{ needs.${id}.result }}`), id);
  const accepted = [
    ['success', 'true', 'success', 'success', 'success'],
    ['success', 'false', 'skipped', 'skipped', 'skipped'],
  ];
  // Every row that differs from an accepted row in one column must fail.
  const rows = accepted.flatMap((row) =>
    row.flatMap((_, i) =>
      (i === 1 ? ['true', 'false', ''] : results).map((value) => row.with(i, value)),
    ),
  );
  rows.push(
    ['failure', '', 'skipped', 'skipped', 'skipped'],
    ['cancelled', '', 'skipped', 'skipped', 'skipped'],
    ['success', 'true', 'failure', 'skipped', 'skipped'],
    ['success', 'true', 'cancelled', 'skipped', 'skipped'],
    ['success', 'true', 'success', 'failure', 'skipped'],
    ['success', 'true', 'skipped', 'skipped', 'skipped'],
  );
  for (const [SELECT, NATIVE, LINUX, BUILD, SIMULATOR] of rows) {
    const row = [SELECT, NATIVE, LINUX, BUILD, SIMULATOR].join(':');
    assert.equal(
      passes(gate, 'Require every selected job', { SELECT, NATIVE, LINUX, BUILD, SIMULATOR }),
      accepted.some((values) => values.join(':') === row),
      row,
    );
  }
});

test('every Mac job waits for Linux and has no condition that could override a failure', () => {
  const macs = Object.entries({ ...validationJobs, ...nativeJobs })
    .filter(([, job]) => /^ {4}runs-on: .*macos/m.test(job))
    .map(([id, job]) => {
      assert.doesNotMatch(job, /^ {4}if:/m, id);
      return [id, /^ {4}needs: (.*)$/m.exec(job)?.[1], /^ {4}runs-on: (.*)$/m.exec(job)[1]];
    });
  assert.deepEqual(macs, [
    ['macos', 'linux', 'macos-15'],
    ['build', 'linux', 'macos-26'],
    ['simulator', 'build', 'macos-26'],
  ]);
  assert.match(validationJobs.macos, /^ {4}name: macOS checks$/m);
  assert.match(validationJobs.linux, /^ {4}name: Validation \(Linux\)\n {4}runs-on: ubuntu/);
  assert.match(validationJobs.sonar, /needs: macos-gate\n {4}if: always\(\)\n/);
  for (const id of ['linux', 'build', 'simulator', 'select'])
    assert.doesNotMatch(nativeJobs[id], /^ {4}name:/m, id);
});

test('the native Linux job runs every PR validation command', () => {
  const commands = (job) =>
    readSteps(job)
      .filter(({ run }) => run)
      .map(({ run }) => run);
  const extra = ['Report audit findings', 'Bind Jest coverage to the tested revision'];
  const expected = readSteps(validationJobs.linux)
    .filter(({ name, run }) => run && !extra.includes(name))
    .map(({ run }) => run);
  assert.ok(expected.length > 15);
  assert.deepEqual(commands(nativeJobs.linux), expected);
});

test('only the audits tolerate a failure, and only for an explicit non-blocking decision', () => {
  for (const { linux } of [validationJobs, nativeJobs]) {
    const tolerant = readSteps(linux).filter(({ step }) => step.includes('continue-on-error'));
    assert.deepEqual(
      tolerant.map(({ run }) => run),
      ['npm audit', 'npm audit --omit=dev'],
    );
    for (const { step } of tolerant)
      assert.ok(
        step.includes("continue-on-error: ${{ steps.audit-policy.outputs.blocking == 'false' }}\n"),
      );
  }
  for (const id of ['macos', 'macos-gate', 'sonar'])
    assert.ok(!validationJobs[id].includes('continue-on-error'), id);
  for (const id of ['select', 'build', 'simulator', 'gate'])
    assert.ok(!nativeJobs[id].includes('continue-on-error'), id);
});

test('audit findings are always reported, as a warning only when they do not block', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'audit-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { run } = readSteps(validationJobs.linux).find(
    ({ name }) => name === 'Report audit findings',
  );
  for (const BLOCKING of ['false', 'true', '']) {
    const GITHUB_STEP_SUMMARY = join(directory, `summary-${BLOCKING}`);
    const { status, stdout } = spawnSync('/bin/bash', ['-e', '-c', run], {
      encoding: 'utf8',
      env: { BLOCKING, GITHUB_STEP_SUMMARY },
    });
    assert.equal(status, 0);
    assert.match(stdout, BLOCKING === 'false' ? /^::warning title=/ : /^::error title=/);
    assert.match(readFileSync(GITHUB_STEP_SUMMARY, 'utf8'), /npm audit found advisories/);
  }
});

test('each required check comes from exactly one job', () => {
  const names = readdirSync(workflows).flatMap((file) =>
    Object.values(readJobs(file)).map((job) => /^ {4}name: (.*)$/m.exec(job)?.[1]),
  );
  for (const required of [
    'Validation (Linux)',
    'Validation (macOS)',
    'Gitleaks',
    'SonarQube quality gate',
    'Native smoke (iOS and iPadOS)',
  ])
    assert.equal(names.filter((name) => name === required).length, 1, required);
});
