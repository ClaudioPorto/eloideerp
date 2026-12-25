import { Inject, Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { DatabaseService } from '../../../shared/database/database.service.ts';
import { keepAliveUntil } from '../../../shared/http/keep-alive.ts';
import { activeRequestId } from '../../../shared/http/request-id.ts';
import { routeOf } from '../../../shared/http/request-log.ts';

const RETENTION = 30 * 24 * 60 * 60 * 1000;

/**
 * Guarda no banco as respostas com erro do servidor, porque a Vercel gratuita apaga os logs em
 * uma hora. As rotas de saúde ficam de fora: a verificação automática já lê a resposta delas.
 */
@Injectable()
export class ServerErrorMiddleware implements NestMiddleware {
  readonly #logger = new Logger(ServerErrorMiddleware.name);

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const requestId = activeRequestId();
    response.once('finish', () => {
      const route = routeOf(request);
      if (!requestId || response.statusCode < 500 || route?.startsWith('/v1/health/')) return;
      const { method } = request;
      keepAliveUntil(this.#record({ requestId, method, route, status: response.statusCode }));
    });
    next();
  }

  async #record(data: {
    requestId: string;
    method: string;
    route: string | null;
    status: number;
  }): Promise<void> {
    const { serverError } = this.database.operation;
    try {
      await serverError.create({ data });
      await serverError.deleteMany({
        where: { occurredAt: { lt: new Date(Date.now() - RETENTION) } },
      });
    } catch (error) {
      // Com o banco fora do ar, é a verificação de saúde que avisa.
      this.#logger.error('O erro do servidor não foi guardado', error);
    }
  }
}
