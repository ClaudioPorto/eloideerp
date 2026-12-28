import { addDays, formatDate, todayInBrazil } from './dates';
import { formatReais } from './money';
import {
  offerOf,
  replenish,
  type SuggestedOrder,
  type SuggestedProduction,
  suggestedTotal,
} from './purchases';
import type { Contact, Product, PurchaseOrder, Vehicle } from './session';
import { alertText, formatStock, onWay, stockAlert, usersOf } from './stock';
import { dueParts, partNeeds, wearText } from './vehicles';

/** O que pede uma ação da pessoa. Some sozinho quando ela resolve. */
export interface Notice {
  id: string;
  group: NoticeGroup;
  title: string;
  text: string;
  /** Tela que resolve. */
  href: string;
  action: string;
}

/** Na ordem em que aparecem. */
export const NOTICE_GROUPS = {
  appointment: 'Agenda',
  missing: 'Em falta',
  low: 'Estoque acabando',
  vehicle: 'Trocas nos veículos',
  production: 'Produção sugerida',
  purchase: 'Compras para você aprovar',
  late: 'Compras atrasadas',
  agreement: 'Contratos para renovar',
  registry: 'Cadastros para conferir',
};
export type NoticeGroup = keyof typeof NOTICE_GROUPS;

/** Os mesmos avisos do app (`notices.dart`). */
export function noticesOf(
  products: Product[],
  contacts: Contact[],
  orders: PurchaseOrder[],
  vehicles: Vehicle[],
  today: string,
): Notice[] {
  const { productions, orders: suggested } = replenish(products, partNeeds(vehicles));
  const toMake = new Set(productions.map(({ product }) => product.id));
  return [
    // O que se faz já vem com a quantidade sugerida, logo abaixo.
    ...stockNotices(products.filter(({ id }) => !toMake.has(id))),
    ...partNotices(vehicles),
    ...productions.map(productionNotice),
    ...suggested.map(purchaseNotice),
    ...lateNotices(products, orders, today),
    ...registryNotices(products, contacts, vehicles),
    ...fuelNotices(vehicles),
  ];
}

const productPath = (id: string) => `/vendas/produtos/${id}`;

function stockNotices(products: Product[]): Notice[] {
  const notices = products.flatMap((product): Notice[] => {
    const alert = stockAlert(product);
    if (!alert) return [];
    const { id, name, recipe } = product;
    return [
      {
        id: `estoque-${id}`,
        group: alert === 'LOW' ? 'low' : 'missing',
        title: name,
        text: `${alertText(alert, product)}${onWay(product)}.`,
        href: productPath(id),
        action: recipe ? 'Produzir ou ver o estoque' : 'Ver o estoque',
      },
    ];
  });
  return [
    ...notices.filter(({ group }) => group === 'missing'),
    ...notices.filter(({ group }) => group === 'low'),
  ];
}

const vehiclePath = (id: string) => `/vendas/veiculos/${id}`;

const partNotices = (vehicles: Vehicle[]) =>
  dueParts(vehicles).map(({ vehicle, part }): Notice => ({
    id: `troca-${part.id}`,
    group: 'vehicle',
    title: `${part.name}, ${vehicle.name}`,
    text: `${wearText(part)}.`,
    href: vehiclePath(vehicle.id),
    action: 'Registrar a troca',
  }));

/** Sem o combustível, o custo por km e o lucro das viagens não saem. */
const fuelNotices = (vehicles: Vehicle[]) =>
  vehicles
    .filter(({ archived, costPerKm }) => !archived && costPerKm === null)
    .map(({ id, name }): Notice => ({
      id: `combustivel-${id}`,
      group: 'registry',
      title: name,
      text: 'Falta quantos km faz por litro ou o preço do combustível: sem isso, não há custo por km.',
      href: vehiclePath(id),
      action: 'Ver o veículo',
    }));

function productionNotice({ product, quantity }: SuggestedProduction): Notice {
  const { id, name, unit } = product;
  const alert = stockAlert(product);
  return {
    id: `producao-${id}`,
    group: 'production',
    title: name,
    text: [
      ...(alert ? [`${alertText(alert, product)}${onWay(product)}.`] : []),
      quantity ? `Sugestão: fazer ${formatStock(quantity, unit)}.` : 'Diga quanto quer fazer.',
    ].join(' '),
    href: productPath(id),
    action: 'Registrar a produção',
  };
}

function purchaseNotice({ supplier, items }: SuggestedOrder): Notice {
  const total = suggestedTotal(items);
  const names = items.map(({ product }) => product.name).join(', ');
  return {
    id: `compra-${supplier?.id ?? 'nenhum'}`,
    group: 'purchase',
    title: supplier ? `Comprar de ${supplier.name}` : 'Comprar sem fornecedor definido',
    text: total ? `${names}. Previsto: ${formatReais(total)}.` : `${names}.`,
    href: `/vendas/compras/nova?fornecedor=${supplier?.id ?? 'nenhum'}`,
    action: 'Conferir o pedido',
  };
}

/** Passou do prazo do item mais demorado. Sem prazo cadastrado, não há como saber. */
function lateNotices(products: Product[], orders: PurchaseOrder[], today: string): Notice[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  return orders.flatMap(({ id, number, status, supplier, items, createdAt }): Notice[] => {
    if (status !== 'OPEN') return [];
    const days = items.flatMap(({ productId }) => {
      const product = byId.get(productId);
      return (product && offerOf(product, supplier?.id)?.deliveryDays) ?? [];
    });
    if (days.length === 0) return [];
    const expected = addDays(todayInBrazil(new Date(createdAt)), Math.max(...days));
    if (expected >= today) return [];
    return [
      {
        id: `atraso-${id}`,
        group: 'late',
        title: `Pedido ${number}, ${supplier!.name}`,
        text: `Devia ter chegado em ${formatDate(expected)}.`,
        href: `/vendas/compras/${id}`,
        action: 'Ver o pedido',
      },
    ];
  });
}

/** Um aviso por cadastro, com tudo o que há para conferir nele. */
function registryNotices(products: Product[], contacts: Contact[], vehicles: Vehicle[]): Notice[] {
  const inVehicles = new Set(
    vehicles.flatMap(({ parts }) => parts.flatMap(({ product }) => product?.id ?? [])),
  );
  const active = new Set(contacts.filter(({ archived }) => !archived).map(({ id }) => id));
  const archived = new Map(
    products.filter((product) => product.archived).map(({ id, name }) => [id, name]),
  );
  return products.flatMap((product): Notice[] => {
    if (product.archived) return [];
    const problems = problemsOf(product, products, active, archived, inVehicles);
    if (problems.length === 0) return [];
    return [
      {
        id: `cadastro-${product.id}`,
        group: 'registry',
        title: product.name,
        text: problems.join(' '),
        href: productPath(product.id),
        action: 'Ver o cadastro',
      },
    ];
  });
}

function problemsOf(
  { id, kind, forSale, recipe, tracksStock, stock, supplier }: Product,
  products: Product[],
  activeContacts: Set<string>,
  archived: Map<string, string>,
  inVehicles: Set<string>,
): string[] {
  const inactive = (recipe?.items ?? []).flatMap(({ productId }) => archived.get(productId) ?? []);
  const isBought = kind === 'PRODUCT' && !recipe;
  return [
    ...(inactive.length > 0
      ? [`A ficha técnica usa cadastro inativo: ${inactive.join(', ')}.`]
      : []),
    ...(isBought && stock !== null && !supplier
      ? ['Sem fornecedor: as compras não sabem de quem pedir.']
      : []),
    ...(supplier && !activeContacts.has(supplier.id)
      ? [`O fornecedor ${supplier.name} está inativo.`]
      : []),
    ...(isBought && forSale && tracksStock && stock === null
      ? ['É vendido, mas você ainda não disse quanto tem em estoque.']
      : []),
    ...(!forSale && usersOf(products, id).length === 0 && !inVehicles.has(id)
      ? ['Não é vendido nem está em nenhuma ficha técnica ou veículo.']
      : []),
  ];
}
