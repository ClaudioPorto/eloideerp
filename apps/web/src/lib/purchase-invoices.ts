import { addMonths } from './dates';
import type { ReadInvoice, ReadItem } from './invoice-reader/types';
import { dayInMonth } from './invoices';
import { parseReais, sumAmounts, toAmount, toCents } from './money';
import { typedAmount } from './quote';
import type { Contact, Product, PurchaseInvoice } from './session';
import { divideToEven, fromParts, toParts } from './stock';
import { isWhole, type Unit } from './units';

/** Como as notas escrevem as unidades. "LT" costuma ser litro: a lata vem como "LATA". */
const UNIT_NAMES: Partial<Record<Unit, string>> = {
  UNIT: 'UN UND UNI UNID UNIDADE U',
  PIECE: 'PC PCA PECA PECAS',
  PAIR: 'PAR PR PARES',
  KIT: 'KIT KT',
  SET: 'CJ CONJ CONJUNTO JG JOGO',
  BOX: 'CX CXA CAIXA',
  PACK: 'PCT PT PAC PACOTE',
  BUNDLE: 'FD FDO FARDO',
  SACK: 'SC SACO SACA',
  BOTTLE: 'GF GFA GARRAFA GRF',
  CAN: 'LATA LTA',
  JAR: 'POTE',
  ROLL: 'RL ROLO',
  SHEET: 'FL FOLHA FLS',
  DOZEN: 'DZ DUZIA',
  HUNDRED: 'CT CENTO',
  THOUSAND: 'MI MIL MILHEIRO',
  GRAM: 'G GR GRAMA GRAMAS',
  KILOGRAM: 'KG KGS QUILO KILO',
  TON: 'T TON TONELADA',
  MILLILITER: 'ML',
  LITER: 'L LT LTS LTR LITRO LITROS',
  CUBIC_METER: 'M3',
  MILLIMETER: 'MM',
  CENTIMETER: 'CM',
  METER: 'M MT MTS MTR METRO METROS',
  KILOMETER: 'KM',
  SQUARE_CENTIMETER: 'CM2',
  SQUARE_METER: 'M2',
  HECTARE: 'HA',
  HOUR: 'H HR HS HORA HORAS',
  DAY: 'DIA DIARIA',
  MONTH: 'MES',
};
const UNITS_BY_NAME = new Map(
  Object.entries(UNIT_NAMES).flatMap(([unit, names]) =>
    names.split(' ').map((name) => [name, unit as Unit]),
  ),
);

/** Embalagens: dentro delas vêm outras unidades. */
const PACKAGES: Unit[] = ['BOX', 'PACK', 'BUNDLE', 'SACK', 'KIT', 'SET'];

/** Para comparar nomes de lugares diferentes: sem acentos, pontuação nem maiúsculas. */
const simplify = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\d]+/g, ' ')
    .trim();

/** A unidade do sistema para a da nota. Sem reconhecer, é a unidade. */
export const unitOf = (printed: string | null): Unit =>
  UNITS_BY_NAME.get((printed ? simplify(printed) : '').toUpperCase().replaceAll(' ', '')) ?? 'UNIT';

/** O que fazer com um item: criar o cadastro, só contar no valor ou usar o produto deste `id`. */
export type ItemChoice = 'new' | 'none' | (string & {});

/** Linha da nota enquanto a pessoa confere, com os números como ela digita. */
export interface DraftItem {
  key: number;
  code: string | null;
  description: string;
  unit: string;
  quantity: string;
  unitsEach: string;
  total: string;
  choice: ItemChoice;
  /** Os dados do cadastro, se for novo. */
  name: string;
  kind: Product['kind'];
  productUnit: Unit;
  forSale: boolean;
  isDoubtful: boolean;
}

export const emptyItem = (key: number): DraftItem => ({
  ...{ key, code: null, description: '', unit: '', quantity: '1', unitsEach: '1', total: '' },
  ...{ choice: 'new', name: '', kind: 'PRODUCT', productUnit: 'UNIT', forSale: false },
  isDoubtful: false,
});

/** O cadastro de quem emitiu a nota: pelo documento ou, em quem está sem ele, pelo nome. */
export function findSupplier(
  contacts: Contact[],
  { document, name }: ReadInvoice['supplier'],
): Contact | undefined {
  const active = contacts.filter(({ archived }) => !archived);
  return (
    (document ? active.find((contact) => contact.document === document) : undefined) ??
    (name
      ? active.find(
          (contact) =>
            simplify(contact.name) === simplify(name) && (!document || !contact.document),
        )
      : undefined)
  );
}

interface Known {
  /** Só os ativos. */
  products: Product[];
  /** Notas já importadas, da mais nova para a mais antiga. */
  invoices: PurchaseInvoice[];
  supplierId: string | undefined;
}

/**
 * Prepara as linhas para conferir. O produto é o que a pessoa escolheu da última vez para o mesmo
 * item deste fornecedor ou, sem isso, o que tem o mesmo nome.
 */
export const draftItems = (items: ReadItem[], known: Known): DraftItem[] =>
  items.map((item, key) => {
    const unit = item.unit ?? '';
    const past = pastItem(item, known);
    const product =
      known.products.find(({ id }) => id === past?.product?.id) ??
      known.products.find(({ name }) => simplify(name) === simplify(item.description));
    const inside = PACKAGES.includes(unitOf(unit)) ? countInside(item.description) : null;
    const sameUnit = simplify(past?.unit ?? '') === simplify(unit);
    return {
      ...{ key, code: item.code, description: item.description, unit },
      quantity: item.quantity.replace('.', ','),
      unitsEach: product
        ? past && sameUnit && past.product?.id === product.id
          ? past.unitsEach.replace('.', ',')
          : unitsEachOf(product, unit, known.supplierId)
        : (inside ?? '1'),
      total: typedAmount(item.total),
      choice: product?.id ?? 'new',
      name: item.description,
      kind: item.isService ? 'SERVICE' : 'PRODUCT',
      productUnit: item.isService || inside ? 'UNIT' : unitOf(unit),
      forSale: false,
      isDoubtful: item.isDoubtful,
    };
  });

function pastItem({ code, description }: ReadItem, { invoices, supplierId }: Known) {
  if (!supplierId) return undefined;
  const items = invoices
    .filter(({ cancelled, supplier }) => !cancelled && supplier.id === supplierId)
    .flatMap((invoice) => invoice.items)
    .filter(({ product }) => product);
  return (
    (code ? items.find((item) => item.code === code) : undefined) ??
    items.find((item) => simplify(item.description) === simplify(description))
  );
}

/** Quantas vêm na embalagem, se este fornecedor já a tem no cadastro do produto. */
export function unitsEachOf(product: Product, unit: string, supplierId: string | undefined) {
  const pack = product.suppliers.find(({ id }) => id === supplierId)?.package;
  if (!pack) return '1';
  const sameName = simplify(pack.name) === simplify(unit);
  return sameName || unitOf(pack.name) === unitOf(unit) ? pack.quantity.replace('.', ',') : '1';
}

/** "C/12", "CX12" ou "12X350ML" dizem quantas unidades há na embalagem. */
function countInside(description: string): string | null {
  const found =
    /(?:\bC\/|\bCOM |\b(?:CX|FD|PCT|PT)\s?\/?)\s?(\d{1,3})(?:\s?UN\w*)?\b(?!\s?(?:G|KG|ML|L|M|CM)\b)/i.exec(
      description,
    ) ?? /\b(\d{1,3})\s?X\s?\d/i.exec(description);
  const count = Number(found?.[1] ?? 0);
  return count > 1 ? String(count) : null;
}

/** Quantidade da nota, com até quatro casas: "1,2345". `null` quando não entende. */
export function parseNoteQuantity(typed: string): string | null {
  const text = typed.trim();
  return /^\d{1,9}(,\d{1,4})?$/.test(text) && /[1-9]/.test(text) ? text.replace(',', '.') : null;
}

/** Quanto entra no estoque, na unidade do produto. `null` se não dá: não existe meia unidade. */
export function stockEntry(quantity: string, unitsEach: string, unit: Unit): string | null {
  const parts = toParts(quantity) * toParts(unitsEach);
  if (isWhole(unit) && parts % 1_000_000_000_000n !== 0n) return null;
  const rounded = divideToEven(parts, 1_000_000_000n) * 1000n;
  return rounded > 0n ? fromParts(rounded) : null;
}

/** Quanto os itens somam, ou `null` enquanto falta algum valor. */
export function sumItems(items: Pick<DraftItem, 'total'>[]): string | null {
  const amounts = items.flatMap(({ total }) => parseReais(total) ?? []);
  return amounts.length === items.length && items.length > 0 ? sumAmounts(amounts) : null;
}

/** Uma parcela como a pessoa digita. */
export interface DraftInstallment {
  dueDate: string;
  amount: string;
}

/** Divide em partes iguais, com os centavos que sobram nas primeiras, e um vencimento por mês. */
export function splitInstallments(
  total: string,
  count: number,
  firstDueDate: string,
): DraftInstallment[] {
  const cents = toCents(total);
  const by = BigInt(count);
  const month = firstDueDate.slice(0, 7);
  const day = Number(firstDueDate.slice(8));
  return Array.from({ length: count }, (_, index) => ({
    dueDate: firstDueDate && dayInMonth(addMonths(month, index), day),
    amount: typedAmount(toAmount(cents / by + (BigInt(index) < cents % by ? 1n : 0n))),
  }));
}
