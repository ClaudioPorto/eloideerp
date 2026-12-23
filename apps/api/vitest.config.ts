import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// O SWC gera os metadados de decorators usados pelo NestJS.
const plugins = [swc.vite({ module: { type: 'es6' } })];

export default defineConfig({
  test: {
    projects: [
      { plugins, test: { name: 'unit', include: ['src/**/*.spec.ts'] } },
      { plugins, test: { name: 'integration', include: ['test/**/*.integration.spec.ts'] } },
    ],
  },
});
