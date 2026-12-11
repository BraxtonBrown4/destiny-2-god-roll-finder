import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import GithubSlugger from 'github-slugger';
import MarkdownIt from 'markdown-it';

const requiredDocuments = [
  'README.md',
  'MVP.md',
  'CODING_STANDARDS.md',
  'ARCHITECTURE.md',
  'TESTING.md',
  'CHANGELOG.md',
  '.env.example',
];
const markdown = new MarkdownIt({ html: true });
const externalLink = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const trackedFiles = new Set(
  execFileSync('/usr/bin/git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean),
);
const trackedDirectories = new Set(['.']);
for (const file of trackedFiles) {
  for (let directory = posix.dirname(file); !trackedDirectories.has(directory);) {
    trackedDirectories.add(directory);
    directory = posix.dirname(directory);
  }
}

function isTrackedFile(path) {
  return trackedFiles.has(path) && statSync(path, { throwIfNoEntry: false })?.isFile();
}

function headingText(tokens) {
  return tokens
    .map((token) => {
      if (token.type === 'image') return headingText(token.children);
      if (token.type === 'text' || token.type === 'code_inline') return token.content;
      return '';
    })
    .join('');
}

const documents = new Map();
for (const file of trackedFiles) {
  if (!file.endsWith('.md') || !isTrackedFile(file)) continue;
  const tokens = markdown.parse(readFileSync(file, 'utf8'), {});
  const slugger = new GithubSlugger();
  const anchors = new Set();
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'heading_open') {
      anchors.add(slugger.slug(headingText(tokens[index + 1].children)));
    }
  }
  documents.set(file, { tokens, anchors });
}

function checkLink(file, href) {
  const [, path, fragment] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/.exec(href);
  let decodedPath;
  let anchor;
  try {
    decodedPath = decodeURIComponent(path);
    anchor = decodeURIComponent(fragment ?? '');
  } catch {
    return 'invalid percent encoding';
  }
  const target = decodedPath.startsWith('/')
    ? posix.normalize(decodedPath.slice(1))
    : decodedPath
      ? posix.join(posix.dirname(file), decodedPath)
      : file;
  // Git records directories through their entries and does not store a trailing slash.
  const lookupPath = target.replace(/\/$/, '');
  const directoryExists =
    trackedDirectories.has(lookupPath) &&
    statSync(lookupPath, { throwIfNoEntry: false })?.isDirectory();
  const fileExists = !target.endsWith('/') && isTrackedFile(lookupPath);
  if (!directoryExists && !fileExists) {
    return 'target is missing or untracked';
  }
  if (anchor && documents.has(lookupPath) && !documents.get(lookupPath).anchors.has(anchor)) {
    return 'Markdown heading is missing';
  }
}

const errors = requiredDocuments
  .filter((document) => !isTrackedFile(document))
  .map((document) => `${document}: required document is missing or untracked`);
let checkedLinks = 0;
for (const [file, { tokens }] of documents) {
  for (const token of tokens) {
    if (token.type !== 'inline') continue;
    for (const child of token.children) {
      const attribute = { link_open: 'href', image: 'src' }[child.type];
      if (!attribute) continue;
      const href = child.attrGet(attribute);
      if (externalLink.test(href)) continue;
      checkedLinks++;
      const error = checkLink(file, href);
      if (error) errors.push(`${file}:${token.map[0] + 1}: ${href}: ${error}`);
    }
  }
}

if (errors.length) {
  process.stderr.write(`${errors.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(
    `Documentation check passed: ${requiredDocuments.length} required files and ${checkedLinks} local links across ${documents.size} Markdown files.\n`,
  );
}
