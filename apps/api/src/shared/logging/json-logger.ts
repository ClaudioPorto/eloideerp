import { ConsoleLogger } from '@nestjs/common';
import { activeRequestId } from '../http/request-id.ts';

const UNEXPECTED_ERROR = 'Erro inesperado';

/** Só as linhas de chamada: a primeira linha da pilha repete a mensagem do erro. */
function stackFrames(stack: unknown): string[] {
  if (typeof stack !== 'string') return [];
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^at .+:\d+:\d+\)?$/.test(line));
}

/**
 * Uma linha de JSON por registro, com o identificador da requisição.
 *
 * A mensagem original de um erro nunca é gravada: a do banco ou a do servidor de e-mail pode
 * citar nome, e-mail ou valor. Ficam o tipo, o código e as linhas de chamada.
 */
export class JsonLogger extends ConsoleLogger {
  constructor() {
    super({ json: true, logLevels: ['log', 'warn', 'error', 'fatal'] });
  }

  protected override getJsonLogObject(
    message: unknown,
    options: Parameters<ConsoleLogger['getJsonLogObject']>[1],
  ): ReturnType<ConsoleLogger['getJsonLogObject']> {
    const { error, errorStack, ...rest } = options;
    // O Nest usa a mensagem do erro quando ele é o próprio registro.
    const isErrorMessage = error !== undefined && message === error.message;
    const record = super.getJsonLogObject(isErrorMessage ? UNEXPECTED_ERROR : message, rest);
    const requestId = activeRequestId();
    return {
      ...record,
      ...(requestId && { requestId }),
      ...(error && { error: this.serializeError(error) }),
      ...(errorStack !== undefined && { stack: stackFrames(errorStack) }),
    };
  }

  protected override serializeError(error: Error, depth = 0): Record<string, unknown> {
    const { code } = error as { code?: unknown };
    return {
      name: error.name,
      ...((typeof code === 'string' || typeof code === 'number') && { code }),
      stack: stackFrames(error.stack),
      ...(error.cause instanceof Error &&
        depth < 3 && { cause: this.serializeError(error.cause, depth + 1) }),
    };
  }
}
