import { describe, expect, it } from 'vitest';
import type { ReadItem } from './invoice-reader/types';
import {
  draftItems,
  findSupplier,
  parseNoteQuantity,
  splitInstallments,
  stockEntry,
  sumItems,
  unitsEachOf,
} from './purchase-invoices';
import type { Contact, Product, PurchaseInvoice } from './session';

const contact = (id: string, name: string, document: string | null, archived = false) =>
  ({ id, name, document, archived }) as Contact;

const product = (id: string, name: string, suppliers: object[] = []) =>
  ({ id, name, unit: 'UNIT', suppliers }) as unknown as Product;

const item = (data: Partial<ReadItem> = {}): ReadItem => ({
  ...{ code: '789', description: 'REFRIG LATA', unit: 'CX', quantity: '2', total: '97.50' },
  ...{ isService: false, isDoubtful: false },
  ...data,
});

it('acha o fornecedor pelo documento e, sem ele no cadastro, pelo nome', () => {
  const contacts = [
    contact('antigo', 'Atacado', '11222333000181', true),
    contact('filial', 'Atacado Fictício', '11222333000262'),
    contact('nome', 'ATACADO FICTICIO LTDA.', null),
  ];
  const find = (name: string | null, document: string | null) =>
    findSupplier(contacts, { name, document, email: null, phone: null })?.id;
  expect(find('Outro nome', '11222333000262')).toBe('filial');
  expect(find('Atacado Fictício Ltda', '11222333000181')).toBe('nome');
  // O mesmo nome com outro CNPJ é outra empresa.
  expect(find('Atacado Fictício', '11222333000181')).toBeUndefined();
  expect(find(null, null)).toBeUndefined();
});

describe('itens', () => {
  const none = { products: [], invoices: [], supplierId: undefined };

  it('prepara o cadastro do que é novo, com a unidade da nota', () => {
    const [box, cheese, service] = draftItems(
      [
        item({ description: 'REFRIG LATA 350ML C/12' }),
        item({ description: 'QUEIJO', unit: 'Kg', quantity: '1.5' }),
        item({ description: 'Entrega', unit: null, isService: true }),
      ],
      none,
    );
    expect(box).toMatchObject({
      ...{ choice: 'new', name: 'REFRIG LATA 350ML C/12', kind: 'PRODUCT' },
      ...{ unitsEach: '12', productUnit: 'UNIT', quantity: '2', total: '97,50' },
    });
    expect(cheese).toMatchObject({ unitsEach: '1', productUnit: 'KILOGRAM', quantity: '1,5' });
    expect(service).toMatchObject({ kind: 'SERVICE', productUnit: 'UNIT' });
  });

  it.each([
    ['AGUA CX 24 UN', '24'],
    ['CERVEJA 12X350ML', '12'],
    ['LEITE CX 1 L', '1'],
    ['CAFE PCT 500 G', '1'],
    ['PARAFUSO', '1'],
  ])('%s: %s em cada caixa', (description, unitsEach) => {
    expect(draftItems([item({ description })], none)[0]!.unitsEach).toBe(unitsEach);
  });

  it('repete a escolha da última nota do fornecedor e, sem ela, usa o nome', () => {
    const can = product('lata', 'Refrigerante lata');
    const past = {
      cancelled: false,
      supplier: { id: 'atacado' },
      items: [
        { code: '789', description: 'x', unit: 'CX', unitsEach: '12', product: { id: 'lata' } },
      ],
    } as PurchaseInvoice;
    const read = (invoices: PurchaseInvoice[], data = {}, supplierId = 'atacado') =>
      draftItems([item(data)], { products: [can], invoices, supplierId })[0]!;
    expect(read([past])).toMatchObject({ choice: 'lata', unitsEach: '12' });
    expect(read([past], { unit: 'UN' })).toMatchObject({ choice: 'lata', unitsEach: '1' });
    expect(read([{ ...past, cancelled: true }]).choice).toBe('new');
    expect(read([past], {}, 'outro').choice).toBe('new');
    expect(read([], { description: 'REFRIGERANTE  LATA' }).choice).toBe('lata');
  });

  it('usa a embalagem que o fornecedor já tem no cadastro', () => {
    const can = product('lata', 'Lata', [
      { id: 'atacado', package: { name: 'caixa', quantity: '12' } },
    ]);
    expect(unitsEachOf(can, 'CX', 'atacado')).toBe('12');
    expect(unitsEachOf(can, 'UN', 'atacado')).toBe('1');
    expect(unitsEachOf(can, 'CX', 'outro')).toBe('1');
  });

  it('calcula o que entra no estoque', () => {
    expect(stockEntry('2', '12', 'UNIT')).toBe('24');
    expect(stockEntry('1.5', '1', 'UNIT')).toBeNull();
    expect(stockEntry('0.5', '12', 'UNIT')).toBe('6');
    expect(stockEntry('1.2345', '1', 'KILOGRAM')).toBe('1.234');
    expect(['1,2345', '1,23456', '0', '1.000', ''].map(parseNoteQuantity)).toEqual([
      ...['1.2345', null, null, null, null],
    ]);
  });

  it('soma os valores', () => {
    expect(sumItems([{ total: '97,50' }, { total: '1.000,00' }])).toBe('1097.50');
    expect(sumItems([{ total: '97,50' }, { total: '' }])).toBeNull();
  });
});

it('divide em parcelas mensais que somam o total', () => {
  expect(splitInstallments('100.00', 3, '2025-01-31')).toEqual([
    { dueDate: '2025-01-31', amount: '33,34' },
    { dueDate: '2025-02-28', amount: '33,33' },
    { dueDate: '2025-03-31', amount: '33,33' },
  ]);
  expect(splitInstallments('100.00', 1, '')).toEqual([{ dueDate: '', amount: '100,00' }]);
});
