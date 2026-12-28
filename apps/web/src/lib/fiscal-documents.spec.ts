import { expect, it } from 'vitest';
import {
  documentTitle,
  emitterFields,
  formatAccessKey,
  formatServiceCode,
  itemsFor,
  suggestKind,
} from './fiscal-documents';
import type { FiscalDocument, Product, Quote } from './session';

const products = [
  { id: 'peca', kind: 'PRODUCT' },
  { id: 'conserto', kind: 'SERVICE' },
] as Product[];

const item = (description: string, productId: string | null) => ({
  description,
  productId,
  quantity: '1',
  unitPrice: '10.00',
  total: '10.00',
});

const sale = (items: Quote['items'], document: string | null = null) =>
  ({ items, contact: { id: 'ana', name: 'Ana', document } }) as Quote;

it('sugere o tipo da nota pelo que foi vendido', () => {
  const part = item('Peça', 'peca');
  expect(suggestKind(sale([part, item('Conserto', 'conserto')]), products)).toBe('NFSE');
  expect(suggestKind(sale([item('Digitado', null)]), products)).toBe('NFSE');
  expect(suggestKind(sale([part], '52998224725'), products)).toBe('NFCE');
  expect(suggestKind(sale([part], '11222333000181'), products)).toBe('NFE');
});

it('separa o que vai em cada nota, e o que foi digitado entra nas duas', () => {
  const [part, repair, typed] = [
    item('Peça', 'peca'),
    item('Conserto', 'conserto'),
    item('Digitado', null),
  ];
  const quote = sale([part, repair, typed]);
  expect(itemsFor('NFSE', quote, products)).toEqual({ included: [repair, typed], left: [part] });
  expect(itemsFor('NFCE', quote, products)).toEqual({ included: [part, typed], left: [repair] });
});

it('mostra os códigos como na nota', () => {
  expect(formatServiceCode('140101')).toBe('14.01.01');
  expect(formatAccessKey('123456789')).toBe('1234 5678 9');
  expect(documentTitle({ kind: 'NFSE', number: '42' })).toBe('NFS-e 42');
  expect(documentTitle({ kind: 'NFE', number: null })).toBe('NF-e em rascunho');
});

it('prepara os dados para copiar, sem os que faltam', () => {
  const document = {
    kind: 'NFSE',
    contact: { id: 'ana', name: 'Ana Fictícia', document: '52998224725' },
    competenceDate: '2026-12-20',
    serviceCode: '140101',
    discount: '10.00',
    notes: null,
    items: [
      { ...item('Visita', null), unitPrice: '50.00', total: '50.00' },
      { ...item('Conserto', 'conserto'), quantity: '1.5', unitPrice: '1000.00', total: '1500.00' },
    ],
  } as FiscalDocument;
  expect(emitterFields(document, { email: null })).toEqual([
    { label: 'Data da prestação do serviço', value: '20/12/2026' },
    { label: 'CPF ou CNPJ do cliente', value: '529.982.247-25' },
    { label: 'Nome do cliente', value: 'Ana Fictícia' },
    { label: 'Código do serviço', value: '14.01.01' },
    {
      label: 'Descrição do serviço',
      value: 'Visita: R$ 50,00\nConserto: 1,5 x R$ 1.000,00 = R$ 1.500,00',
    },
    { label: 'Valor do serviço', value: '1.550,00' },
    { label: 'Desconto incondicionado', value: '10,00' },
  ]);
});
