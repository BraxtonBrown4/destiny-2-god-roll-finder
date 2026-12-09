#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');

const args = process.argv.slice(2);
const statePath = process.env.DEV_WORKFLOW_MOCK_STATE;
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const worktreeExists = Boolean(state.worktreePath && existsSync(state.worktreePath));
appendFileSync(process.env.DEV_WORKFLOW_MOCK_LOG, JSON.stringify({ args, worktreeExists }) + '\n');

function respond(payload) {
  process.stdout.write(JSON.stringify(payload));
}

function fail(message) {
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}

if (args[0] === 'api' && args[1] === 'graphql') {
  if (state.failLookup) {
    fail('GitHub CLI requires authentication');
  } else if (
    !args.some((arg) => arg.startsWith('query=') && arg.includes('query TicketProject')) ||
    !args.includes('owner=BraxtonBrown4') ||
    !args.includes('repo=destiny-2-god-roll-finder') ||
    !args.includes('project=9') ||
    !args.includes('issue=80')
  ) {
    fail('Unexpected GitHub project lookup: ' + JSON.stringify(args));
  } else {
    respond({ data: state.graphql });
  }
} else if (args[0] === 'project' && args[1] === 'item-edit') {
  const argument = (flag) => args[args.indexOf(flag) + 1];
  const project = state.graphql.user.projectV2;
  const field = project.fields.nodes[0];
  const item = state.graphql.repository.issue.projectItems.nodes[0];
  const option = field.options.find(({ id }) => id === argument('--single-select-option-id'));
  if (state.failEdit) {
    fail('Project item edit denied');
  } else if (
    argument('--id') !== item.id ||
    argument('--project-id') !== project.id ||
    argument('--field-id') !== field.id ||
    !option ||
    (state.requireWorktree && !worktreeExists)
  ) {
    fail('Invalid project edit target or worktree missing: ' + JSON.stringify(args));
  } else {
    if (!state.ignoreEdit) {
      item.fieldValueByName = { name: option.name, optionId: option.id, field: { id: field.id } };
      writeFileSync(statePath, JSON.stringify(state));
    }
    respond({ id: item.id });
  }
} else if (
  args[0] === 'api' &&
  args.includes('repos/BraxtonBrown4/destiny-2-god-roll-finder/pulls/83') &&
  state.pullRequest
) {
  respond(state.pullRequest);
} else {
  fail('Unexpected mocked gh invocation: ' + JSON.stringify(args));
}
