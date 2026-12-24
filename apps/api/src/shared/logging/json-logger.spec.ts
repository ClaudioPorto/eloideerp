import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JsonLogger } from './json-logger.ts';

let lines: string[];

beforeEach(() => {
  lines = [];
  const write = (chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(write);
  vi.spyOn(process.stderr, 'write').mockImplementation(write);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const onlyRecord = () => {
  expect(lines).toHaveLength(1);
  return JSON.parse(lines[0] ?? '') as Record<string, unknown>;
};

it('grava uma linha de JSON com o contexto', () => {
  new JsonLogger().log({ event: 'request', status: 200 }, 'HTTP');
  expect(onlyRecord()).toMatchObject({
    level: 'log',
    context: 'HTTP',
    message: { event: 'request', status: 200 },
  });
});

it('de um erro grava tipo, código, causa e linhas de chamada, sem a mensagem', () => {
  const cause = new TypeError('valor 1234.56 inválido');
  const error = Object.assign(
    new Error('a chave (email)=(maria@exemplo.com)\njá existe', { cause }),
    {
      code: 'P2002',
      detail: 'maria@exemplo.com',
    },
  );
  new JsonLogger().error(error);

  const record = onlyRecord();
  expect(record).toMatchObject({
    message: 'Erro inesperado',
    error: { name: 'Error', code: 'P2002', cause: { name: 'TypeError' } },
  });
  expect((record.error as { stack: string[] }).stack[0]).toMatch(/^at .*json-logger\.spec\.ts/);
  expect(lines[0]).not.toMatch(/maria|já existe|1234/);
});

it('mantém o texto do sistema quando o erro vem junto', () => {
  new JsonLogger().error('Falha ao enviar e-mail', new Error('550 maria@exemplo.com'), 'Mailer');
  expect(onlyRecord()).toMatchObject({ message: 'Falha ao enviar e-mail', context: 'Mailer' });
  expect(lines[0]).not.toContain('maria');
});

it('tira a mensagem de uma pilha recebida como texto', () => {
  const { stack } = new Error('maria@exemplo.com');
  new JsonLogger().error('Falha', stack, 'Teste');
  expect(onlyRecord().stack).toEqual(
    expect.arrayContaining([expect.stringMatching(/json-logger\.spec\.ts/)]),
  );
  expect(lines[0]).not.toContain('maria');
});
