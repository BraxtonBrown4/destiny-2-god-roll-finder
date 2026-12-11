const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const tseslint = require('typescript-eslint');
const eslintComments = require('@eslint-community/eslint-plugin-eslint-comments');
const jsdoc = require('eslint-plugin-jsdoc');

const identifierNaming = [
  { selector: ['variable', 'parameter', 'classProperty', 'classMethod'], format: ['camelCase'] },
  { selector: 'variable', modifiers: ['const', 'global'], format: ['camelCase', 'UPPER_CASE'] },
  { selector: 'typeLike', format: ['PascalCase'] },
];

module.exports = defineConfig([
  globalIgnores(['.expo/', 'expo-env.d.ts', 'dist/', 'web-build/', 'android/', 'ios/']),
  expoConfig,
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: __dirname },
    },
    rules: {
      '@typescript-eslint/naming-convention': [
        'error',
        ...identifierNaming,
        { selector: 'function', format: ['camelCase'] },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { args: 'all', caughtErrors: 'all' }],
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description' },
      ],
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
    },
  },
  {
    files: ['**/*.tsx'],
    rules: {
      // JSX component declarations can be functions or function-valued variables.
      '@typescript-eslint/naming-convention': [
        'error',
        ...identifierNaming,
        { selector: 'function', format: ['camelCase', 'PascalCase'] },
        { selector: 'variable', types: ['function'], format: ['camelCase', 'PascalCase'] },
      ],
    },
  },
  {
    files: [
      'src/features/*/index.{ts,tsx}',
      'src/{hooks,services,repositories,database,utils}/**/*.{ts,tsx}',
    ],
    ignores: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
    plugins: { jsdoc },
    settings: { jsdoc: { mode: 'typescript' } },
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          contexts: ['TSInterfaceDeclaration', 'TSTypeAliasDeclaration'],
          enableFixer: false,
          publicOnly: { cjs: false },
          require: {
            FunctionDeclaration: true,
            FunctionExpression: true,
            ArrowFunctionExpression: true,
          },
        },
      ],
      'jsdoc/require-description': [
        'error',
        {
          contexts: [
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
            'FunctionDeclaration',
            'FunctionExpression',
            'ArrowFunctionExpression',
          ],
          publicOnly: { cjs: false },
        },
      ],
    },
  },
  {
    plugins: { '@eslint-community/eslint-comments': eslintComments },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
      'no-debugger': 'error',
      'no-console': 'error',
      'react/jsx-pascal-case': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
    },
  },
  {
    files: ['eslint.config.cjs', 'scripts/verify-eslint.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { __dirname: 'readonly' },
    },
  },
  {
    files: ['src/utils/logger.ts', 'scripts/verify-eslint.cjs'],
    rules: { 'no-console': 'off' },
  },
]);
