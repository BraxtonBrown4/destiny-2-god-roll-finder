import { realpathSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const colocatedTest = /\.test(?:\.(?:ios|android|native|web))?\.(?:[cm]?[jt]s|[jt]sx)$/;
const routeTest = /\/(?:__tests__|tests|e2e|integration)\/|\.(?:test|spec|e2e)(?:\.|$)/i;

function isTestFile(file) {
  return file.startsWith('tests/') || colocatedTest.test(file);
}
const foundation = new Set(['utils', 'constants', 'theme', 'assets']);
const allowed = {
  app: ['components', 'hooks', 'features', 'foundation'],
  components: ['components', 'hooks', 'foundation'],
  features: ['features', 'components', 'hooks', 'services', 'repositories', 'foundation'],
  hooks: ['hooks', 'services', 'repositories', 'foundation'],
  services: ['services', 'repositories', 'database', 'foundation'],
  repositories: ['repositories', 'database', 'foundation'],
  database: ['database', 'foundation'],
  foundation: ['foundation'],
};

const storagePackages = {
  'expo-file-system': ['services', 'repositories', 'database'],
  'expo-sqlite': ['repositories', 'database'],
};
const platformSuffixes = ['', '.ios', '.android', '.web'];

function sourceLayer(file) {
  const [root, directory] = file.split('/');
  if (root === 'assets') return 'foundation';
  if (root !== 'src' || !directory) return undefined;
  if (foundation.has(directory)) return 'foundation';
  return directory === 'foundation' ? undefined : directory;
}

function featureName(file) {
  const [, , feature] = file.split('/');
  return feature;
}

function isFeatureEntry(file) {
  return /^src\/features\/[^/]+\/index(?:\.(?:ios|android|native|web))?\.(?:[cm]?[jt]s|[jt]sx)$/.test(
    file,
  );
}

function readImports(file, contents) {
  const source = ts.createSourceFile(file, contents, ts.ScriptTarget.Latest, true);
  const imports = [];

  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
    } else if (ts.isExternalModuleReference(node)) {
      specifier = node.expression;
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      specifier = node.argument.literal;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      [specifier] = node.arguments;
    }

    if (specifier && ts.isStringLiteralLike(specifier)) {
      imports.push({
        name: specifier.text,
        line: source.getLineAndCharacterOfPosition(specifier.getStart(source)).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return imports;
}

function validateImport(from, target) {
  const importer = sourceLayer(from);
  const destination = sourceLayer(target);

  if (isTestFile(target)) {
    return `Production modules cannot import test files (${target}).`;
  }
  if (!allowed[importer].includes(destination)) {
    return `The ${importer} layer cannot import ${target}.`;
  }
  if (
    destination === 'features' &&
    (importer !== 'features' || featureName(from) !== featureName(target)) &&
    !isFeatureEntry(target)
  ) {
    return `Import ${featureName(target)} through its public feature index instead of ${target}.`;
  }
  return undefined;
}

function findCycles(graph, report) {
  const active = new Set();
  const visited = new Set();
  const path = [];

  function visit(file) {
    if (active.has(file)) {
      const cycle = [...path.slice(path.indexOf(file)), file];
      report(`Import cycle: ${cycle.join(' -> ')}.`);
      return;
    }
    if (visited.has(file)) return;
    visited.add(file);
    active.add(file);
    path.push(file);
    for (const next of graph.get(file) ?? []) visit(next);
    active.delete(file);
    path.pop();
  }

  for (const file of graph.keys()) visit(file);
}

function createResolver(root, tracked, options) {
  const absoluteFiles = new Map([...tracked].map((file) => [posix.join(root, file), file]));
  const host = {
    fileExists: (file) => absoluteFiles.has(file),
    readFile: () => undefined,
    getCurrentDirectory: () => root,
    useCaseSensitiveFileNames: true,
  };

  return (platform) => {
    const moduleSuffixes = platform
      ? [platform, ...(platform === '.web' ? [] : ['.native']), '']
      : (options.moduleSuffixes ?? ['']);
    const settings = { ...options, moduleSuffixes };
    const cache = ts.createModuleResolutionCache(root, (file) => file, settings);
    return (name, importer) => {
      const containingFile = posix.join(root, importer);
      const resolved = ts.resolveModuleName(name, containingFile, settings, host, cache);
      const target = absoluteFiles.get(resolved.resolvedModule?.resolvedFileName);
      if (target || !name.startsWith('.')) return target;
      // TypeScript skips many assets that Metro resolves by exact relative filename.
      return absoluteFiles.get(posix.resolve(posix.dirname(containingFile), name));
    };
  };
}

export function validateArchitecture(files, readText, { root, compilerOptions }) {
  const errors = new Set();
  const importsByFile = new Map();
  const tracked = new Set(files);

  for (const file of tracked) {
    if (file.startsWith('src/app/') && routeTest.test(file)) {
      errors.add(
        `${file}: Move tests outside src/app so Expo Router does not load them as routes.`,
      );
    }
    if (!file.startsWith('src/') || !sourceExtension.test(file) || isTestFile(file)) continue;

    const layer = sourceLayer(file);
    if (!Object.hasOwn(allowed, layer) || (layer === 'features' && file.split('/').length < 4)) {
      errors.add(`${file}: Put source files in an approved architecture folder.`);
      continue;
    }

    const imports = readImports(file, readText(file));
    for (const { name, line } of imports) {
      const packageName = name.split('/')[0];
      if (
        Object.hasOwn(storagePackages, packageName) &&
        !storagePackages[packageName].includes(layer)
      ) {
        errors.add(`${file}:${line}: The ${layer} layer cannot import ${packageName}.`);
      }
    }
    importsByFile.set(file, imports);
  }

  const resolver = createResolver(root, tracked, compilerOptions);
  for (const platform of platformSuffixes) {
    const resolve = resolver(platform);
    const graph = new Map();
    for (const [file, imports] of importsByFile) {
      const edges = [];
      graph.set(file, edges);
      for (const { name, line } of imports) {
        const target = resolve(name, file);
        if (!target) continue;
        const message = validateImport(file, target);
        if (message) errors.add(`${file}:${line}: ${message}`);
        if (importsByFile.has(target)) edges.push(target);
      }
    }
    findCycles(graph, (message) => errors.add(message));
  }

  return [...errors];
}

function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  try {
    const files = execFileSync('git', ['ls-files', '--cached', '-z'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean);
    const config = ts.getParsedCommandLineOfConfigFile(
      posix.join(root, 'tsconfig.json'),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic(diagnostic) {
          throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
        },
      },
    );
    if (config.errors.length > 0) {
      throw new Error(
        config.errors
          .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'))
          .join('\n'),
      );
    }
    const errors = validateArchitecture(
      files,
      (file) => readFileSync(posix.join(root, file), 'utf8'),
      {
        root,
        compilerOptions: config.options,
      },
    );
    if (errors.length > 0) {
      process.stderr.write(`Architecture validation failed:\n${errors.join('\n')}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write('Architecture validation passed.\n');
    }
  } catch (error) {
    process.stderr.write(`Unable to validate architecture: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
)
  main();
