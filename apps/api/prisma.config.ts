import { defineConfig } from 'prisma/config';
import { loadLocalEnv } from './src/shared/config/load-env.ts';

loadLocalEnv();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` não acessa o banco e funciona sem a variável definida.
  datasource: { url: process.env.MIGRATION_DATABASE_URL ?? '' },
});
