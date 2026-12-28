import { toAmount } from '../money';
import { isAccessKey } from './access-key';
import { centsOf, isDate, trimDecimals } from './numbers';
import {
  emptyInvoice,
  type Installment,
  type ReadInvoice,
  type ReadItem,
  UnreadableInvoiceError,
} from './types';

const NOT_AN_INVOICE =
  'Este arquivo XML não é uma nota fiscal. Peça ao fornecedor o XML da NF-e ou da NFS-e.';

/** Outros XML que costumam vir junto com a nota. */
const OTHER_FILES: Record<string, string> = {
  resNFe:
    'Este XML é só o resumo da nota, sem os itens. Peça ao fornecedor o XML completo ou importe o PDF.',
  procEventoNFe:
    'Este XML é um aviso sobre a nota, como um cancelamento ou uma correção. Importe o XML da nota.',
  envEvento:
    'Este XML é um aviso sobre a nota, como um cancelamento ou uma correção. Importe o XML da nota.',
  cteProc: 'Este XML é de um transporte (CT-e). Registre o frete em Entradas e saídas.',
  CTe: 'Este XML é de um transporte (CT-e). Registre o frete em Entradas e saídas.',
};

/** Lê o XML de uma NF-e, NFC-e ou NFS-e. */
export function readXml(bytes: ArrayBuffer): ReadInvoice {
  const xml = new DOMParser().parseFromString(decode(bytes), 'application/xml');
  const root = xml.documentElement;
  if (!root || xml.getElementsByTagName('parsererror').length > 0) {
    throw new UnreadableInvoiceError(
      'O arquivo XML está incompleto ou com defeito. Baixe-o de novo e tente outra vez.',
    );
  }
  const product = find(root, 'infNFe');
  if (product) return readProducts(product, root);
  const national = find(root, 'infNFSe');
  if (national) return readNationalService(national);
  const municipal = find(root, 'InfNfse');
  if (municipal) return readMunicipalService(municipal);
  throw new UnreadableInvoiceError(OTHER_FILES[root.localName] ?? NOT_AN_INVOICE);
}

/** Notas antigas de prefeituras não usam UTF-8. */
function decode(bytes: ArrayBuffer): string {
  const start = new TextDecoder('latin1').decode(bytes.slice(0, 200));
  const encoding = /encoding=["']([\w-]+)["']/i.exec(start)?.[1] ?? 'utf-8';
  let text: string;
  try {
    text = new TextDecoder(encoding).decode(bytes);
  } catch {
    text = new TextDecoder().decode(bytes);
  }
  return text.trimStart();
}

/** Procura pelo nome sem o prefixo, em qualquer nível. */
const findAll = (from: Element, name: string) => [...from.getElementsByTagNameNS('*', name)];
const find = (from: Element | undefined, ...path: string[]): Element | undefined =>
  path.reduce<Element | undefined>((element, name) => element && findAll(element, name)[0], from);

const textOf = (from: Element | undefined, ...path: string[]): string | null =>
  find(from, ...path)
    ?.textContent.replace(/\s+/g, ' ')
    .trim() || null;

const cents = (from: Element | undefined, ...path: string[]): bigint => {
  const value = textOf(from, ...path);
  return value && /^\d+(\.\d+)?$/.test(value) ? centsOf(value) : 0n;
};

const amountOrNull = (value: bigint) => (value > 0n ? toAmount(value) : null);

const dateOf = (value: string | null): string | null => {
  const date = value?.slice(0, 10) ?? '';
  return isDate(date) ? date : null;
};

const digits = (value: string | null, lengths: number[]): string | null => {
  const only = value?.replace(/\D/g, '').replace(/^(55|0+)(?=\d{10,11}$)/, '') ?? '';
  return lengths.includes(only.length) ? only : null;
};

const documentOf = (person: Element | undefined): string | null =>
  (
    textOf(person, 'CNPJ') ??
    textOf(person, 'CPF') ??
    textOf(person, 'Cnpj') ??
    textOf(person, 'Cpf')
  )
    ?.toUpperCase()
    .replace(/[.\-/\s]/g, '') ?? null;

/** NF-e e NFC-e. */
function readProducts(info: Element, root: Element): ReadInvoice {
  const issue = find(info, 'ide');
  const issuer = find(info, 'emit');
  const key = (info.getAttribute('Id') ?? '').replace(/^NFe/, '');
  const total = readTotal(info);
  return {
    ...emptyInvoice(),
    accessKey: isAccessKey(key) ? key : null,
    number: textOf(issue, 'nNF'),
    series: textOf(issue, 'serie'),
    issueDate: dateOf(textOf(issue, 'dhEmi') ?? textOf(issue, 'dEmi')),
    total: amountOrNull(total),
    supplier: {
      name: textOf(issuer, 'xNome') ?? textOf(issuer, 'xFant'),
      document: documentOf(issuer),
      email: textOf(issuer, 'email'),
      phone: digits(textOf(issuer, 'enderEmit', 'fone'), [10, 11]),
    },
    recipient: documentOf(find(info, 'dest')),
    items: findAll(info, 'det').map(readItem),
    installments: readInstallments(info, total),
    paidWith: readPayment(info),
    warnings: warningsOf(issue, root),
  };
}

/**
 * Com a reforma tributária, a nota traz também um total com os impostos novos somados por fora. Ele
 * só vale quando é o que foi cobrado.
 */
function readTotal(info: Element): bigint {
  const total = cents(info, 'total', 'ICMSTot', 'vNF');
  const withNewTaxes = cents(info, 'total', 'vNFTot');
  const sum = (group: string, value: string) =>
    findAll(info, group).reduce((sum, item) => sum + cents(item, value), 0n);
  const charged = [sum('dup', 'vDup'), sum('detPag', 'vPag') - cents(info, 'pag', 'vTroco')];
  return total === 0n || (withNewTaxes > 0n && charged.includes(withNewTaxes))
    ? withNewTaxes
    : total;
}

function readItem(detail: Element): ReadItem {
  const product = find(detail, 'prod');
  const taxes = find(detail, 'imposto');
  const added = ['vFrete', 'vSeg', 'vOutro'].reduce((sum, name) => sum + cents(product, name), 0n);
  const taxed =
    cents(taxes, 'IPI', 'vIPI') +
    cents(taxes, 'ICMS', 'vICMSST') +
    cents(taxes, 'ICMS', 'vFCPST') +
    cents(taxes, 'II', 'vII');
  const total = cents(product, 'vProd') - cents(product, 'vDesc') + added + taxed;
  return {
    code: textOf(product, 'cProd'),
    description: textOf(product, 'xProd') ?? 'Item sem descrição',
    unit: textOf(product, 'uCom'),
    quantity: trimDecimals(textOf(product, 'qCom') ?? '1'),
    total: toAmount(total > 0n ? total : 0n),
    isService: find(taxes, 'ISSQN') !== undefined,
    isDoubtful: false,
  };
}

/** Só vale se as duplicatas somam o total: em uma entrada com saldo, a pessoa é quem sabe. */
function readInstallments(info: Element, total: bigint): Installment[] {
  const parts = findAll(info, 'dup').map((part) => ({
    dueDate: dateOf(textOf(part, 'dVenc')),
    cents: cents(part, 'vDup'),
  }));
  if (parts.reduce((sum, part) => sum + part.cents, 0n) !== total) return [];
  const read = parts.flatMap(({ dueDate, cents }) =>
    dueDate ? [{ dueDate, amount: toAmount(cents) }] : [],
  );
  return read.length === parts.length ? read : [];
}

/** Códigos de forma de pagamento da NF-e. */
const PAYMENTS: Record<string, ReadInvoice['paidWith']> = {
  '01': 'cash',
  '03': 'card',
  '04': 'bank',
  '05': 'later',
  '14': 'later',
  '15': 'later',
  '16': 'bank',
  '17': 'bank',
  '18': 'bank',
  '20': 'bank',
};

function readPayment(info: Element): ReadInvoice['paidWith'] {
  const payments = findAll(info, 'detPag');
  if (findAll(info, 'dup').length > 0) return 'later';
  if (payments.length !== 1) return null;
  const paid = PAYMENTS[textOf(payments[0], 'tPag') ?? ''] ?? null;
  // No cartão, "a prazo" é a fatura; no resto, é o que ainda vai ser pago.
  return textOf(payments[0], 'indPag') === '1' && paid !== 'card' ? 'later' : paid;
}

function warningsOf(issue: Element | undefined, root: Element): string[] {
  const warnings: string[] = [];
  if (textOf(issue, 'tpAmb') === '2') {
    warnings.push('Esta nota foi emitida em teste e não tem valor fiscal.');
  }
  if (textOf(issue, 'finNFe') === '4') {
    warnings.push('Esta é uma nota de devolução, e não de compra. Confira antes de importar.');
  }
  const status = textOf(root, 'protNFe', 'cStat');
  if (status && !['100', '150'].includes(status)) {
    warnings.push('A Secretaria da Fazenda não autorizou esta nota. Fale com o fornecedor.');
  }
  return warnings;
}

const service = (description: string | null, code: string | null, total: bigint): ReadItem => ({
  code,
  // A descrição de um serviço pode ser um texto longo.
  description: (description ?? 'Serviço').slice(0, 140).trim(),
  unit: null,
  quantity: '1',
  total: toAmount(total),
  isService: true,
  isDoubtful: false,
});

/** NFS-e do padrão nacional. */
function readNationalService(info: Element): ReadInvoice {
  const issuer = find(info, 'emit');
  const declaration = find(info, 'infDPS');
  const key = (info.getAttribute('Id') ?? '').replace(/^NFS/, '');
  const total =
    cents(info, 'valores', 'vLiq') || cents(declaration, 'valores', 'vServPrest', 'vServ');
  return {
    ...emptyInvoice(),
    accessKey: /^\d{50}$/.test(key) ? key : null,
    number: textOf(info, 'nNFSe'),
    series: textOf(declaration, 'serie'),
    issueDate: dateOf(textOf(declaration, 'dhEmi') ?? textOf(info, 'dhProc')),
    total: amountOrNull(total),
    supplier: {
      name: textOf(issuer, 'xNome'),
      document: documentOf(issuer) ?? documentOf(find(declaration, 'prest')),
      email: textOf(issuer, 'email'),
      phone: digits(textOf(issuer, 'fone'), [10, 11]),
    },
    recipient: documentOf(find(declaration, 'toma')),
    items: [
      service(
        textOf(declaration, 'serv', 'cServ', 'xDescServ'),
        textOf(declaration, 'serv', 'cServ', 'cTribNac'),
        total,
      ),
    ],
  };
}

/** NFS-e do modelo ABRASF, que muitas prefeituras seguem. */
function readMunicipalService(info: Element): ReadInvoice {
  const provider = find(info, 'PrestadorServico');
  const amounts = find(info, 'ValoresNfse');
  const total =
    cents(amounts, 'ValorLiquidoNfse') ||
    cents(info, 'ValorLiquidoNfse') ||
    cents(info, 'ValorServicos');
  return {
    ...emptyInvoice(),
    number: textOf(info, 'Numero'),
    issueDate: dateOf(textOf(info, 'DataEmissao')),
    total: amountOrNull(total),
    supplier: {
      name: textOf(provider, 'RazaoSocial') ?? textOf(provider, 'NomeFantasia'),
      document: documentOf(provider) ?? documentOf(find(info, 'Prestador')),
      email: textOf(provider, 'Email'),
      phone: digits(textOf(provider, 'Telefone'), [10, 11]),
    },
    recipient: documentOf(find(info, 'TomadorServico') ?? find(info, 'Tomador')),
    items: [service(textOf(info, 'Discriminacao'), textOf(info, 'ItemListaServico'), total)],
  };
}
