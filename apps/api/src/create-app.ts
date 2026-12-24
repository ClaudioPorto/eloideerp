import { type LoggerService, type LogLevel, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.ts';
import type { AppConfig } from './shared/config/config.ts';
import { JsonLogger } from './shared/logging/json-logger.ts';

/** Em produção, uma linha de JSON por registro. No desenvolvimento, texto legível. */
function appLogger(config: AppConfig): LoggerService | LogLevel[] | false {
  if (config.NODE_ENV === 'test') return false;
  return config.NODE_ENV === 'production' ? new JsonLogger() : ['log', 'warn', 'error'];
}

/** Monta a aplicação sem abrir porta. */
export async function createApp(config: AppConfig): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: appLogger(config),
    abortOnError: false,
  });
  return configureApp(app, config);
}

/** O servidor e os testes usam a mesma configuração. */
export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): NestExpressApplication {
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: config.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();

  if (config.NODE_ENV !== 'production') {
    const document = new DocumentBuilder().setTitle('EloideERP API').setVersion('1').build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, document));
  }
  return app;
}
