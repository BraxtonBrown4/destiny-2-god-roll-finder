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
const github = new URL('../.github/', import.meta.url);
const workflows = new URL('workflows/', github);
const readJobs = (file) => {
  const [, source] = readFileSync(new URL(file, workflows), 'utf8').split(/^jobs:\n/m);
  const parts = source.split(/^ {2}([a-z-]+):\n/m).slice(1);
  return Object.fromEntries(
    parts.flatMap((id, i) => {
      if (i % 2) return [];
      const text = parts[i + 1].replace(/^ *#.*\n/gm, '').replace(/ # v[\d.]+$/gm, '');
      return [[id, { keys: text.match(/^(?: {4}| {6}(?!-))\S.*$/gm), steps: readSteps(text) }]];
    }),
  );
};
// A step is its exact text without comments, so any added key or changed value shows up.
const readSteps = (job) =>
  job
    .split(/^ {6}- /m)
    .slice(1)
    .map((step) => step.trimEnd().replace(/^ {8}/gm, ''));
const validationJobs = readJobs('pr-validation.yml');
const nativeJobs = readJobs('native-smoke.yml');
const named = (name, ...lines) => [`name: ${name}`, ...lines].join('\n');
const find = (job, name) => {
  const step = job.steps.find((text) => text.startsWith(`name: ${name}\n`));
  assert.ok(step, `Missing step: ${name}`);
  return step;
};
const conditional = (job) => job.steps.filter((step) => /^(?:if|continue-on-error):/m.test(step));

// Require the exact lines before the script, then run the script itself.
const runGate = (job, name, lines, env) => {
  const step = find(job, name);
  const start = step.indexOf('\nrun: ');
  assert.equal(step.slice(0, start), named(name, ...lines));
  const [first, ...rest] = step.slice(start + '\nrun: '.length).split('\n');
  assert.ok(
    rest.every((line) => line === '' || line.startsWith('  ')),
    `Keys after run: ${name}`,
  );
  const script = first === '|' ? rest.join('\n') : first.replace(/^'(.*)'$/, '$1');
  return spawnSync('/bin/bash', ['-e', '-c', script], { encoding: 'utf8', env });
};
const passes = (...args) => runGate(...args).status === 0;
const results = ['success', 'failure', 'cancelled', 'skipped', ''];

test('triggers, permissions and other workflow-level settings match exactly', () => {
  const pullRequest = `  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened]
`;
  const expected = {
    'pr-validation.yml': `name: PR validation

on:
  push:
    branches: [main]
${pullRequest}
permissions:
  contents: read

concurrency:
  group: pr-validation-\${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true

`,
    'native-smoke.yml': `name: Native smoke
on:
${pullRequest}permissions:
  contents: read
concurrency:
  group: native-smoke-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

`,
  };
  for (const [file, text] of Object.entries(expected)) {
    const [settings, jobs] = readFileSync(new URL(file, workflows), 'utf8').split(/^jobs:\n/m);
    assert.equal(settings, text, file);
    // Workflow-level keys can also follow the jobs.
    assert.doesNotMatch(jobs, /^\S/m, file);
  }
});

test('no step in the native select, build, simulator or gate jobs tolerates a failure', () => {
  for (const id of ['select', 'build', 'simulator', 'gate'])
    for (const step of nativeJobs[id].steps) assert.doesNotMatch(step, /continue-on-error/, id);
});

test('job names, order, runners and conditions match the reviewed graph', () => {
  const keys = (jobs) =>
    Object.fromEntries(
      Object.entries(jobs).map(([id, job]) => [id, job.keys.map((line) => line.trim())]),
    );
  assert.deepEqual(keys(validationJobs), {
    linux: ['name: Validation (Linux)', 'runs-on: ubuntu-24.04', 'timeout-minutes: 15', 'steps:'],
    macos: [
      'name: macOS checks',
      'needs: linux',
      'runs-on: macos-15',
      'timeout-minutes: 15',
      'steps:',
    ],
    'macos-gate': [
      'name: Validation (macOS)',
      'needs: [linux, macos]',
      'if: always()',
      'runs-on: ubuntu-24.04',
      'timeout-minutes: 5',
      'steps:',
    ],
    sonar: [
      'name: SonarQube quality gate',
      'needs: macos-gate',
      'if: always()',
      'runs-on: ubuntu-24.04',
      'timeout-minutes: 15',
      'steps:',
    ],
  });
  assert.deepEqual(keys(nativeJobs), {
    select: [
      'runs-on: ubuntu-24.04',
      'outputs:',
      'native: ${{ steps.scope.outputs.native }}',
      'steps:',
    ],
    linux: [
      'needs: select',
      "if: needs.select.outputs.native == 'true'",
      'runs-on: ubuntu-24.04',
      'timeout-minutes: 15',
      'steps:',
    ],
    build: ['needs: linux', 'runs-on: macos-26', 'timeout-minutes: 55', 'steps:'],
    simulator: ['needs: build', 'runs-on: macos-26', 'timeout-minutes: 160', 'steps:'],
    gate: [
      'name: Native smoke (iOS and iPadOS)',
      'needs: [select, linux, build, simulator]',
      'if: always()',
      'runs-on: ubuntu-24.04',
      'steps:',
    ],
  });
});

test('Validation (macOS) passes only when the Linux and macOS jobs both succeed', () => {
  const gate = validationJobs['macos-gate'];
  assert.equal(gate.steps.length, 1);
  const lines = [
    'env:',
    '  LINUX: ${{ needs.linux.result }}',
    '  MACOS: ${{ needs.macos.result }}',
  ];
  for (const LINUX of results)
    for (const MACOS of results)
      assert.equal(
        passes(gate, 'Require the Linux and macOS jobs', lines, { LINUX, MACOS }),
        LINUX === 'success' && MACOS === 'success',
        `${LINUX}:${MACOS}`,
      );
});

test('Sonar runs every step and starts by requiring the macOS gate', () => {
  const { sonar } = validationJobs;
  const guard = 'Require successful validation';
  assert.ok(sonar.steps[0].startsWith(`name: ${guard}\n`));
  assert.deepEqual(conditional(sonar), []);
  const lines = ['env:', '  VALIDATION: ${{ needs.macos-gate.result }}'];
  for (const VALIDATION of results)
    assert.equal(passes(sonar, guard, lines, { VALIDATION }), VALIDATION === 'success');
});

test('the simulator job passes only when all three devices succeed', () => {
  const lines = [
    'if: always()',
    'env:',
    '  RESULTS: ${{ steps.iphone.outcome }} ${{ steps.iphone-max.outcome }} ${{ steps.ipad.outcome }}',
  ];
  const all = ['success', 'success', 'success'];
  for (const [device] of all.entries())
    for (const result of results) {
      const RESULTS = all.with(device, result).join(' ');
      assert.equal(
        passes(nativeJobs.simulator, 'Require every device', lines, { RESULTS }),
        result === 'success',
        RESULTS,
      );
    }
});

test('the native gate passes only for a full run or a complete, selected skip', () => {
  const { gate, select } = nativeJobs;
  assert.equal(gate.steps.length, 1);
  assert.equal(
    select.steps.at(-1),
    [
      'id: scope',
      'env:',
      '  BASE: ${{ github.event.pull_request.base.sha }}',
      '  HEAD_SHA: ${{ github.event.pull_request.head.sha }}',
      'run: node scripts/selectNative.mjs "$BASE" "$HEAD_SHA" >> "$GITHUB_OUTPUT"',
    ].join('\n'),
  );
  const lines = [
    'env:',
    '  SELECT: ${{ needs.select.result }}',
    '  NATIVE: ${{ needs.select.outputs.native }}',
    '  LINUX: ${{ needs.linux.result }}',
    '  BUILD: ${{ needs.build.result }}',
    '  SIMULATOR: ${{ needs.simulator.result }}',
  ];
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
      passes(gate, 'Require every selected job', lines, {
        SELECT,
        NATIVE,
        LINUX,
        BUILD,
        SIMULATOR,
      }),
      accepted.some((values) => values.join(':') === row),
      row,
    );
  }
});

const installed = "if: ${{ !cancelled() && steps.install.outcome == 'success' }}";
const tolerated = "continue-on-error: ${{ steps.audit-policy.outputs.blocking == 'false' }}";

test('Validation (Linux) runs exactly the reviewed checks', () => {
  const { steps } = validationJobs.linux;
  const start = steps.findIndex((step) => step.startsWith('name: Validate branch'));
  assert.equal(start, 3);
  assert.deepEqual(steps.slice(start, -3), [
    named(
      'Validate branch and introduced commits',
      "if: github.event_name == 'pull_request'",
      'env:',
      '  BRANCH: ${{ github.head_ref }}',
      '  BASE: ${{ github.event.pull_request.base.sha }}',
      '  HEAD_SHA: ${{ github.event.pull_request.head.sha }}',
      'run: |',
      '  node scripts/validateGit.mjs branch "$BRANCH"',
      '  node scripts/validateGit.mjs commits "$BASE" "$HEAD_SHA"',
    ),
    named(
      'Install locked dependencies with strict peer and lifecycle policies',
      'id: install',
      'run: npm ci --strict-peer-deps --strict-allow-scripts',
    ),
    named(
      'Verify native dependency compatibility',
      'run: node scripts/checkNativeDependencies.mjs',
    ),
    named('Run Jest and report coverage', 'run: npm run test:ci'),
    named('Run Node regression tests', 'run: node --test scripts/*.test.mjs'),
    named('Check types', 'run: npm run typecheck'),
    named('Lint source', 'run: npm run lint'),
    named('Verify ESLint rules against fixtures', 'run: node scripts/verify-eslint.cjs'),
    named('Check formatting', 'run: npm run format:check'),
    named('Check documentation', 'run: npm run check:docs'),
    named('Check naming', 'run: npm run check:names'),
    named('Check architecture', 'run: npm run check:architecture'),
    named('Check Expo package compatibility', 'run: npm run check:expo'),
    named('Run pinned Expo Doctor', 'run: npm run check:doctor'),
    named(
      'Decide whether audit findings block',
      'id: audit-policy',
      installed,
      'env:',
      '  EVENT: ${{ github.event_name }}',
      '  BASE: ${{ github.event.pull_request.base.sha }}',
      '  HEAD_SHA: ${{ github.event.pull_request.head.sha }}',
      'run: node scripts/selectAudit.mjs "$EVENT" "$BASE" "$HEAD_SHA" >> "$GITHUB_OUTPUT"',
    ),
    named('Audit all dependencies', 'id: audit-all', installed, tolerated, 'run: npm audit'),
    named(
      'Audit production dependencies',
      'id: audit-production',
      installed,
      tolerated,
      'run: npm audit --omit=dev',
    ),
  ]);
  // The audits above are the only tolerated failures. The last two steps publish coverage.
  const rest = [...steps.slice(0, start), ...steps.slice(-2)];
  for (const step of rest) assert.doesNotMatch(step, /^(?:if|continue-on-error):/m);
});

test('the native Linux job repeats every step on the merge revision', () => {
  const [checkout, ...steps] = nativeJobs.linux.steps;
  assert.match(
    checkout,
    /^uses: actions\/checkout@[a-f0-9]{40}\nwith:\n {2}fetch-depth: 0\n {2}persist-credentials: false$/,
  );
  assert.deepEqual(steps, validationJobs.linux.steps.slice(1, -2));
});

test('the macOS job repeats the platform checks without conditions', () => {
  const [checkout, ...steps] = validationJobs.macos.steps;
  assert.match(
    checkout,
    /^uses: actions\/checkout@[a-f0-9]{40}\nwith:\n {2}persist-credentials: false$/,
  );
  assert.deepEqual(conditional(validationJobs.macos), []);
  const linux = validationJobs.linux.steps.map((step) => step.replace('\nid: install', ''));
  assert.deepEqual(steps, [...linux.slice(1, 3), ...linux.slice(4, 8)]);
});

test('audit findings are always reported, as a warning only when they do not block', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'audit-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const lines = [
    "if: ${{ !cancelled() && (steps.audit-all.outcome == 'failure' || steps.audit-production.outcome == 'failure') }}",
    'env:',
    '  BLOCKING: ${{ steps.audit-policy.outputs.blocking }}',
  ];
  for (const BLOCKING of ['false', 'true', '']) {
    const GITHUB_STEP_SUMMARY = join(directory, `summary-${BLOCKING}`);
    const { status, stdout } = runGate(validationJobs.linux, 'Report audit findings', lines, {
      BLOCKING,
      GITHUB_STEP_SUMMARY,
    });
    assert.equal(status, 0);
    assert.match(stdout, BLOCKING === 'false' ? /^::warning title=/ : /^::error title=/);
    assert.match(readFileSync(GITHUB_STEP_SUMMARY, 'utf8'), /npm audit found advisories/);
  }
});

test('the daily audit of main runs off the hour and fails on any finding', () => {
  const file = 'dependency-audit.yml';
  const source = readFileSync(new URL(file, workflows), 'utf8');
  const [, minute] = /^ {2}schedule:\n {4}- cron: '(\d+) \d+ \* \* \*'\n/m.exec(source);
  assert.ok(![0, 30].includes(Number(minute)));
  assert.match(source, /^permissions:\n {2}contents: read\n\n/m);
  const { audit, ...others } = readJobs(file);
  assert.deepEqual(others, {});
  assert.deepEqual(
    audit.keys.map((line) => line.trim()),
    ['name: Audit main', 'runs-on: ubuntu-24.04', 'timeout-minutes: 10', 'steps:'],
  );
  const [checkout, node, ...steps] = audit.steps;
  assert.match(checkout, /\nwith:\n {2}ref: main\n {2}persist-credentials: false$/);
  assert.equal(node, validationJobs.linux.steps[1]);
  assert.deepEqual(steps.slice(0, 2), [
    named('Audit all dependencies', 'run: npm audit'),
    named('Audit production dependencies', 'if: ${{ !cancelled() }}', 'run: npm audit --omit=dev'),
  ]);
  assert.equal(steps.length, 3);
  assert.match(steps[2], /^name: Report the failed audit\nif: failure\(\)\nrun: \|\n/);
});

test('Dependabot opens no version updates for either ecosystem', () => {
  const [, ...updates] = readFileSync(new URL('dependabot.yml', github), 'utf8').split(
    /^ {2}- package-ecosystem: /m,
  );
  assert.deepEqual(
    updates.map((update) => [
      update.split('\n', 1)[0],
      /^ {4}open-pull-requests-limit: (.*)$/m.exec(update)?.[1],
    ]),
    [
      ['npm', '0'],
      ['github-actions', '0'],
    ],
  );
});

test('each required check comes from exactly one job', () => {
  const names = readdirSync(workflows).flatMap((file) =>
    Object.values(readJobs(file)).flatMap(({ keys }) =>
      keys.filter((line) => line.startsWith('    name: ')).map((line) => line.slice(10)),
    ),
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
