import { realpathSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import ts from 'typescript';

const kebabCase = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const camelCase = /^[a-z][a-zA-Z0-9]*$/;
const pascalCase = /^[A-Z][a-zA-Z0-9]*$/;
const upperSnakeCase = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const platform = /\.(?:android|ios|native|web)$/;
const sourceExtension = /\.(?:tsx?|[cm]?js)$/;
const imageExtension = /\.(?:avif|gif|ico|jpe?g|png|svg|webp)$/i;
const rootConfig =
  /^(?:app\.json|app\.config\.[jt]s|package(?:-lock)?\.json|tsconfig\.json|(?:babel|eslint|jest|metro|prettier)\.config\.[cm]?js)$/;
const specialRoutes = new Set(['_layout', '+html', '+native-intent', '+not-found', '+middleware']);
const generatedRoots = new Set(['.expo', 'android', 'dist', 'ios', 'node_modules', 'web-build']);
const environmentFile = /^(?:\.env(?:\..+)?|\.envrc)$/;

function routeSegment(segment) {
  if (segment.startsWith('(') && segment.endsWith(')')) {
    return segment
      .slice(1, -1)
      .split(',')
      .every((group) => kebabCase.test(group));
  }

  const parameter = /^\[(?:\.\.\.)?([^\]]+)\]$/.exec(segment);
  return parameter ? camelCase.test(parameter[1]) : kebabCase.test(segment);
}

function componentExports(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const named = [];
  let defaultName;
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : [];
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      defaultName = ts.isIdentifier(statement.expression) ? statement.expression.text : '';
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const exports = statement.exportClause;
      if (exports && ts.isNamedExports(exports)) {
        for (const specifier of exports.elements) {
          if (specifier.isTypeOnly) continue;
          if (specifier.name.text === 'default') {
            defaultName = specifier.propertyName?.text ?? '';
          } else {
            named.push(specifier.name.text);
          }
        }
      }
    } else if (modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
        if (modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) {
          defaultName = statement.name?.text ?? '';
        } else if (statement.name) {
          named.push(statement.name.text);
        }
      } else if (ts.isVariableStatement(statement)) {
        for (const { name } of statement.declarationList.declarations) {
          if (ts.isIdentifier(name)) named.push(name.text);
        }
      }
    }
  }
  return { defaultName, named };
}

function validateSource(file, basename, inRoutes, tracked, readText, report) {
  const extension = posix.extname(basename);
  const stem = basename.slice(0, -extension.length);
  const name = stem.replace(platform, '');
  const isTest = name.endsWith('.test');

  if (inRoutes) {
    const routeName = name.replace(/\+api$/, '');
    if (isTest) {
      report('Move tests outside src/app so Expo Router does not load them as routes.');
    } else if (
      !['.tsx', '.ts'].includes(extension) ||
      (!specialRoutes.has(name) && (!routeSegment(routeName) || routeName.startsWith('(')))
    ) {
      report(
        'Use a kebab-case Expo route, a camelCase [parameter], or a supported special filename.',
      );
    }
    return;
  }

  if (isTest) {
    const sourceStem = stem.replace(/\.test(?=\.|$)/, '');
    const sharedStem = sourceStem.replace(platform, '');
    const extensions = ['.ts', '.tsx'].includes(extension) ? ['.ts', '.tsx'] : [extension];
    const candidates = [...new Set([sourceStem, sharedStem])].flatMap((candidate) =>
      extensions.map((ext) => posix.join(posix.dirname(file), candidate + ext)),
    );
    if (
      (!camelCase.test(sharedStem) && !pascalCase.test(sharedStem)) ||
      !candidates.some((candidate) => tracked.has(candidate))
    ) {
      report(
        `Use one platform suffix at most and colocate the test with its tracked source (${candidates.join(' or ')}, case-sensitive).`,
      );
    }
    return;
  }

  const declaration = extension === '.ts' && basename.endsWith('.d.ts');
  const validName = declaration
    ? camelCase.test(stem.slice(0, -'.d'.length))
    : extension === '.tsx'
      ? pascalCase.test(name)
      : camelCase.test(name);

  if (!validName) {
    report(
      extension === '.tsx'
        ? 'Use a PascalCase component filename.'
        : 'Use a camelCase module filename.',
    );
  } else if (extension === '.tsx') {
    const { defaultName, named } = componentExports(file, readText(file));
    if (defaultName === undefined ? !named.includes(name) : defaultName !== name) {
      report(`Export a component named "${name}" to match the filename exactly (case-sensitive).`);
    }
  }
}

export function validateNames(files, readText) {
  const tracked = new Set(files);
  const errors = [];

  for (const file of tracked) {
    const parts = file.split('/');
    const basename = parts.pop();
    const inRoutes = parts[0] === 'src' && parts[1] === 'app';
    const report = (message) => errors.push(`${file}: ${message}`);
    if (generatedRoots.has(parts[0]) || file === 'expo-env.d.ts') continue;

    for (const [index, directory] of parts.entries()) {
      if (
        (index === 0 && directory === '.github') ||
        (index === 1 && parts[0] === '.github' && directory === 'ISSUE_TEMPLATE')
      )
        continue;
      const valid = inRoutes && index >= 2 ? routeSegment(directory) : kebabCase.test(directory);
      if (!valid)
        report(
          `Rename directory "${directory}" to kebab-case${inRoutes && index >= 2 ? ' or a valid Expo route segment' : ''}.`,
        );
    }

    const integration = /\.integration\.test(?:\.|$)/i.test(basename);
    const inE2e = parts[0] === 'tests' && parts[1] === 'e2e';
    const e2e = /\.e2e(?:\.|$)/i.test(basename) || (inE2e && /\.ya?ml$/i.test(basename));

    if (inRoutes && (integration || e2e)) {
      report('Move tests outside src/app so Expo Router does not load them as routes.');
    } else if (integration) {
      const name = /^(.*)\.integration\.test\.tsx?$/.exec(basename)?.[1];
      if (parts[0] !== 'tests' || parts[1] !== 'integration' || !camelCase.test(name ?? '')) {
        report('Use <camelCase>.integration.test.ts or .tsx under tests/integration/.');
      }
    } else if (e2e) {
      const name = /^(.*)\.e2e\.ya?ml$/.exec(basename)?.[1];
      if (!inE2e || !kebabCase.test(name ?? '')) {
        report('Use <kebab-case>.e2e.yaml or .yml under tests/e2e/.');
      }
    } else if (!inRoutes && environmentFile.test(basename)) {
      // parseEnv handles comments, export prefixes and multiline values. Only keys are reported.
      for (const key of Object.keys(parseEnv(readText(file)))) {
        if (!upperSnakeCase.test(key))
          report(`Rename environment variable "${key}" to UPPER_SNAKE_CASE.`);
      }
    } else if (inRoutes || sourceExtension.test(basename)) {
      if (
        !rootConfig.test(file) &&
        file !== 'scripts/verify-eslint.cjs' &&
        file !== 'scripts/fixtures/dev-workflow/mock-gh.cjs'
      ) {
        validateSource(file, basename, inRoutes, tracked, readText, report);
      }
    } else if (imageExtension.test(basename)) {
      if (!kebabCase.test(posix.parse(basename).name)) report('Use a kebab-case image filename.');
    } else if (basename.endsWith('.md') && file !== '.github/pull_request_template.md') {
      if (!upperSnakeCase.test(posix.parse(basename).name))
        report('Use an UPPER_SNAKE_CASE documentation filename.');
    }
  }
  return errors;
}

function main() {
  const root = new URL('../', import.meta.url);
  try {
    const files = execFileSync('git', ['ls-files', '--cached', '-z'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean);
    const errors = validateNames(files, (file) =>
      readFileSync(posix.join(fileURLToPath(root), file), 'utf8'),
    );
    if (errors.length > 0) {
      process.stderr.write(`Naming validation failed:\n${errors.join('\n')}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write('Naming validation passed.\n');
    }
  } catch (error) {
    process.stderr.write(
      `Unable to validate tracked names: ${error.code ?? error.name}. Check Git and restore or stage removed files.\n`,
    );
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
)
  main();
