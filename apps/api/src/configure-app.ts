import { type LoggerService, type LogLevel, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { AppConfig } from './shared/config/config.ts';
import { JsonLogger } from './shared/logging/json-logger.ts';

/** Em produção, uma linha de JSON por registro. No desenvolvimento, texto legível. */
export function appLogger(config: AppConfig): LoggerService | LogLevel[] | false {
  if (config.NODE_ENV === 'test') return false;
  return config.NODE_ENV === 'production' ? new JsonLogger() : ['log', 'warn', 'error'];
}

/**
 * O proxy do Next reaproveita conexões ociosas sem prazo. Se a API as fecha primeiro (o Node usa 6 s),
 * o pedido que sai nesse instante cai com ECONNRESET, por exemplo "Sair da conta".
 */
const KEEP_ALIVE_MS = 10 * 60_000;

/** O extrato do banco de um mês cheio passa dos 100 kB do padrão. */
const MAX_BODY = '1mb';

/** O servidor e os testes usam a mesma configuração. */
export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): NestExpressApplication {
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: config.WEB_ORIGIN, credentials: true });
  app.useBodyParser('json', { limit: MAX_BODY });
  app.enableShutdownHooks();
  app.getHttpServer().keepAliveTimeout = KEEP_ALIVE_MS;

  if (config.NODE_ENV !== 'production') {
    const document = new DocumentBuilder().setTitle('EloideERP API').setVersion('1').build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, document));
  }
  return app;
}
