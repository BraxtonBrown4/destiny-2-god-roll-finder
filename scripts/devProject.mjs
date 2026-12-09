const owner = 'BraxtonBrown4';
const repo = 'destiny-2-god-roll-finder';
const projectNumber = 9;

export const repository = `${owner}/${repo}`;

const ticketQuery = `query TicketProject($owner: String!, $repo: String!, $project: Int!, $issue: Int!) {
  viewer { login }
  user(login: $owner) {
    login
    projectV2(number: $project) {
      id
      number
      closed
      viewerCanUpdate
      fields(first: 100) {
        nodes {
          __typename
          ... on ProjectV2FieldCommon { id name }
          ... on ProjectV2SingleSelectField { options { id name } }
        }
        pageInfo { hasNextPage }
      }
    }
  }
  repository(owner: $owner, name: $repo) {
    id
    nameWithOwner
    issue(number: $issue) {
      id
      number
      state
      url
      assignees(first: 100) {
        nodes { login }
        pageInfo { hasNextPage }
      }
      projectItems(first: 100, includeArchived: true) {
        nodes {
          id
          type
          isArchived
          project { id }
          content {
            __typename
            ... on Issue { id repository { id } }
          }
          fieldValueByName(name: "Status") {
            ... on ProjectV2ItemFieldSingleSelectValue {
              name
              optionId
              field { ... on ProjectV2SingleSelectField { id } }
            }
          }
        }
        pageInfo { hasNextPage }
      }
    }
  }
}`;

function present(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function sameName(first, second) {
  return present(first) && present(second) && first.toLowerCase() === second.toLowerCase();
}

function completeNodes(connection, label) {
  if (
    connection?.pageInfo?.hasNextPage !== false ||
    !Array.isArray(connection.nodes) ||
    connection.nodes.some((node) => !node)
  ) {
    throw new Error(`Cannot verify all ${label} because GitHub returned incomplete data.`);
  }
  return connection.nodes;
}

export function readProjectIssue(runGh, issueNumber) {
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1 || issueNumber > 2_147_483_647) {
    throw new Error('Supply a valid GitHub issue number.');
  }
  const result = runGh([
    'api',
    'graphql',
    '--hostname',
    'github.com',
    '-f',
    `query=${ticketQuery}`,
    '-f',
    `owner=${owner}`,
    '-f',
    `repo=${repo}`,
    '-F',
    `project=${projectNumber}`,
    '-F',
    `issue=${issueNumber}`,
  ]);
  if (!result?.data || result.errors?.length) {
    throw new Error(
      'Cannot read the project and issue. Check GitHub CLI authentication and project access.',
    );
  }
  const { viewer, user, repository: issueRepository } = result.data;
  const project = user?.projectV2;
  if (!present(viewer?.login)) {
    throw new Error('Cannot verify the authenticated GitHub CLI account.');
  }
  if (
    !sameName(user?.login, owner) ||
    !present(project?.id) ||
    project.number !== projectNumber ||
    project.closed !== false ||
    project.viewerCanUpdate !== true
  ) {
    throw new Error(
      `The authenticated account needs write access to open project ${owner}/projects/${projectNumber}.`,
    );
  }
  const issue = issueRepository?.issue;
  if (
    !present(issueRepository?.id) ||
    !sameName(issueRepository.nameWithOwner, repository) ||
    !present(issue?.id) ||
    issue.number !== issueNumber ||
    !sameName(issue.url, `https://github.com/${repository}/issues/${issueNumber}`)
  ) {
    throw new Error(`Cannot verify issue #${issueNumber} in ${repository}.`);
  }
  if (issue.state !== 'OPEN') {
    throw new Error(`Issue #${issueNumber} must be open.`);
  }
  const assignees = completeNodes(issue.assignees, 'issue assignees');
  if (!assignees.some(({ login }) => sameName(login, viewer.login))) {
    throw new Error(
      `Issue #${issueNumber} must be assigned to the authenticated account ${viewer.login}.`,
    );
  }

  const fields = completeNodes(project.fields, 'project fields').filter(
    ({ name }) => name === 'Status',
  );
  const [statusField] = fields;
  if (
    fields.length !== 1 ||
    statusField.__typename !== 'ProjectV2SingleSelectField' ||
    !present(statusField.id) ||
    !Array.isArray(statusField.options) ||
    statusField.options.some((option) => !present(option?.id) || !present(option.name))
  ) {
    throw new Error('The project must have one unambiguous single-select Status field.');
  }
  const options = statusField.options;
  if (
    new Set(options.map(({ id }) => id)).size !== options.length ||
    new Set(options.map(({ name }) => name)).size !== options.length
  ) {
    throw new Error('The project Status options are ambiguous.');
  }

  const items = completeNodes(issue.projectItems, 'issue project items').filter(
    (item) => item.project?.id === project.id,
  );
  const [item] = items;
  if (items.length !== 1) {
    throw new Error(
      `Expected exactly one item for issue #${issueNumber} in project ${projectNumber}, found ${items.length}.`,
    );
  }
  if (
    !present(item.id) ||
    item.type !== 'ISSUE' ||
    item.isArchived !== false ||
    item.content?.__typename !== 'Issue' ||
    item.content.id !== issue.id ||
    item.content.repository?.id !== issueRepository.id
  ) {
    throw new Error(
      'The selected project item must reference the verified issue and be unarchived.',
    );
  }
  const value = item.fieldValueByName;
  if (
    value?.field?.id !== statusField.id ||
    !options.some(({ id, name }) => id === value.optionId && name === value.name)
  ) {
    throw new Error(
      `Issue #${issueNumber} needs a recognized project Status before it can be updated.`,
    );
  }

  return {
    issueNumber,
    issueId: issue.id,
    projectId: project.id,
    itemId: item.id,
    statusFieldId: statusField.id,
    status: value.name,
    statusOptionId: value.optionId,
    options,
  };
}

const statusSources = new Map([
  ['Ready', new Set(['Backlog', 'Blocked'])],
  ['Blocked', new Set(['Ready', 'In progress'])],
]);

export function requireProjectTransition(info, target, { starting = false } = {}) {
  const allowed = starting
    ? info.status === 'Ready' && target === 'In progress'
    : statusSources.get(target)?.has(info.status);
  if (!allowed) {
    throw new Error(
      `Issue #${info.issueNumber} cannot move from "${info.status}" to "${target}" using this command.`,
    );
  }
  const option = info.options.find(({ name }) => name === target);
  if (!option) {
    throw new Error(`The project has no "${target}" Status option.`);
  }
  return option.id;
}

function sameItem(first, second) {
  return (
    first.issueId === second.issueId &&
    first.projectId === second.projectId &&
    first.itemId === second.itemId &&
    first.statusFieldId === second.statusFieldId
  );
}

export function updateProjectStatus(runGh, previous, target, settings) {
  const optionId = requireProjectTransition(previous, target, settings);
  const current = readProjectIssue(runGh, previous.issueNumber);
  if (
    !sameItem(previous, current) ||
    previous.statusOptionId !== current.statusOptionId ||
    previous.status !== current.status ||
    optionId !== requireProjectTransition(current, target, settings)
  ) {
    throw new Error(
      `The project item or Status changed for issue #${previous.issueNumber}. Recheck it before retrying.`,
    );
  }
  runGh([
    'project',
    'item-edit',
    '--id',
    current.itemId,
    '--project-id',
    current.projectId,
    '--field-id',
    current.statusFieldId,
    '--single-select-option-id',
    optionId,
    '--format',
    'json',
  ]);
  const verified = readProjectIssue(runGh, current.issueNumber);
  if (
    !sameItem(current, verified) ||
    verified.status !== target ||
    verified.statusOptionId !== optionId
  ) {
    throw new Error(
      `Could not verify "${target}" for issue #${current.issueNumber}. Check the board before retrying.`,
    );
  }
  return verified;
}
