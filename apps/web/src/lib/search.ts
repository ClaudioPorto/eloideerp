import { agendaPath } from './agenda';
import { agreementCode } from './agreements';
import { formatDate, todayInBrazil } from './dates';
import { formatDocument, formatPhone } from './document';
import { formatReais } from './money';
import { type Access, areasFor } from './screens';
import type {
  Agreement,
  Appointment,
  Contact,
  FoundMovement,
  Product,
  PurchaseOrder,
  Quote,
  Vehicle,
} from './session';
import { matches } from './table';
import { formatKm, formatPlate } from './vehicles';

export interface SearchResult {
  id: string;
  title: string;
  detail: string;
  href: string;
}

export interface ResultGroup {
  title: string;
  results: SearchResult[];
  /** Lista onde a mesma busca continua. */
  list?: string;
}

/** Menos letras que isso achariam quase tudo. É também o que a API exige. */
export const MIN_QUERY = 2;

interface Data {
  /** Clientes e fornecedores. */
  contacts: Contact[];
  collaborators: Contact[];
  products: Product[];
  vehicles: Vehicle[];
  quotes: Quote[];
  orders: PurchaseOrder[];
  appointments: Appointment[];
  agreements: Agreement[];
  /** Já vêm filtrados da API. */
  movements: FoundMovement[];
}

const inactive = (archived: boolean) => (archived ? 'Inativo' : null);

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(', ');

/** Endereço de uma lista já filtrada por `query`. */
const listed = (path: string, query: string, search: Record<string, string> = {}) =>
  `${path}?${new URLSearchParams({ ...search, busca: query })}`;

export function searchScreens(access: Access, query: string): ResultGroup {
  return {
    title: 'Telas',
    results: areasFor(access).flatMap(({ label: area, screens }) =>
      screens
        .filter(({ label }) => matches(`${area} ${label}`, query))
        .map(({ href, label }) => ({
          id: href,
          title: label,
          detail: area === label ? '' : area,
          href,
        })),
    ),
  };
}

/** O que há em cada cadastro e registro com todas as palavras de `query`. */
export function searchData(data: Data, query: string): ResultGroup[] {
  return [
    ...contactGroups(data, query),
    {
      title: 'Produtos e serviços',
      list: listed('/vendas/produtos', query),
      results: data.products
        .filter(({ name, suppliers }) =>
          matches([name, ...suppliers.map((supplier) => supplier.name)].join(' '), query),
        )
        .map(({ id, name, kind, price, archived }) => ({
          id,
          title: name,
          detail: join(
            kind === 'SERVICE' ? 'Serviço' : 'Produto',
            price && formatReais(price),
            inactive(archived),
          ),
          href: `/vendas/produtos/${id}`,
        })),
    },
    {
      title: 'Veículos',
      list: listed('/vendas/veiculos', query),
      results: data.vehicles
        .filter(({ name, plate }) =>
          matches([name, plate, plate && formatPlate(plate)].join(' '), query),
        )
        .map(({ id, name, plate, odometer, archived }) => ({
          id,
          title: name,
          detail: join(plate && formatPlate(plate), formatKm(odometer), inactive(archived)),
          href: `/vendas/veiculos/${id}`,
        })),
    },
    {
      title: 'Orçamentos',
      list: listed('/vendas', query),
      results: data.quotes
        .filter(({ number, contact, items }) =>
          matches(
            [
              `Orçamento ${number}`,
              contact.name,
              contact.document,
              ...items.map(({ description }) => description),
            ].join(' '),
            query,
          ),
        )
        .map(({ id, number, contact, total, issueDate }) => ({
          id,
          title: `Orçamento ${number}`,
          detail: join(contact.name, formatReais(total), formatDate(issueDate)),
          href: `/vendas/${id}`,
        })),
    },
    {
      title: 'Pedidos de compra',
      list: listed('/vendas/compras', query),
      results: data.orders
        .filter(({ number, supplier, items }) =>
          matches(
            [`Pedido ${number}`, supplier?.name, ...items.map(({ name }) => name)].join(' '),
            query,
          ),
        )
        .map(({ id, number, supplier, createdAt }) => ({
          id,
          title: `Pedido ${number}`,
          detail: join(supplier?.name, formatDate(todayInBrazil(new Date(createdAt)))),
          href: `/vendas/compras/${id}`,
        })),
    },
    {
      title: 'Agenda',
      results: data.appointments
        .filter(({ title, contact, collaborator, assignee, place }) =>
          matches([title, contact?.name, collaborator?.name, assignee, place].join(' '), query),
        )
        .map(({ id, title, contact, date, start }) => ({
          id,
          title,
          detail: join(contact?.name, formatDate(date), start),
          href: agendaPath(date),
        })),
    },
    {
      title: 'Contratos e garantias',
      list: listed('/contratos', query),
      results: data.agreements
        .filter((item) =>
          matches([agreementCode(item), item.contact.name, item.description].join(' '), query),
        )
        .map((item) => ({
          id: item.id,
          title: `${agreementCode(item)}, ${item.description}`,
          detail: join(item.contact.name, item.ended ? 'Encerrado' : null),
          href: listed('/contratos', agreementCode(item)),
        })),
    },
    movementGroup('Entradas e saídas', '/financeiro', 'ENTRY', data.movements),
    movementGroup('A pagar e a receber', '/financeiro/titulos', 'TITLE', data.movements),
  ].filter(({ results }) => results.length > 0);
}

/** O mesmo cadastro aparece em cada lista de que faz parte. */
function contactGroups(
  { contacts, collaborators }: Pick<Data, 'contacts' | 'collaborators'>,
  query: string,
): ResultGroup[] {
  const isFound = ({ name, specialty, document, email, phone }: Contact) =>
    matches(
      [
        name,
        specialty,
        email,
        ...(document ? [document, formatDocument(document)] : []),
        ...(phone ? [phone, formatPhone(phone)] : []),
      ].join(' '),
      query,
    );
  const found = contacts.filter(isFound);
  const group = (title: string, path: string, items: Contact[]): ResultGroup => ({
    title,
    list: listed(path, query),
    results: items.map(({ id, name, phone, archived }) => ({
      id,
      title: name,
      detail: join(phone && formatPhone(phone), inactive(archived)),
      href: listed(path, name),
    })),
  });
  return [
    group(
      'Clientes',
      '/financeiro/clientes',
      found.filter(({ isCustomer }) => isCustomer),
    ),
    group(
      'Fornecedores',
      '/financeiro/fornecedores',
      found.filter(({ isSupplier }) => isSupplier),
    ),
    group('Colaboradores', '/colaboradores', collaborators.filter(isFound)),
  ];
}

const MOVEMENT_LABELS = {
  ENTRY: { INCOME: 'Entrada', EXPENSE: 'Saída', cancelled: 'Estornada' },
  TITLE: { INCOME: 'A receber', EXPENSE: 'A pagar', cancelled: 'Cancelado' },
};

/** Cada um abre no mês dele, já filtrado. */
function movementGroup(
  title: string,
  path: string,
  type: FoundMovement['type'],
  movements: FoundMovement[],
): ResultGroup {
  const labels = MOVEMENT_LABELS[type];
  return {
    title,
    results: movements
      .filter((movement) => movement.type === type)
      .map(({ id, kind, description, amount, date, contact, cancelled }) => ({
        id,
        title: description,
        detail: join(
          labels[kind],
          formatReais(amount),
          formatDate(date),
          contact,
          cancelled ? labels.cancelled : null,
        ),
        href: listed(path, description, { mes: date.slice(0, 7) }),
      })),
  };
}
