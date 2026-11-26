// @ts-check
import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Reglas de capas (Clean Architecture). La dependencia solo apunta hacia dentro:
 *   main → presentation → application → domain
 *   main → infrastructure → application/domain
 */
const layerRule = (/** @type {string[]} */ forbidden, /** @type {string} */ message) => ({
  'no-restricted-imports': [
    'error',
    { patterns: forbidden.map((layer) => ({ group: [`**/${layer}/**`, `../${layer}/*`], message })) },
  ],
});

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', 'data/**'] },

  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.test.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
    },
  },

  // --- Fronteras de arquitectura -------------------------------------------------
  {
    files: ['packages/*/src/domain/**/*.ts'],
    rules: layerRule(
      ['application', 'infrastructure', 'presentation', 'main'],
      'domain no depende de ninguna otra capa.',
    ),
  },
  {
    files: ['packages/*/src/application/**/*.ts'],
    rules: layerRule(
      ['infrastructure', 'presentation', 'main'],
      'application solo depende de domain (y de puertos).',
    ),
  },
  {
    files: ['packages/*/src/presentation/**/*.ts'],
    rules: layerRule(
      ['infrastructure', 'main'],
      'presentation habla con application, no con infraestructura.',
    ),
  },

  // --- Excepciones razonadas -----------------------------------------------------
  {
    // La CLI es la única que escribe en la terminal.
    files: ['packages/agent/src/presentation/cli/**/*.ts', 'packages/*/src/main/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['packages/*/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },

  prettier,
);
