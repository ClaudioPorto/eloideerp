import { formatDate } from './dates';
import { formatDocument } from './document';
import { formatReais, sumAmounts } from './money';
import { formatQuantity } from './quote';
import type { Contact, FiscalDocument, Product, Quote } from './session';

type Kind = FiscalDocument['kind'];

export const KINDS: Record<Kind, { name: string; use: string }> = {
  NFSE: { name: 'NFS-e', use: 'Serviços' },
  NFCE: { name: 'NFC-e', use: 'Produtos, venda no balcão' },
  NFE: { name: 'NF-e', use: 'Produtos, para empresa ou entrega' },
};

/** "NFS-e 42" depois de emitida. */
export const documentTitle = ({ kind, number }: Pick<FiscalDocument, 'kind' | 'number'>): string =>
  `${KINDS[kind].name} ${number ?? 'em rascunho'}`;

export const PENDING_TEXT: Record<FiscalDocument['pending'][number], string> = {
  SERVICE_CODE: 'Falta o código do serviço.',
  RECIPIENT: 'Falta o cliente: a NF-e precisa dele.',
  RECIPIENT_DOCUMENT: 'Falta o CPF ou CNPJ no cadastro do cliente.',
};

/** "140101" vira "14.01.01". */
export const formatServiceCode = (code: string): string =>
  code.replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3');

/** Em grupos de quatro, como sai impressa na nota. */
export const formatAccessKey = (key: string): string => key.replace(/(.{4})(?=.)/g, '$1 ');

type Kinds = Map<string, Product['kind']>;

const goesIn = (kind: Kind, item: Quote['items'][number], kinds: Kinds): boolean => {
  const own = kinds.get(item.productId ?? '');
  // O que foi só digitado pode ser um ou outro.
  return !own || (own === 'SERVICE') === (kind === 'NFSE');
};

/** Serviços primeiro; só com produtos, a NF-e para empresa e a NFC-e para os outros. */
export function suggestKind({ items, contact }: Quote, products: Product[]): Kind {
  const kinds = new Map(products.map(({ id, kind }) => [id, kind]));
  const known = items.map(({ productId }) => kinds.get(productId ?? ''));
  if (known.includes('SERVICE') || !known.includes('PRODUCT')) return 'NFSE';
  return contact.document?.length === 14 ? 'NFE' : 'NFCE';
}

/** O que da venda entra em uma nota deste tipo. O resto vai em outra. */
export function itemsFor(kind: Kind, { items }: Quote, products: Product[]) {
  const kinds = new Map(products.map((product) => [product.id, product.kind]));
  return {
    included: items.filter((item) => goesIn(kind, item, kinds)),
    left: items.filter((item) => !goesIn(kind, item, kinds)),
  };
}

/** Descrição única, porque a NFS-e nacional não tem itens. */
const describeItems = (items: FiscalDocument['items']): string =>
  items
    .map(({ description, quantity, unitPrice, total }) =>
      Number(quantity) === 1
        ? `${description}: ${formatReais(total)}`
        : `${description}: ${formatQuantity(quantity)} x ${formatReais(unitPrice)} = ${formatReais(total)}`,
    )
    .join('\n')
    .replaceAll('\u00a0', ' ');

/** Valor para colar em um campo de formulário, sem "R$". */
const typed = (amount: string): string => formatReais(amount).replace(/^R\$\s/, '');

export interface EmitterField {
  label: string;
  value: string;
}

/** Os dados na ordem em que o portal costuma pedir, para copiar um a um. */
export function emitterFields(
  document: FiscalDocument,
  contact: Pick<Contact, 'email'> | undefined,
): EmitterField[] {
  const { kind, contact: customer, competenceDate, serviceCode, items, discount, notes } = document;
  const isService = kind === 'NFSE';
  const field = (label: string, value: string | null | undefined): EmitterField[] =>
    value ? [{ label, value }] : [];
  return [
    ...field(
      isService ? 'Data da prestação do serviço' : 'Data da venda',
      formatDate(competenceDate),
    ),
    ...field('CPF ou CNPJ do cliente', customer?.document && formatDocument(customer.document)),
    ...field('Nome do cliente', customer?.name),
    ...field('E-mail do cliente', contact?.email),
    ...field('Código do serviço', serviceCode && formatServiceCode(serviceCode)),
    ...field(isService ? 'Descrição do serviço' : 'Produtos', describeItems(items)),
    ...field(
      isService ? 'Valor do serviço' : 'Valor dos produtos',
      typed(sumAmounts(items.map(({ total }) => total))),
    ),
    ...field('Desconto incondicionado', Number(discount) > 0 ? typed(discount) : null),
    ...field('Informações complementares', notes),
  ];
}
