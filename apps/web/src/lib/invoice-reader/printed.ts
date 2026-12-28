import { sumAmounts } from '../money';
import { decodeKey, findAccessKey, isDocument } from './access-key';
import {
  isPositive,
  matchesTotal,
  parseAmount,
  parseDate,
  parsePrinted,
  trimDecimals,
} from './numbers';
import { emptyInvoice, type Installment, type ReadInvoice, type ReadItem } from './types';

/** Palavra e o lugar dela na página. As medidas crescem para a direita e para baixo. */
export interface Word {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface Line {
  words: Word[];
  text: string;
  top: number;
  bottom: number;
}

const height = ({ top, bottom }: { top: number; bottom: number }) => bottom - top;

/** Junta em linhas as palavras que estão na mesma altura, da esquerda para a direita. */
function toLines(words: Word[]): Line[] {
  const groups: Word[][] = [];
  for (const word of [...words].sort((a, b) => a.top + a.bottom - b.top - b.bottom)) {
    const middle = (word.top + word.bottom) / 2;
    const group = groups.findLast((line) => {
      const { top, bottom } = line[line.length - 1]!;
      return Math.abs((top + bottom) / 2 - middle) < Math.min(bottom - top, height(word)) * 0.5;
    });
    if (group) group.push(word);
    else groups.push([word]);
  }
  return groups.map((group) => {
    const line = group.sort((a, b) => a.left - b.left);
    return {
      words: line,
      text: line.map(({ text }) => text).join(' '),
      top: Math.min(...line.map(({ top }) => top)),
      bottom: Math.max(...line.map(({ bottom }) => bottom)),
    };
  });
}

/**
 * Desentorta o que foi lido de uma foto. Cada linha do leitor diz o quanto a página está inclinada, e
 * vale a inclinação do meio, para uma linha mal lida não atrapalhar.
 */
export function straighten(lines: Word[][]): Word[] {
  const slopes = lines
    .flatMap((words) => {
      const first = words[0];
      const last = words.at(-1);
      if (!first || !last || last.left - first.left < height(first) * 10) return [];
      return [(last.top + last.bottom - first.top - first.bottom) / 2 / (last.left - first.left)];
    })
    .sort((a, b) => a - b);
  const slope = slopes[Math.floor(slopes.length / 2)] ?? 0;
  return lines.flat().map((word) => {
    const down = word.left * slope;
    return { ...word, top: word.top - down, bottom: word.bottom - down };
  });
}

/** Tira as bordas da tabela, que a leitura da foto confunde com letras. */
const cleanWord = (word: Word): Word => ({
  ...word,
  text: word.text.replace(/^[|[\]{}_—]+|[|[\]{}_—]+$/g, ''),
});

/** Sem acentos e em maiúsculas: a leitura da foto erra acentos com frequência. */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

/** Lê uma nota impressa: DANFE, cupom da NFC-e ou NFS-e. `knownKey` é a do QR code. */
export function readPrinted(pages: Word[][], knownKey: string | null = null): ReadInvoice {
  const lines = pages.flatMap((words) =>
    toLines(words.map(cleanWord).filter(({ text }) => /[\p{L}\d]/u.test(text))),
  );
  const text = lines.map((line) => line.text).join('\n');
  const upper = plain(text);
  const accessKey = knownKey ?? findAccessKey(text);
  const key = accessKey ? decodeKey(accessKey) : null;
  const isService =
    accessKey?.length === 50 || /NFS-?E\b|NOTA FISCAL (ELETRONICA )?DE SERVICO/.test(upper);
  const total = readTotal(lines, isService);
  const table = isService ? [] : readTable(lines);
  const items = table.length > 0 || isService ? table : readReceipt(lines);
  const document = key?.issuer ?? readDocuments(upper)[0] ?? null;
  return {
    ...emptyInvoice(),
    accessKey,
    number: key?.number ?? readNumber(upper),
    series: key?.series ?? null,
    issueDate: readIssueDate(lines, key?.month ?? null),
    total,
    supplier: {
      name: readSupplierName(lines, document),
      document,
      email: null,
      phone: null,
    },
    items: isService ? readService(lines, total) : items,
    installments: readInstallments(lines, total),
    paidWith: readPayment(upper),
  };
}

function readDocuments(text: string): string[] {
  const found =
    text.match(/(?<![\dA-Z])[\dA-Z]{2}\.?[\dA-Z]{3}\.?[\dA-Z]{3}\/?[\dA-Z]{4}-?\d{2}(?!\d)/g) ?? [];
  return found.map((document) => document.replace(/[./-]/g, '')).filter(isDocument);
}

const readNumber = (text: string): string | null =>
  /(?:N[O°º.]{1,3}|NUMERO(?: DA (?:NOTA|NFS-?E))?|NFC-?E N?)\s*[:.]?\s*(\d[\d.]{0,14})/
    .exec(text)?.[1]
    ?.replace(/\./g, '')
    .replace(/^0+(?=\d)/, '') ?? null;

/** A primeira data do mês da chave ou, sem ela, a que está junto de "emissão". */
function readIssueDate(lines: Line[], month: string | null): string | null {
  const dates = lines.flatMap(({ words, text }) =>
    words.flatMap((word) => {
      const date = parseDate(word.text);
      return date ? [{ date, text }] : [];
    }),
  );
  if (month) return dates.find(({ date }) => date.startsWith(month))?.date ?? null;
  const labelled = valuesNear(lines, /EMISSAO/, parseDate)[0];
  return labelled ?? dates[0]?.date ?? null;
}

const TOTALS = [
  /VALOR TOTAL DA NOTA/,
  /VALOR (A PAGAR|PAGO)/,
  /V(ALOR|\.|LR\.?) TOTAL/,
  /\bTOTAL\b/,
];
const SERVICE_TOTALS = [/VALOR LIQUIDO/, /VALOR (DO|DOS|TOTAL DO|TOTAL DOS) SERVICOS?/, ...TOTALS];

function readTotal(lines: Line[], isService: boolean): string | null {
  for (const label of isService ? SERVICE_TOTALS : TOTALS) {
    const found = valuesNear(lines, label, parseAmount).filter(isPositive);
    if (found.length > 0) return found[0]!;
  }
  return null;
}

/**
 * O valor de um campo: à direita do título, na mesma linha, ou embaixo dele, na mesma caixa. A caixa
 * vai até o próximo título.
 */
function valuesNear(
  lines: Line[],
  label: RegExp,
  parse: (text: string) => string | null,
): string[] {
  const found: string[] = [];
  for (const [index, line] of lines.entries()) {
    const span = wordsMatching(line, label);
    if (!span) continue;
    const { first, last } = span;
    for (const word of line.words.slice(last + 1)) {
      const value = parse(word.text);
      if (value) return [value, ...found];
    }
    const { left } = line.words[first]!;
    const { right } = line.words[last]!;
    const next = line.words
      .slice(last + 1)
      .find((word) => word.left - right > height(line) * 1.2)?.left;
    for (const below of lines.slice(index + 1, index + 4)) {
      if (below.top - line.bottom > height(line) * 4) break;
      const values = below.words
        .filter((word) => word.right > left && word.left < (next ?? Infinity))
        .flatMap((word) => parse(word.text) ?? []);
      if (values.length > 0) {
        found.push(values[0]!);
        break;
      }
    }
  }
  return found;
}

/** Quais palavras da linha formam o título. */
function wordsMatching({ words }: Line, label: RegExp): { first: number; last: number } | null {
  let text = '';
  const starts = words.map((word) => {
    const start = text.length;
    text += `${plain(word.text)} `;
    return start;
  });
  const match = label.exec(text);
  if (!match) return null;
  const end = match.index + match[0].length;
  const first = starts.findLastIndex((start) => start <= match.index);
  const last = starts.findLastIndex((start) => start < end);
  return { first, last };
}

/** O canhoto do DANFE diz o nome; no cupom, ele fica logo acima do CNPJ ou na mesma linha. */
function readSupplierName(lines: Line[], document: string | null): string | null {
  const all = lines.map(({ text }) => text).join(' ');
  const receipt = /RECEBEMOS\s+DE\s+(.{3,120}?),?\s+[O0]S\s+PRODUTOS/i.exec(all)?.[1];
  if (receipt) return cleanName(receipt);
  const heading = lines.findIndex(({ text }) => /IDENTIFICACAO DO EMITENTE/.test(plain(text)));
  const below = heading < 0 ? undefined : lines[heading + 1];
  if (below) {
    // Só até o próximo quadro da mesma linha.
    const { left } = lines[heading]!.words[0]!;
    const cut = below.words.findIndex(
      ({ left: start }, index) =>
        index > 0 && start - below.words[index - 1]!.right > height(below) * 1.5,
    );
    const words = below.words.slice(0, cut < 0 ? undefined : cut);
    const name = cleanName(words.map(({ text }) => text).join(' '));
    if (name && isName(name) && words[0]!.left - left < height(below) * 3) return name;
  }
  if (!document) return null;
  const index = lines.findIndex(({ text }) =>
    text
      .toUpperCase()
      .replace(/[./\- ]/g, '')
      .includes(document),
  );
  if (index < 0) return null;
  const same = lines[index]!.text.replace(
    /(CNPJ|CPF)?\s*:?\s*[\dA-Z]{2}\.?[\dA-Z]{3}\.?[\dA-Z]{3}\/?[\dA-Z]{4}-?\d{2}/i,
    '',
  ).replace(/\b(I\.?E\.?|INSC.*|IM)\b.*$/i, '');
  const above = lines
    .slice(Math.max(0, index - 3), index)
    .map(({ text }) => text)
    .reverse();
  return [same, ...above].map(cleanName).find((name) => name && isName(name)) ?? null;
}

const cleanName = (text: string): string | null =>
  text
    .replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '')
    .replace(/\s+/g, ' ')
    .slice(0, 120)
    .trim() || null;

const isName = (text: string) =>
  text.replace(/[^\p{L}]/gu, '').length >= 4 &&
  !/DANFE|DOCUMENTO AUXILIAR|NOTA FISCAL|CONSUMIDOR|PRESTADOR|EMITENTE|^CNPJ|INSCRICAO|CHAVE DE ACESSO|^SERIE|^FOLHA/.test(
    plain(text),
  );

const NUMBER = String.raw`\d[\d.,]*`;
/** Na foto, um zero pode virar "O" e um sete, uma barra. */
const BLURRED = String.raw`[\dO][\dO.,/]*`;
const restoreDigits = (text: string) => text.replace(/O/g, '0').replace(/\//g, '7');

/**
 * Código, descrição, NCM, CST, CFOP, unidade, quantidade, preço e o resto da linha do DANFE. O NCM não
 * é usado: basta ter o tamanho dele, porque a foto costuma errar um número tão comprido.
 */
const TABLE_ROW = new RegExp(
  String.raw`^(?:(\S+)\s+)?(.*?\S)\s+(\S{7,11})\s+(?:\S{1,5}\s+){1,2}([1-7][.,]?\d{3})\s+(\p{L}{1,8}\d?)\s+(${BLURRED})\s+(${BLURRED})\s+(.+)$`,
  'u',
);

/** Fim da tabela de produtos do DANFE. */
const TABLE_END = /DADOS ADICIONAIS|INFORMACOES COMPLEMENTARES|CALCULO DO ISSQN|RESERVADO AO FISCO/;

/** Acha o total pela conta, porque algumas notas têm outros valores ao lado, como o desconto. */
function readAmounts(
  printedQuantity: string,
  printedPrice: string,
  amounts: string[],
): Pick<ReadItem, 'quantity' | 'total' | 'isDoubtful'> | null {
  const quantity = parsePrinted(printedQuantity);
  const price = parsePrinted(printedPrice);
  if (!quantity || !price || !amounts[0]) return null;
  const tries = [[quantity, price]];
  // A foto pode perder as vírgulas: "15000" é 1,5000, com as quatro casas de costume.
  if (!/[.,]/.test(printedQuantity)) {
    const placed = withDecimals(printedQuantity, 4);
    tries.push([placed, price]);
    for (const decimals of [4, 2, 3]) tries.push([placed, withDecimals(printedPrice, decimals)]);
  }
  tries.push([quantity, withDecimals(printedPrice, 4)]);
  for (const [amount, cost] of tries) {
    const total = amounts.find((total) => matchesTotal(amount!, cost!, total));
    if (total) return { quantity: trimDecimals(amount!), total, isDoubtful: false };
  }
  // O preço e o total dizem a quantidade, mas a pessoa precisa conferir.
  const implied = (Number(amounts[0]) / Number(price)).toFixed(4);
  const fits = Number(implied) > 0 && matchesTotal(implied, price, amounts[0]);
  const isRound = /^\d+\.\d{0,2}0+$/.test(implied);
  return {
    quantity: trimDecimals(fits && isRound ? implied : quantity),
    total: amounts[0],
    isDoubtful: true,
  };
}

function withDecimals(printed: string, decimals: number): string {
  const digits = printed.replace(/\D/g, '').padStart(decimals + 1, '0');
  return `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

/** Itens de um DANFE. */
function readTable(lines: Line[]): ReadItem[] {
  const items: ReadItem[] = [];
  let open: { item: ReadItem; left: number; right: number; last: Line } | null = null;
  for (const line of lines) {
    const row = TABLE_ROW.exec(line.text);
    if (row) {
      const [, code, description, ncm, , unit, printedQuantity, printedPrice, rest] = row;
      const amounts = rest!.split(/\s+/).flatMap((text) => parseAmount(text) ?? []);
      const values = readAmounts(
        restoreDigits(printedQuantity!),
        restoreDigits(printedPrice!),
        amounts,
      );
      if (!values) continue;
      const item: ReadItem = {
        code: code ?? null,
        description: description!,
        unit: unit!.toUpperCase(),
        ...values,
        isService: false,
      };
      items.push(item);
      const start = line.words[code ? 1 : 0]!;
      const end = line.words.find(({ text }) => text === ncm);
      open = { item, left: start.left, right: end?.left ?? start.right, last: line };
      continue;
    }
    if (!open) continue;
    // Uma descrição longa continua embaixo, só na coluna dela.
    const { item, left, right, last } = open;
    const margin = height(last);
    const inside = line.words.every(
      (word) => word.left >= left - margin && word.right <= right + margin,
    );
    const near = line.top - last.bottom < margin * 1.2 && line.top > last.top;
    if (inside && near && !TABLE_END.test(plain(line.text))) {
      item.description = `${item.description} ${line.text}`;
      open.last = line;
    } else {
      open = null;
    }
  }
  return items.map((item) => ({ ...item, description: cutDescription(item.description) }));
}

const cutDescription = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 140).trim();

/** "2 UN x 5,00 10,00", no fim de uma linha do cupom. */
const RECEIPT_ROW = new RegExp(
  String.raw`(?:^|\s)(${NUMBER})\s*(\p{L}{1,6}\d?)?\s*(?:[xX×*]\s*)?(?:R\$\s*)?(${NUMBER})(?:\s*\(?[\d.,]+\)?)?\s+(${NUMBER})\s*\p{L}{0,2}\d?$`,
  'u',
);
const RECEIPT_END = /\b(SUB)?TOTAL\b|QTDE?\.? ?TOTAL|FORMA DE PAGAMENTO|VALOR A PAGAR/;

/** Itens de um cupom: o nome vem antes da conta, na mesma linha ou na de cima. */
function readReceipt(lines: Line[]): ReadItem[] {
  const items: ReadItem[] = [];
  let previous = '';
  for (const { text } of lines) {
    if (items.length > 0 && RECEIPT_END.test(plain(text))) break;
    const row = RECEIPT_ROW.exec(text);
    const quantity = row && parsePrinted(row[1]!);
    const price = row && parsePrinted(row[3]!);
    const total = row && parseAmount(row[4]!);
    if (
      !quantity ||
      !price ||
      !total ||
      !isPositive(total) ||
      !matchesTotal(quantity, price, total)
    ) {
      previous = text;
      continue;
    }
    const before = text.slice(0, row.index).trim();
    const { code, description } = splitCode(/\p{L}{2}/u.test(before) ? before : previous);
    previous = '';
    if (!description) continue;
    items.push({
      code,
      description,
      unit: row[2]?.toUpperCase() ?? null,
      quantity: trimDecimals(quantity),
      total,
      isService: false,
      isDoubtful: false,
    });
  }
  return items;
}

/** "001 7891000 ARROZ 5KG" tem o número do item, o código e o nome. */
function splitCode(text: string): { code: string | null; description: string } {
  const [, code, rest] = /^(?:\d{1,3}\s+)?(\d{1,14})\s+(.*)$/.exec(text.trim()) ?? [];
  return { code: code ?? null, description: cutDescription(rest ?? text) };
}

/** Na nota de serviço há um item só, com a descrição embaixo do título. */
function readService(lines: Line[], total: string | null): ReadItem[] {
  const index = lines.findIndex(({ text }) =>
    /DESCRICAO D[OE]S? SERVICOS?|DISCRIMINACAO/.test(plain(text)),
  );
  const description = index < 0 ? '' : cutDescription(lines[index + 1]?.text ?? '');
  return [
    {
      ...{ code: null, unit: null, quantity: '1', isService: true, isDoubtful: false },
      description: description || 'Serviço',
      total: total ?? '0.00',
    },
  ];
}

/** Vencimentos do quadro "Fatura / Duplicata". Só valem se somam o total da nota. */
function readInstallments(lines: Line[], total: string | null): Installment[] {
  const start = lines.findIndex(({ text }) => /^FATURA|DUPLICATA/.test(plain(text)));
  if (start < 0 || !total) return [];
  const rest = lines.slice(start);
  const end = rest.findIndex(({ text }) => /CALCULO DO IMPOSTO|BASE DE CALC/.test(plain(text)));
  const words = rest.slice(0, end < 0 ? 8 : end).flatMap((line) => line.words);
  const dates: string[] = [];
  const amounts: string[] = [];
  /** O valor que vem depois de cada vencimento. */
  const following: string[] = [];
  for (const { text } of words) {
    const date = parseDate(text);
    const amount = parseAmount(text);
    if (date) dates.push(date);
    if (amount) {
      amounts.push(amount);
      if (following.length < dates.length) following.push(amount);
    }
  }
  const values = [amounts, following].find(
    (list) => list.length === dates.length && list.length > 0 && sumAmounts(list) === total,
  );
  return values?.map((amount, index) => ({ dueDate: dates[index]!, amount })) ?? [];
}

/** Forma de pagamento do cupom. Com mais de uma, a pessoa escolhe. */
function readPayment(text: string): ReadInvoice['paidWith'] {
  const found = (
    [
      ['card', /CARTAO DE CREDITO/],
      ['bank', /CARTAO DE DEBITO|\bPIX\b/],
      ['cash', /\bDINHEIRO\b/],
    ] as const
  ).filter(([, pattern]) => pattern.test(text));
  return found.length === 1 ? found[0]![0] : null;
}
