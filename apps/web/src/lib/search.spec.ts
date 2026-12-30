import { expect, it } from 'vitest';
import { searchData, searchScreens } from './search';
import type {
  Contact,
  Feature,
  FoundMovement,
  Product,
  PurchaseOrder,
  Quote,
  Vehicle,
} from './session';

const contact = (name: string, data: Partial<Contact> = {}): Contact => ({
  id: name,
  name,
  document: '52998224725',
  email: null,
  phone: '51991234567',
  minOrder: null,
  freight: null,
  specialty: null,
  bond: null,
  commissionRate: null,
  rentedSpace: null,
  isCustomer: true,
  isSupplier: false,
  isCollaborator: false,
  createdAt: '2026-12-01T12:00:00.000Z',
  archived: false,
  ...data,
});

const product = {
  id: 'bolo',
  name: 'Bolo de fubá',
  kind: 'PRODUCT',
  price: '30.00',
  suppliers: [{ name: 'Atacado Fictício' }],
  archived: true,
} as Product;

const quote = {
  id: 'orc',
  number: 12,
  contact: { id: 'joao', name: 'João Fictício', document: null },
  issueDate: '2026-12-20',
  items: [{ description: 'Bolo de fubá' }],
  total: '60.00',
} as Quote;

const order = {
  id: 'ped',
  number: 3,
  supplier: null,
  items: [{ name: 'Farinha' }],
  createdAt: '2026-12-26T01:00:00.000Z',
} as PurchaseOrder;

const movement: FoundMovement = {
  id: 'm',
  type: 'TITLE',
  kind: 'EXPENSE',
  description: 'Aluguel & luz',
  amount: '80.00',
  date: '2025-02-10',
  contact: null,
  cancelled: true,
};

const NOTHING = {
  ...{
    contacts: [],
    collaborators: [],
    products: [],
    vehicles: [],
    quotes: [],
    orders: [],
    movements: [],
  },
  ...{ appointments: [], agreements: [] },
};

const titles = (query: string, data: Partial<Parameters<typeof searchData>[0]>) =>
  searchData({ ...NOTHING, ...data }, query).map(({ title, results }) => [
    title,
    ...results.map((result) => result.title),
  ]);

it('separa os achados por tipo e esconde os vazios', () => {
  const data = { products: [product], quotes: [quote], orders: [order] };
  expect(titles('bolo fuba', data)).toEqual([
    ['Produtos e serviços', 'Bolo de fubá'],
    ['Orçamentos', 'Orçamento 12'],
  ]);
  expect(titles('pedido 3', data)).toEqual([['Pedidos de compra', 'Pedido 3']]);
  expect(titles('atacado', data)).toEqual([['Produtos e serviços', 'Bolo de fubá']]);
  expect(titles('nada', data)).toEqual([]);
});

it('acha o veículo pela placa, com ou sem traço', () => {
  const vehicles = [{ id: 'gol', name: 'Gol', plate: 'ABC1234', odometer: 50_000 } as Vehicle];
  for (const query of ['abc-1234', 'abc1234', 'gol']) {
    expect(titles(query, { vehicles })).toEqual([['Veículos', 'Gol']]);
  }
});

it('acha a pessoa pelo documento ou telefone, com ou sem pontuação', () => {
  const contacts = [contact('Ana'), contact('Bia', { document: null, phone: null })];
  for (const query of ['529.982', '52998224725', '99123-4567']) {
    expect(titles(query, { contacts })).toEqual([['Clientes', 'Ana']]);
  }
});

it('quem é cliente e fornecedor aparece nos dois', () => {
  expect(titles('ana', { contacts: [contact('Ana', { isSupplier: true })] })).toEqual([
    ['Clientes', 'Ana'],
    ['Fornecedores', 'Ana'],
  ]);
});

it('acha o colaborador também pelo que ele faz', () => {
  const collaborators = [contact('Bia', { specialty: 'Manicure', isCollaborator: true })];
  expect(titles('manicure', { collaborators })).toEqual([['Colaboradores', 'Bia']]);
});

it('abre o registro no mês dele, com a lista já filtrada', () => {
  const [group] = searchData({ ...NOTHING, movements: [movement] }, 'aluguel');
  expect(group).toMatchObject({
    title: 'A pagar e a receber',
    results: [
      {
        title: 'Aluguel & luz',
        detail: 'A pagar, R$\u00A080,00, 10/02/2025, Cancelado',
        href: '/financeiro/titulos?mes=2025-02&busca=Aluguel+%26+luz',
      },
    ],
  });
});

it('acha as telas que a pessoa pode abrir', () => {
  const access = { isOwner: true, capabilities: ['COMPANY', 'FINANCIAL'] as const };
  const screens = (query: string, isOwner = true, features: Feature[] = []) =>
    searchScreens({ isOwner, capabilities: [...access.capabilities], features }, query).results.map(
      ({ title }) => title,
    );
  expect(screens('fluxo')).toEqual(['Fluxo de caixa']);
  expect(screens('fluxo', false)).toEqual([]);
  expect(screens('obrigacoes')).toEqual([]);
  // Só para os ramos que usam.
  expect(screens('veiculos')).toEqual([]);
  expect(screens('estoque atual')).toEqual([]);
  expect(screens('veiculos', true, ['VEHICLES'])).toEqual(['Veículos']);
  expect(screens('estoque atual', true, ['STOCK'])).toEqual(['Estoque atual']);
});
