import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Correctness rules only; formatting is not linted
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'data/**', '.claude/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', {
        // "_name" marks a value that is deliberately unused, e.g. a field left out with a rest spread
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      }],
    },
  },
  {
    files: ['server/**/*.ts', '*.{js,mjs}', 'client/vite.config.ts', 'client/vitest.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['client/{src,test}/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    // The two classic hook rules; the plugin's newer presets also enforce React Compiler constraints
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
);
