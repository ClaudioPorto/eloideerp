import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/config/config.ts';
import { PublicCnpjRegistry } from './cnpj-registry.ts';

/** Respostas fictícias, no formato da Minha Receita. */
const ANSWERS: Record<string, [status: number, body: unknown]> = {
  completo: [
    200,
    {
      cnae_fiscal: 111301,
      cnaes_secundarios: [{ codigo: 4930201 }, { codigo: 111301 }],
      qsa: [{ nome_socio: 'Pessoa Fictícia' }],
    },
  ],
  sem: [200, { cnae_fiscal: 9602501, cnaes_secundarios: [{ codigo: 0, descricao: '' }] }],
  inexistente: [404, { message: 'não encontrado' }],
  recusado: [400, { message: 'inválido' }],
  fora: [503, {}],
  estranho: [200, { erro: true }],
};

let server: Server;
let registry: PublicCnpjRegistry;

beforeAll(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
  server = createServer((request, response) => {
    const [status, body] = ANSWERS[request.url!.split('/').at(-1)!]!;
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  registry = withUrl(`http://127.0.0.1:${port}/cnpj`);
});

afterAll(() => server.close());

const withUrl = (CNPJ_LOOKUP_URL: string) =>
  new PublicCnpjRegistry({ CNPJ_LOOKUP_URL } as AppConfig);

it.each([
  ['completo', { status: 'found', codes: ['0111301', '4930201'] }],
  ['sem', { status: 'found', codes: ['9602501', '0000000'] }],
  ['inexistente', { status: 'not-found' }],
  ['recusado', { status: 'not-found' }],
  ['fora', { status: 'unavailable' }],
  ['estranho', { status: 'unavailable' }],
])('resposta %s', async (cnpj, expected) => {
  expect(await registry.activitiesOf(cnpj)).toEqual(expected);
});

it('sem conexão ou desligada, fica indisponível', async () => {
  // A porta 1 não aceita conexões.
  expect(await withUrl('http://127.0.0.1:1').activitiesOf('x')).toEqual({ status: 'unavailable' });
  expect(await withUrl('off').activitiesOf('x')).toEqual({ status: 'unavailable' });
});
