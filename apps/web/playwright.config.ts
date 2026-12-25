import { defineConfig } from '@playwright/test';

/** Exige `pnpm build`, banco migrado e Mailpit antes. Larguras mínimas definidas no Prompt Mestre. */
export default defineConfig({
  testDir: 'e2e',
  // O teste principal percorre o sistema inteiro; o padrão de 30 s é pouco em máquina lenta.
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:3000' },
  webServer: [
    {
      command: 'pnpm --filter @eloide/api start',
      url: 'http://localhost:3001/v1/health/ready',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm start',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
    },
  ],
  projects: [
    { name: 'celular-360', use: { viewport: { width: 360, height: 740 } } },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
});
