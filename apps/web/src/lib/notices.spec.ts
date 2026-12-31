import { expect, it } from 'vitest';
import { noticesOf } from './notices';
import type { Contact, Product, PurchaseOrder, Vehicle } from './session';
import { vehicle } from './vehicles.spec-data';

const TODAY = '2026-12-26';

const market = { id: 'mercado', name: 'Mercado' };

const product = (id: string, data: Partial<Product> = {}): Product => ({
  id,
  name: id,
  kind: 'PRODUCT',
  forSale: true,
  price: null,
  cost: null,
  profitPercent: null,
  costing: { unit: null, items: [] },
  tracksStock: true,
  unit: 'KILOGRAM',
  content: null,
  literWeight: null,
  minStock: null,
  stock: '10',
  onOrder: '0',
  forecast: null,
  createdAt: '2026-12-01T12:00:00.000Z',
  supplier: market,
  suppliers: [
    { ...market, package: null, price: '2.00', minQuantity: null, deliveryDays: 3, quality: null },
  ],
  archived: false,
  recipe: null,
  ...data,
});

const contact = (archived = false): Contact => ({
  ...market,
  document: null,
  email: null,
  phone: null,
  minOrder: null,
  freight: null,
  specialty: null,
  bond: null,
  commissionRate: null,
  rentedSpace: null,
  isCustomer: false,
  isSupplier: true,
  isCollaborator: false,
  createdAt: '2026-12-01T12:00:00.000Z',
  archived,
});

const order = (createdAt: string, data: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: 'pedido',
  number: 7,
  status: 'OPEN',
  supplier: market,
  notes: null,
  freight: null,
  items: [
    {
      productId: 'farinha',
      name: 'farinha',
      unit: 'KILOGRAM',
      quantity: '5',
      package: null,
      price: null,
      receivedQuantity: null,
    },
  ],
  expense: null,
  createdAt,
  receivedAt: null,
  invoice: null,
  ...data,
});

const recipe = (productId: string) => ({ yield: '1', items: [{ productId, quantity: '1' }] });

/** Só o grupo, o título e o texto. */
const summary = (
  products: Product[],
  orders: PurchaseOrder[] = [],
  contacts = [contact()],
  vehicles: Vehicle[] = [],
) =>
  noticesOf(products, contacts, orders, vehicles, TODAY).map(
    ({ group, title, text }) => `${group}: ${title}: ${text}`,
  );

it('não avisa nada quando está tudo em dia', () => {
  expect(summary([product('farinha')])).toEqual([]);
});

it('separa o que falta do que está acabando e junta a compra por fornecedor', () => {
  expect(
    summary([
      product('açúcar', { stock: '1', minStock: '2' }),
      product('farinha', { stock: '-2', minStock: '1' }),
    ]),
  ).toEqual([
    'missing: farinha: Falta: 2 kg.',
    'low: açúcar: Está acabando: 1 kg.',
    // Cobre a falta e deixa o dobro do aviso: 3 kg de açúcar e 4 kg de farinha, a R$ 2,00.
    'purchase: Comprar de Mercado: açúcar, farinha. Previsto: R$\u00A014,00.',
  ]);
});

it('diz o que já está a caminho', () => {
  expect(summary([product('farinha', { stock: '1', minStock: '2', onOrder: '5' })])).toEqual([
    'low: farinha: Está acabando: 1 kg, 5 kg a caminho.',
  ]);
});

it('o que tem ficha técnica se produz, não se compra', () => {
  const cake = product('bolo', { stock: '0', minStock: '1', recipe: recipe('farinha') });
  expect(summary([cake, product('farinha')])).toEqual([
    'production: bolo: Acabou. Sugestão: fazer 2 kg.',
  ]);
});

it('avisa da compra que passou do prazo de entrega', () => {
  const products = [product('farinha')];
  expect(summary(products, [order('2026-12-22T15:00:00.000Z')])).toEqual([
    'late: Pedido 7, Mercado: Devia ter chegado em 25/12/2026.',
  ]);
  // Ainda chega hoje, já chegou ou não se sabe o prazo.
  expect(summary(products, [order('2026-12-23T15:00:00.000Z')])).toEqual([]);
  expect(summary(products, [order('2026-12-01T15:00:00.000Z', { status: 'RECEIVED' })])).toEqual(
    [],
  );
  expect(summary(products, [order('2026-12-01T15:00:00.000Z', { supplier: null })])).toEqual([]);
});

it('junta em um aviso o que há para conferir em cada cadastro', () => {
  const old = product('fermento', { archived: true });
  expect(
    summary([
      old,
      product('bolo', { recipe: recipe('fermento'), stock: null }),
      product('refrigerante', { stock: null }),
      product('corante', { forSale: false, supplier: null }),
    ]),
  ).toEqual([
    'registry: bolo: A ficha técnica usa cadastro inativo: fermento.',
    'registry: refrigerante: É vendido, mas você ainda não disse quanto tem em estoque.',
    'registry: corante: Sem fornecedor: as compras não sabem de quem pedir. Não é vendido nem está em nenhuma ficha técnica ou veículo.',
  ]);
  expect(summary([product('farinha')], [], [contact(true)])).toEqual([
    'registry: farinha: O fornecedor Mercado está inativo.',
  ]);
});

it('serviço não tem estoque nem fornecedor para conferir', () => {
  expect(summary([product('entrega', { kind: 'SERVICE', stock: null, supplier: null })])).toEqual(
    [],
  );
});

it('avisa a troca de cada veículo e já sugere comprar o que ela gasta', () => {
  const tire = product('pneu', { unit: 'UNIT', stock: '1', forSale: false });
  const parts = [
    { name: 'Pneus', quantity: '4', product: tire, remainingKm: 800, daysLeft: 10 },
    { name: 'Óleo', remainingKm: -200, status: 'DUE' as const },
    { name: 'Correia', status: 'OK' as const },
  ];
  const vehicles = [vehicle(parts), vehicle(parts, { archived: true })];
  expect(summary([tire], [], undefined, vehicles)).toEqual([
    'vehicle: Óleo, Gol: Passou 200 km da hora de trocar.',
    'vehicle: Pneus, Gol: Faltam 800 km, cerca de 10 dias.',
    'purchase: Comprar de Mercado: pneu. Previsto: R$\u00A06,00.',
  ]);
});

it('avisa que falta o combustível para o custo por km', () => {
  const [first] = noticesOf([], [], [], [vehicle([], { costPerKm: null })], TODAY);
  expect(first).toMatchObject({ group: 'registry', title: 'Gol', href: '/vendas/veiculos/gol' });
});

it('não pede o saldo do que não é controlado', () => {
  expect(summary([product('gasolina', { tracksStock: false, stock: null })])).toEqual([]);
});
