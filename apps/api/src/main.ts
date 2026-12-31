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
  // A assinatura dos avisos do Stripe é conferida sobre o texto recebido, byte a byte.
  rawBody: true,
});
// Sem `await`: a Vercel só atende depois de carregar este arquivo e não avisa o fim do `listen`.
// Com ele, a API ficava presa ao iniciar.
void configureApp(app, config).listen(config.PORT);
