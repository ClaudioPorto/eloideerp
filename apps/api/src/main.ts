import 'reflect-metadata';
// A Vercel só reconhece este arquivo como a entrada da API se ele importar `@nestjs/core`.
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.ts';
import { appLogger, configureApp } from './configure-app.ts';
import { parseConfig } from './shared/config/config.ts';
import { loadLocalEnv } from './shared/config/load-env.ts';

loadLocalEnv();
const config = parseConfig(process.env);
const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
  logger: appLogger(config),
  abortOnError: false,
});
await configureApp(app, config).listen(config.PORT);
