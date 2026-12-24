import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const storage = new AsyncLocalStorage<string>();

/** Dá um identificador novo a cada requisição. O valor enviado pelo cliente é ignorado. */
export function requestIdMiddleware(
  _request: Request,
  response: Response,
  next: NextFunction,
): void {
  const id = randomUUID();
  response.setHeader('X-Request-Id', id);
  storage.run(id, next);
}

/** Identificador da requisição atual, ou `undefined` fora de uma requisição. */
export function activeRequestId(): string | undefined {
  return storage.getStore();
}

/** Identificador da requisição atual. Fora de uma requisição, gera um novo. */
export function currentRequestId(): string {
  return activeRequestId() ?? randomUUID();
}
