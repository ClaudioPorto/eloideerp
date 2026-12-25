import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { LATEST_MIGRATION } from './latest-migration.ts';

it('acompanha a migração mais nova da pasta', () => {
  const directory = resolve(import.meta.dirname, '../../../prisma/migrations');
  const names = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
  expect(LATEST_MIGRATION).toBe(names.at(-1));
});
