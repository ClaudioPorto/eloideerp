import { AsyncLocalStorage } from 'node:async_hooks';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

/** Modelo da rota que atendeu, como `/v1/companies/:id`. Nulo se nenhuma atendeu. */
export function routeOf(request: Request): string | null {
  const route = (request.route as { path?: unknown } | undefined)?.path;
  return typeof route === 'string' ? route : null;
}

/**
 * Registra o resultado de cada requisição. Usa o modelo da rota, como `/v1/companies/:id`, e não
 * o endereço recebido: ele pode trazer identificadores, e-mails ou links de confirmação.
 */
export function requestLogMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const startedAt = performance.now();
  // `bind` mantém o identificador da requisição, que o evento perderia.
  const record = AsyncLocalStorage.bind(() => {
    const entry = {
      event: 'request',
      method: request.method,
      route: routeOf(request),
      status: response.statusCode,
      durationMs: Math.round(performance.now() - startedAt),
      // O cliente desistiu antes do fim da resposta.
      ...(!response.writableFinished && { aborted: true }),
    };
    if (response.statusCode >= 500) logger.error(entry);
    else logger.log(entry);
  });
  response.once('close', record);
  next();
}

/** As respostas têm dados do cliente: nem o navegador nem a rede de entrega podem guardá-las. */
export function noStoreMiddleware(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  next();
}
