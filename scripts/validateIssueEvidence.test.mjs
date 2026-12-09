import assert from 'node:assert/strict';
import test from 'node:test';
import { githubIssueLoader, validateIssueEvidence } from './validateIssueEvidence.mjs';

const repository = 'Owner/Example';
const ticket = {
  number: 12,
  repository_url: 'https://api.github.com/repos/Owner/Example',
  state: 'open',
  body: `## Acceptance criteria

- [ ] AC-1: Validate the issue.
- [x] AC-2: Verify the evidence.

## Verification
Use fixtures.`,
};
const header = '| Issue | AC | Test or manual evidence | Result |';
const divider = '| ----- | --- | ----------------------- | ------ |';
const first = '| #12 | AC-1 | Unit test checks lookup | Pass |';
const second = '| #12 | AC-2 | Maintainer reproduced sample | Verified |';

function pullRequest(link = 'Closes #12', rows = [first, second], remaining = '') {
  return `## Linked issue

<!-- Link instructions -->
${link}

## Acceptance criteria evidence

${header}
${divider}
${rows.join('\n')}
${remaining}
## Validation

Node test suite.
`;
}

function validate(body, issue = ticket) {
  return validateIssueEvidence({
    body,
    repository,
    loadIssue: async (number) => {
      assert.equal(number, 12);
      return issue;
    },
  });
}

test('final evidence covers all criteria of an open same-repository issue', async () => {
  await validate(pullRequest());
});

test('interim evidence identifies verified scope and the exact remaining criterion', async () => {
  await validate(
    pullRequest('Refs #12', [first], '\n## Remaining acceptance criteria\n\n- #12: AC-2\n'),
  );
  await validate(
    pullRequest('Refs #12', [first, second], '\n## Remaining acceptance criteria\n\n- #12: none\n'),
  );
});

test('validates multiple issues with independent close and interim scopes', async () => {
  const lookedUp = [];
  await validateIssueEvidence({
    repository,
    body: pullRequest(
      'Closes #12\nRefs #17',
      [first, second, '| #17 | AC-2 | Scoped check | Pass |'],
      '\n## Remaining acceptance criteria\n\n- #17: AC-1\n',
    ),
    loadIssue: async (number) => {
      lookedUp.push(number);
      return { ...ticket, number };
    },
  });
  assert.deepEqual(lookedUp, [12, 17]);
});

test('rejects malformed, foreign, duplicate and comment-only issue links before lookup', async () => {
  for (const line of [
    '',
    'Closes #0',
    'Closes #012',
    'Closes #9007199254740992',
    'Closes: #12',
    'Closes Owner/Example#12',
    'Closes other/project#12',
    'Closes https://github.com/other/project/issues/12',
    'Closes #12\nRefs #12',
    '<!-- Closes #12 -->',
    '```markdown\nCloses #12\n```',
  ]) {
    await assert.rejects(validate(pullRequest(line)), /Link at least|List each/);
  }
});

test('rejects undeclared GitHub closing syntax before or after the link section', async () => {
  const final = pullRequest();
  const interim = pullRequest(
    'Refs #12',
    [first],
    '\n## Remaining acceptance criteria\n\n- #12: AC-2\n',
  );
  for (const reference of [
    'Fixes #12',
    'Fixes: #13',
    'CLOSES:#13',
    'Fixes Owner/Example#13',
    'Closes: Owner/Example#12',
    'RESOLVES other/project#41',
    'FiXeD: other/project#41',
    'Resolves\n#13',
    'Resolve: https://github.com/Owner/Example/issues/13',
    'Close <https://github.com/other/project/issues/41>',
    'Closed: [issue](https://github.com/other/project/issues/41)',
  ]) {
    for (const body of [final, interim]) {
      await assert.rejects(
        validate(`## Summary\n\n${reference}\n\n${body}`),
        /Place every closing reference/,
      );
      await assert.rejects(validate(`${body}\n${reference}\n`), /Place every closing reference/);
    }
  }
});

test('allows multiple canonical closing links and rejects any extra body closing links', async () => {
  const body = pullRequest('Closes #12\nCloses #17', [
    first,
    second,
    '| #17 | AC-1 | Independent test | Pass |',
    '| #17 | AC-2 | Manual check | Verified |',
  ]);
  const validateBoth = (body) =>
    validateIssueEvidence({
      body,
      repository,
      loadIssue: async (number) => ({ ...ticket, number }),
    });

  await validateBoth(body);
  await assert.rejects(
    validateBoth(`${body}\nFixes: #27, RESOLVES other/project#31\n`),
    /Place every closing reference/,
  );
  await assert.rejects(validateBoth(`${body}\nCloses #12\n`), /Place every closing reference/);
});

test('rejects missing, closed and foreign issues and an issue number belonging to a pull request', async () => {
  for (const issue of [
    null,
    { ...ticket, number: 123 },
    { ...ticket, state: 'closed' },
    { ...ticket, repository_url: 'https://api.github.com/repos/other/example' },
    { ...ticket, pull_request: {} },
  ]) {
    await assert.rejects(validate(pullRequest(), issue), /open issue in Owner\/Example/);
  }
});

test('rejects absent, empty, unnumbered, duplicate and hidden issue acceptance criteria', async () => {
  for (const body of [
    'A general issue description.',
    '## Acceptance criteria\n\n',
    '## Acceptance criteria\n\n- [ ] AC-1:   ',
    '## Acceptance criteria\n\n- [ ] Test something.',
    '## Acceptance criteria\n\n- [ ] AC-1: First\n- [ ] AC-1: Duplicate',
    '## Acceptance criteria\n\n<!-- - [ ] AC-1: Hidden -->',
  ]) {
    await assert.rejects(
      validate(pullRequest(), { ...ticket, body }),
      /Acceptance criteria|acceptance criteria|AC checklist/,
    );
  }
});

test('rejects missing, partial, malformed, unresolved and duplicate evidence', async () => {
  for (const rows of [
    [],
    [first],
    [first, '', second],
    [first, '| #12 | AC-2 | | Pass |'],
    [first, '| #12 | AC-2 | ** | Pass |'],
    [first, '| #12 | AC-2 | **TBD** | Pass |'],
    [first, '| #12 | AC-2 | Expected check | Pending |'],
    [first, '| #12 | AC-2 | Planned check | Failed |'],
    [first, '| #12 | AC-2 | Checked manually | |'],
    [first, '| #12 | AC-3 | Checked manually | Pass |'],
    [first, '| #99 | AC-2 | Checked manually | Pass |'],
    [first, first, second],
    [first, `<!-- ${second} -->`],
  ]) {
    await assert.rejects(validate(pullRequest('Closes #12', rows)), /evidence|known AC/);
  }
});

test('rejects incomplete or incorrect declaration of interim scope', async () => {
  for (const declaration of ['', '- #12: none', '- #12: AC-1', '- #12: AC-2, AC-2']) {
    await assert.rejects(
      validate(
        pullRequest('Refs #12', [first], `\n## Remaining acceptance criteria\n\n${declaration}\n`),
      ),
      /exact remaining AC|repeats a remaining AC/,
    );
  }
});

test('looks up the actual issue on the GitHub API with a fixed origin and read token', async () => {
  const loadIssue = githubIssueLoader(repository, 'example-token', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/Owner/Example/issues/12');
    assert.equal(options.headers.authorization, 'Bearer example-token');
    assert.equal(options.redirect, 'error');
    return Response.json(ticket);
  });
  await validateIssueEvidence({ body: pullRequest(), repository, loadIssue });
});

test('fails closed when the API denies access or cannot find the issue', async () => {
  for (const status of [403, 404, 429, 500]) {
    const loadIssue = githubIssueLoader(
      repository,
      'example-token',
      async () => new Response(null, { status }),
    );
    await assert.rejects(
      validateIssueEvidence({ body: pullRequest(), repository, loadIssue }),
      new RegExp(`HTTP ${status}`),
    );
  }
  assert.throws(() => githubIssueLoader('owner/repo/extra-path', 'token'), /owner\/repo/);
  assert.throws(() => githubIssueLoader(repository, ''), /Issues read access/);
});
