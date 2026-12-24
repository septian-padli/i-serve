import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  prettier,
  globalIgnores([
    '.next/**',
    'out/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    // Git-ignored local scratch artifacts are not repository source.
    '.tmp/**',
    'next-env.d.ts',
    'src/contracts/generated/**',
    // Vendored third-party skills; their scripts are not first-party code.
    '.agents/skills/**',
  ]),
]);
