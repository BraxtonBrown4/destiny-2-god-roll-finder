import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { validateArchitecture } from './checkArchitecture.mjs';

const root = '/project';
const compilerOptions = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  paths: { '@/*': ['./src/*'] },
  pathsBasePath: root,
};

function validate(files) {
  return validateArchitecture(Object.keys(files), (file) => files[file], {
    root,
    compilerOptions,
  });
}

test('accepts downward dependencies, Expo Router exceptions and tests in approved locations', () => {
  assert.deepEqual(
    validate({
      'src/app/_layout.tsx': "import { Stack } from 'expo-router';",
      'src/app/+not-found.tsx': "export { default } from '../components/NotFound';",
      'src/app/+native-intent.tsx': '',
      'src/app/+html.tsx': '',
      'src/app/+middleware.ts': '',
      'src/app/(tabs)/[weaponHash].ios.tsx':
        "export { Screen as default } from '@/features/search';",
      'src/app/weapons/[weaponHash]+api.ts': "import { errorText } from '@/constants/errors';",
      'src/components/NotFound.tsx': "import { useMessage } from '../hooks/useMessage';",
      'src/hooks/useMessage.ts': "import { loadMessage } from '../services/message';",
      'src/features/search/index.ts': "export { default as Screen } from './SearchScreen';",
      'src/features/search/SearchScreen.tsx': "import { Details } from '../details';",
      'src/features/details/index.ts': "export { Details } from './Details';",
      'src/features/details/Details.tsx':
        "import { loadMessage } from '@/services/message'; const icon = require('../../../assets/icon.png');",
      'src/features/details/Details.test.tsx': "import { Details } from './Details';",
      'src/services/message.ts':
        "import 'expo-file-system/legacy'; import { readMessage } from '../repositories/message';",
      'src/repositories/message.ts': "import type { Database } from '../database/storage';",
      'src/database/storage.ts': "import { openDatabaseAsync } from 'expo-sqlite';",
      'src/constants/errors.ts': '',
      'assets/icon.png': '',
      'tests/integration/nativeStorage.integration.test.ts': "import '@/database/storage';",
      'tests/e2e/open-app.e2e.yaml': '',
    }),
    [],
  );
});

test('reports reverse direction, direct storage, route imports and cross-feature private modules', () => {
  const errors = validate({
    'src/app/index.tsx':
      "import '../repositories/message';\nimport 'expo-sqlite';\nimport './+not-found';",
    'src/app/+not-found.tsx': '',
    'src/components/Tool.tsx': "import 'expo-file-system/legacy';",
    'src/services/message.ts': "import type { Tool } from '@/components/Tool';",
    'src/repositories/message.ts': '',
    'src/features/search/index.ts': "export * from '../details/privateMessage';",
    'src/features/details/privateMessage.ts': '',
  });
  assert.equal(errors.length, 6);
  assert.ok(
    errors.includes(
      'src/app/index.tsx:1: The app layer cannot import src/repositories/message.ts.',
    ),
  );
  assert.ok(errors.includes('src/app/index.tsx:2: The app layer cannot import expo-sqlite.'));
  assert.ok(
    errors.includes('src/app/index.tsx:3: The app layer cannot import src/app/+not-found.tsx.'),
  );
  assert.ok(
    errors.some((error) => error.includes('components layer cannot import expo-file-system')),
  );
  assert.ok(
    errors.some((error) => error.includes('services layer cannot import src/components/Tool.tsx')),
  );
  assert.ok(
    errors.some((error) =>
      error.includes('public feature index instead of src/features/details/privateMessage.ts'),
    ),
  );
});

test('finds cycles through aliases, re-exports, literal dynamic imports and requires', () => {
  const errors = validate({
    'src/utils/first.ts': "export * from '@/utils/second';",
    'src/utils/second.ts': 'const load = () => import(`./third`);',
    'src/utils/third.ts': "const first = require('./first');",
  });
  assert.deepEqual(errors, [
    'Import cycle: src/utils/first.ts -> src/utils/second.ts -> src/utils/third.ts -> src/utils/first.ts.',
  ]);
});

test('checks production modules in folders with test-like names', () => {
  const files = {
    'src/services/messages.ts': "import './integration/client';",
    'src/services/integration/client.ts': "import '../../repositories/e2e/message';",
    'src/repositories/e2e/message.ts': '',
    'src/components/Message.tsx': '',
    'src/services/integration/client.test.ts': "import './client';",
  };
  assert.deepEqual(validate(files), []);

  files['src/services/integration/client.ts'] =
    "import '../../components/Message'; import '../messages';";
  assert.deepEqual(validate(files), [
    'src/services/integration/client.ts:1: The services layer cannot import src/components/Message.tsx.',
    'Import cycle: src/services/messages.ts -> src/services/integration/client.ts -> src/services/messages.ts.',
  ]);
});

test('keeps mutually exclusive platform resolution paths out of the same cycle', () => {
  assert.deepEqual(
    validate({
      'src/services/client.ios.ts': "import './transport';",
      'src/services/client.android.ts': '',
      'src/services/transport.ios.ts': '',
      'src/services/transport.android.ts': "import './client';",
    }),
    [],
  );
});

test('checks native and web variants, including type-only dependencies', () => {
  const errors = validate({
    'src/services/message.ts': "import './reader';",
    'src/services/reader.native.ts': "type Message = import('./message').Message;",
    'src/services/reader.web.ts': "export type { View } from '../components/View';",
    'src/services/reader.ts': '',
    'src/components/View.tsx': '',
  });
  assert.deepEqual(
    new Set(errors),
    new Set([
      'Import cycle: src/services/message.ts -> src/services/reader.native.ts -> src/services/message.ts.',
      'src/services/reader.web.ts:1: The services layer cannot import src/components/View.tsx.',
    ]),
  );
});

test('keeps route tests outside Expo Router and rejects production imports of test code', () => {
  const errors = validate({
    'src/app/(tabs)/index.test.ios.tsx': '',
    'src/app/manifest.integration.test.ts': '',
    'src/app/flows/open-app.e2e.yml': '',
    'src/app/__tests__/index.tsx': '',
    'src/utils/report.ts': "import './report.test';",
    'src/utils/report.test.ts': "import './report';",
  });
  assert.equal(errors.length, 5);
  for (const filename of [
    'src/app/(tabs)/index.test.ios.tsx',
    'src/app/manifest.integration.test.ts',
    'src/app/flows/open-app.e2e.yml',
    'src/app/__tests__/index.tsx',
  ]) {
    assert.ok(
      errors.includes(
        `${filename}: Move tests outside src/app so Expo Router does not load them as routes.`,
      ),
    );
  }
  assert.ok(
    errors.includes(
      'src/utils/report.ts:1: Production modules cannot import test files (src/utils/report.test.ts).',
    ),
  );
});

test('CLI uses tracked paths, reads project aliases and exits unsuccessfully on a violation', (context) => {
  const fixture = mkdtempSync(join(tmpdir(), 'check-architecture-'));
  context.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const directory of ['scripts', 'src/app', 'src/database']) {
    mkdirSync(join(fixture, directory), { recursive: true });
  }
  const validator = join(fixture, 'scripts/checkArchitecture.mjs');
  copyFileSync(new URL('./checkArchitecture.mjs', import.meta.url), validator);
  symlinkSync(
    new URL('../node_modules', import.meta.url),
    join(fixture, 'node_modules'),
    'junction',
  );
  writeFileSync(
    join(fixture, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'esnext',
        moduleResolution: 'bundler',
        paths: { '@/*': ['./src/*'] },
      },
    }),
  );
  writeFileSync(join(fixture, 'src/app/index.tsx'), 'export default function Home() {}');
  writeFileSync(join(fixture, 'src/app/index.test.ts'), '');
  writeFileSync(join(fixture, 'src/database/storage.ts'), '');
  const git = (...args) => execFileSync('git', args, { cwd: fixture, stdio: 'pipe' });
  const run = () => spawnSync(process.execPath, [validator], { encoding: 'utf8' });
  git('init', '-q');
  git('add', 'src/app/index.tsx', 'src/database/storage.ts');
  const valid = run();
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(valid.stdout, /Architecture validation passed/);
  writeFileSync(join(fixture, 'src/app/index.tsx'), "import '@/database/storage';");
  git('add', 'src/app/index.test.ts');
  const invalid = run();
  assert.equal(invalid.status, 1, invalid.stdout);
  assert.match(invalid.stderr, /The app layer cannot import src\/database\/storage.ts/);
  assert.match(invalid.stderr, /src\/app\/index.test.ts: Move tests outside/);
});
