import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      // Mevcut kod tabanındaki legacy stiller; yeni security kuralları typecheck ve birim testleriyle ayrıca doğrulanır.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@next/next/no-img-element': 'off',
      'react-hooks/exhaustive-deps': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react/no-unescaped-entities': 'off',
      'prefer-const': 'off',
    },
  },
  globalIgnores([
    '.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'node_modules/**',
    'yedek-*/**', 'cache/**', '.cache/**', 'docs/**', '**/*.zip', 'public/sw.js',
  ]),
]);
