import assert from 'node:assert/strict';
import test from 'node:test';

import { discoverHeads, revalidateHead } from './revalidateIssueEvidence.mjs';
import { issueCriteriaFingerprint } from './validateIssueEvidence.mjs';

const REPOSITORY = 'example/project';
const FIRST_HEAD = 'a'.repeat(40);
const NEXT_HEAD = 'b'.repeat(40);

function fixture() {
  const issue = {
    number: 13,
    state: 'open',
    repository_url: `https://api.github.com/repos/${REPOSITORY}`,
    body: '## Acceptance criteria\n\n- [ ] AC-1: Original requirement',
  };
  const body = `## Linked issue

Closes #13

## Acceptance criteria evidence

| Issue | AC | Test or manual evidence | Result |
| --- | --- | --- | --- |
| #13 | AC-1 | Deterministic fixture | Pass |

## Acceptance criteria revisions

- #13: ${issueCriteriaFingerprint(issue)}`;
  const pull = {
    number: 20,
    title: 'ci: revalidate issue evidence',
    head: { sha: FIRST_HEAD },
    base: { ref: 'main', repo: { full_name: REPOSITORY } },
    body,
    draft: false,
  };
  const pulls = [pull];
  const statuses = new Map();
  const publications = [];
  const descriptions = [];
  const listPulls = async () => structuredClone(pulls);
  const loadIssue = async () => structuredClone(issue);
  const run = (sha, overrides = {}) =>
    revalidateHead({
      sha,
      repository: REPOSITORY,
      listPulls,
      loadIssue,
      publish: async (status, description) => {
        statuses.set(sha, status);
        publications.push(status);
        descriptions.push(description);
      },
      ...overrides,
    });
  const discover = (eventName, event) =>
    discoverHeads({ eventName, event, repository: REPOSITORY, listPulls });
  return { issue, pull, pulls, statuses, publications, descriptions, body, run, discover };
}

test('a PR body edit supersedes its successful status on the same SHA', async () => {
  const { pull, statuses, publications, run, discover } = fixture();
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');

  pull.body = pull.body.replace('| Pass |', '| Pending |');
  const heads = await discover('pull_request_target', { action: 'edited', pull_request: pull });
  assert.deepEqual(heads, [FIRST_HEAD]);
  await assert.rejects(run(heads[0]), /Evidence rows require/);
  assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);
});

test('an invalid PR title replaces a successful metadata status on the same SHA', async () => {
  const { pull, publications, statuses, run, discover } = fixture();
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');

  const previousTitle = pull.title;
  pull.title = 'Revalidate issue evidence';
  const heads = await discover('pull_request_target', {
    action: 'edited',
    changes: { title: { from: previousTitle } },
    pull_request: pull,
  });
  assert.deepEqual(heads, [FIRST_HEAD]);
  await assert.rejects(run(heads[0]), /PR #20: PR title .* invalid.*Conventional Commit/u);
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
  assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);
});

test('edited issue requirements invalidate success even when the AC ID is unchanged', async () => {
  const { issue, pull, pulls, publications, run, discover } = fixture();
  await run(FIRST_HEAD);
  pulls.push({
    ...pull,
    number: 21,
    head: { sha: NEXT_HEAD },
    body: pull.body.replaceAll('#13', '#15'),
  });
  const originalFingerprint = issueCriteriaFingerprint(issue);
  issue.body = issue.body.replace('Original requirement', 'Changed requirement');
  const heads = await discover('issues', { action: 'edited', issue, changes: { body: {} } });
  assert.deepEqual(heads, [FIRST_HEAD]);
  await assert.rejects(run(heads[0]), /acceptance criteria changed/);
  assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);

  pull.body = pull.body.replace(originalFingerprint, issueCriteriaFingerprint(issue));
  await run(FIRST_HEAD);
  assert.equal(publications.at(-1), 'success');
});

test('updating the fingerprint alone does not satisfy a newly added AC', async () => {
  const { issue, pull, run } = fixture();
  const previous = issueCriteriaFingerprint(issue);
  issue.body += '\n- [ ] AC-2: Additional requirement';
  pull.body = pull.body.replace(previous, issueCriteriaFingerprint(issue));
  await assert.rejects(run(FIRST_HEAD), /requires evidence for AC-2/);
});

test('a synchronize event validates the new SHA using current PR data', async () => {
  const { pull, statuses, run, discover } = fixture();
  await run(FIRST_HEAD);
  pull.head.sha = NEXT_HEAD;
  pull.body = '';
  const heads = await discover('pull_request_target', {
    action: 'synchronize',
    pull_request: { ...pull, body: 'Stale event body' },
  });
  assert.deepEqual(heads, [NEXT_HEAD]);
  assert.equal(statuses.has(NEXT_HEAD), false);
  await assert.rejects(run(heads[0]), /Linked issue/);
  assert.equal(statuses.get(NEXT_HEAD), 'failure');
});

test('a second main PR on the same SHA cannot mask an invalid PR', async () => {
  const { pull, pulls, statuses, run } = fixture();
  await run(FIRST_HEAD);
  pulls.push({ ...pull, number: 21, body: '' });
  await assert.rejects(run(FIRST_HEAD), /Linked issue/);
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
});

test('a metadata edit between snapshots prevents success even when both snapshots validate', async () => {
  const { pull, publications, run } = fixture();
  await run(FIRST_HEAD);
  let reads = 0;
  await assert.rejects(
    run(FIRST_HEAD, {
      listPulls: async () => [{ ...pull, title: `ci: title ${++reads}` }],
    }),
    /changed during validation/,
  );
  assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);
});

test('lookup failures replace a previous success after pending is published', async () => {
  const { publications, run } = fixture();
  await run(FIRST_HEAD);
  await assert.rejects(
    run(FIRST_HEAD, {
      loadIssue: async () => {
        assert.equal(publications.at(-1), 'pending');
        throw new Error('API unavailable');
      },
    }),
    /API unavailable/,
  );
  assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);
});

test('issue title edits do not route PRs, while issue state changes do', async () => {
  const { issue, discover, run } = fixture();
  assert.deepEqual(
    await discover('issues', { action: 'edited', issue, changes: { title: {} } }),
    [],
  );
  issue.state = 'closed';
  assert.deepEqual(await discover('issues', { action: 'closed', issue }), [FIRST_HEAD]);
  await assert.rejects(run(FIRST_HEAD), /must resolve to an open issue/);
});

test('a checkbox-only change preserves the criterion fingerprint', async () => {
  const { issue, statuses, run } = fixture();
  await run(FIRST_HEAD);
  issue.body = issue.body.replace('[ ]', '[x]');
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');
});

for (const merged of [false, true]) {
  test(`${merged ? 'merged' : 'closed'} PR events retire success without a workflow error`, async () => {
    const { pull, pulls, publications, descriptions, run, discover } = fixture();
    await run(FIRST_HEAD);
    pulls.pop();
    const heads = await discover('pull_request_target', {
      action: 'closed',
      pull_request: { ...pull, state: 'closed', merged },
    });
    assert.deepEqual(heads, [FIRST_HEAD]);
    await run(heads[0]);
    assert.deepEqual(publications, ['pending', 'success', 'pending', 'failure']);
    assert.match(descriptions.at(-1), /Metadata retired: no open PR targeting main/);
  });
}

test('a delayed event retires metadata for an outdated head', async () => {
  const { pull, statuses, run } = fixture();
  await run(FIRST_HEAD);
  pull.head.sha = NEXT_HEAD;
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
});

test('a closure event validates remaining open PRs sharing the head', async () => {
  const { pull, pulls, statuses, run, discover } = fixture();
  const remaining = { ...pull, number: 21 };
  pulls.splice(0, 1, remaining);
  const heads = await discover('pull_request_target', {
    action: 'closed',
    pull_request: pull,
  });
  assert.deepEqual(heads, [FIRST_HEAD]);
  await run(heads[0]);
  assert.equal(statuses.get(FIRST_HEAD), 'success');

  remaining.body = '';
  await assert.rejects(run(heads[0]), /Linked issue/);
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
});

test('a reopened PR must validate fresh evidence after its head is retired', async () => {
  const { pull, pulls, statuses, run, discover } = fixture();
  await run(FIRST_HEAD);
  pulls.pop();
  await run(FIRST_HEAD);
  const body = pull.body;
  pull.body = '';
  pulls.push(pull);
  const heads = await discover('pull_request_target', { action: 'reopened', pull_request: pull });
  assert.deepEqual(heads, [FIRST_HEAD]);
  await assert.rejects(run(heads[0]), /Linked issue/);
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
  pull.body = body;
  await run(heads[0]);
  assert.equal(statuses.get(FIRST_HEAD), 'success');
});

test('losing the remaining PR between snapshots fails closed', async () => {
  const { pull, statuses, descriptions, run } = fixture();
  let reads = 0;
  await assert.rejects(
    run(FIRST_HEAD, { listPulls: async () => (++reads === 1 ? [pull] : []) }),
    /changed during validation/,
  );
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
  assert.match(descriptions.at(-1), /validation failed/);
});

test('a pull-list API error is a workflow failure, even on an apparently retired head', async () => {
  const { pull, pulls, statuses, descriptions, run, discover } = fixture();
  await run(FIRST_HEAD);
  pulls.pop();
  const [head] = await discover('pull_request_target', { action: 'closed', pull_request: pull });
  await assert.rejects(
    run(head, {
      listPulls: async () => {
        throw new Error('Pull list API unavailable');
      },
    }),
    /Pull list API unavailable/,
  );
  assert.equal(statuses.get(FIRST_HEAD), 'failure');
  assert.match(descriptions.at(-1), /validation failed/);
});

test('routine draft events defer evidence checks until ready for review', async () => {
  const { issue, pull, publications, run, discover } = fixture();
  pull.draft = true;
  pull.body = '';
  for (const action of ['opened', 'reopened', 'edited', 'synchronize']) {
    assert.deepEqual(await discover('pull_request_target', { action, pull_request: pull }), []);
  }
  assert.deepEqual(
    await discover('issues', { action: 'edited', issue, changes: { body: {} } }),
    [],
  );
  assert.deepEqual(await discover('workflow_dispatch', {}), [FIRST_HEAD]);
  await run(FIRST_HEAD);
  assert.deepEqual(publications, ['pending', 'pending']);
  pull.draft = false;
  assert.deepEqual(
    await discover('pull_request_target', { action: 'ready_for_review', pull_request: pull }),
    [FIRST_HEAD],
  );
  await assert.rejects(run(FIRST_HEAD), /Linked issue/);
  assert.equal(publications.at(-1), 'failure');
});

test('converting to draft invalidates success and ready evidence restores it', async () => {
  const { pull, statuses, run, discover } = fixture();
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');
  pull.draft = true;
  assert.deepEqual(
    await discover('pull_request_target', { action: 'converted_to_draft', pull_request: pull }),
    [FIRST_HEAD],
  );
  await run(FIRST_HEAD, {
    loadIssue: async () => {
      throw new Error('Draft must not load issue evidence');
    },
  });
  assert.equal(statuses.get(FIRST_HEAD), 'pending');
  pull.draft = false;
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');
});

test('a draft sharing a ready PR head cannot preserve a green status', async () => {
  const { pull, pulls, statuses, run, discover } = fixture();
  await run(FIRST_HEAD);
  const draft = { ...pull, number: 21, draft: true, body: '' };
  pulls.push(draft);
  assert.deepEqual(
    await discover('pull_request_target', { action: 'opened', pull_request: draft }),
    [FIRST_HEAD],
  );
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'pending');
  pulls.pop();
  assert.deepEqual(
    await discover('pull_request_target', { action: 'closed', pull_request: draft }),
    [FIRST_HEAD],
  );
  await run(FIRST_HEAD);
  assert.equal(statuses.get(FIRST_HEAD), 'success');
});

test('a draft transition during validation leaves the status pending', async () => {
  const { pull, statuses, run } = fixture();
  let reads = 0;
  await run(FIRST_HEAD, {
    listPulls: async () => [{ ...pull, draft: ++reads > 1 }],
  });
  assert.equal(statuses.get(FIRST_HEAD), 'pending');
});
