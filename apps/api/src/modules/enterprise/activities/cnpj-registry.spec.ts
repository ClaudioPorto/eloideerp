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
      razao_social: 'PESSOA  FICTICIA 52998224725',
      nome_fantasia: '',
      opcao_pelo_mei: true,
      data_opcao_pelo_mei: '2024-03-15',
      qsa: [{ nome_socio: 'Pessoa Fictícia' }],
    },
  ],
  sem: [200, { cnae_fiscal: 9602501, cnaes_secundarios: [{ codigo: 0, descricao: '' }] }],
  fora_do_mei: [
    200,
    {
      cnae_fiscal: 4923002,
      razao_social: 'TRANSPORTES 2000 LTDA',
      nome_fantasia: 'Loja 24',
      opcao_pelo_mei: false,
      data_opcao_pelo_mei: '2009-07-01',
    },
  ],
  trocado: [200, { cnae_fiscal: 4923002, razao_social: 1, data_opcao_pelo_mei: 'ontem' }],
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

const UNKNOWN = { legalName: null, tradeName: null, isMei: null, meiSince: null };

it.each([
  [
    'completo',
    {
      status: 'found',
      codes: ['0111301', '4930201'],
      // Sem o CPF que havia no nome.
      company: { ...UNKNOWN, legalName: 'PESSOA FICTICIA', isMei: true, meiSince: '2024-03-15' },
    },
  ],
  ['sem', { status: 'found', codes: ['9602501', '0000000'], company: UNKNOWN }],
  [
    'fora_do_mei',
    {
      status: 'found',
      codes: ['4923002'],
      company: {
        ...{ legalName: 'TRANSPORTES 2000 LTDA', tradeName: 'Loja 24' },
        ...{ isMei: false, meiSince: null },
      },
    },
  ],
  ['trocado', { status: 'found', codes: ['4923002'], company: UNKNOWN }],
  ['inexistente', { status: 'not-found' }],
  ['recusado', { status: 'not-found' }],
  ['fora', { status: 'unavailable' }],
  ['estranho', { status: 'unavailable' }],
])('resposta %s', async (cnpj, expected) => {
  expect(await registry.find(cnpj)).toEqual(expected);
});

it('sem conexão ou desligada, fica indisponível', async () => {
  // A porta 1 não aceita conexões.
  expect(await withUrl('http://127.0.0.1:1').find('x')).toEqual({ status: 'unavailable' });
  expect(await withUrl('off').find('x')).toEqual({ status: 'unavailable' });
});
