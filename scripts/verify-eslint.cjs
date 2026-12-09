const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { ESLint } = require('eslint');

async function verifyEslint() {
  const eslint = new ESLint({ cwd: join(__dirname, '..') });
  // The route's path puts the fixture text in the real TypeScript project and ESLint config.
  const options = { filePath: 'src/app/index.tsx' };
  const fixtureDirectory = join(__dirname, 'fixtures/eslint');
  const valid = await readFile(join(fixtureDirectory, 'valid.tsx.txt'), 'utf8');
  const invalid = await readFile(join(fixtureDirectory, 'invalid.tsx.txt'), 'utf8');

  const [validResult] = await eslint.lintText(valid, options);
  assert.deepEqual(validResult.messages, [], 'The valid fixture should have no lint findings');

  const [invalidResult] = await eslint.lintText(invalid, options);
  const expectedErrors = {
    '@eslint-community/eslint-comments/require-description': 1,
    '@typescript-eslint/ban-ts-comment': 1,
    '@typescript-eslint/naming-convention': 3,
    '@typescript-eslint/no-explicit-any': 1,
    '@typescript-eslint/no-floating-promises': 2,
    '@typescript-eslint/no-non-null-assertion': 1,
    '@typescript-eslint/no-unsafe-assignment': 1,
    '@typescript-eslint/no-unsafe-member-access': 1,
    '@typescript-eslint/no-unsafe-type-assertion': 1,
    '@typescript-eslint/no-unused-vars': 1,
    'no-console': 1,
    'no-debugger': 1,
    'no-var': 1,
    'react-hooks/exhaustive-deps': 1,
    'react-hooks/rules-of-hooks': 1,
    'react/jsx-pascal-case': 1,
  };
  const actualErrors = {};
  for (const message of invalidResult.messages) {
    assert.ok(!message.fatal && message.severity === 2, message.message);
    actualErrors[message.ruleId] = (actualErrors[message.ruleId] ?? 0) + 1;
  }
  assert.deepEqual(
    actualErrors,
    expectedErrors,
    'The invalid fixture should fail the expected rules',
  );

  for (const filePath of ['src/utils/logger.ts', 'scripts/verify-eslint.cjs']) {
    const config = await eslint.calculateConfigForFile(filePath);
    assert.equal(config.rules['no-console'][0], 0, filePath);
    assert.equal(config.rules['no-var'][0], 2, filePath);
  }
  for (const filePath of ['src/features/logger.ts', 'scripts/other.cjs']) {
    const config = await eslint.calculateConfigForFile(filePath);
    assert.equal(config.rules['no-console'][0], 2, filePath);
  }
  console.log(
    `ESLint fixtures passed. Valid fixture clean, ${invalidResult.errorCount} expected errors, ` +
      'and both console exceptions scoped to their exact paths.',
  );
}

verifyEslint().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
