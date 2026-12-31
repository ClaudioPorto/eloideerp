import { isDate, parseDate } from '../invoice-reader/numbers';
import {
  cleanDescription,
  isBalance,
  parseSigned,
  type ReadStatement,
  UnreadableStatementError,
} from './types';

/** Alguns bancos põem o nome do cliente e o período antes da tabela. */
const MAX_PREAMBLE = 20;

/** Separa as colunas, com aspas em volta do texto que tem o separador dentro. */
function splitRow(row: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let isQuoted = false;
  for (let i = 0; i < row.length; i++) {
    const letter = row[i]!;
    if (isQuoted && letter === '"' && row[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (letter === '"') isQuoted = !isQuoted;
    else if (letter === separator && !isQuoted) {
      cells.push(cell);
      cell = '';
    } else cell += letter;
  }
  return [...cells, cell].map((text) => text.trim());
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_/]/g, ' ')
    .trim();

interface Columns {
  date: number;
  /** Com o sinal em cada valor. */
  amount: number;
  /** Quando entradas e saídas têm uma coluna cada. */
  credit: number;
  debit: number;
  /** "D" ou "C", "Saída" ou "Entrada", quando o valor vem sem sinal. */
  direction: number;
  /** O tipo e o texto podem estar separados. */
  descriptions: number[];
}

function findColumns(header: string[]): Columns | null {
  const names = header.map(plain);
  const find = (pattern: RegExp) => names.findIndex((name) => pattern.test(name));
  const columns = {
    date: find(/^data\b/),
    amount: find(/^valor\b/),
    credit: find(/^(creditos?|entradas?)\b/),
    debit: find(/^(debitos?|saidas?)\b/),
    direction: find(/^(deb cred|cred deb|d c|c d|dc|natureza|tipo( lancamento)?)$/),
    descriptions: names.flatMap((name, index) =>
      /^(descricao|historico|lancamentos?|titulo|detalhes?|transacao|estabelecimento)\b/.test(name)
        ? [index]
        : [],
    ),
  };
  const hasAmount = columns.amount >= 0 || (columns.credit >= 0 && columns.debit >= 0);
  return columns.date >= 0 && hasAmount && columns.descriptions.length > 0 ? columns : null;
}

const HEADERLESS_ROW = /^\d{2}\/\d{2}\/\d{4};[^;]+;\s*[-+]?[\d.]+,\d{2}\s*;?\s*$/;
const HEADERLESS: Columns = {
  ...{ date: 0, amount: 2, credit: -1, debit: -1, direction: -1 },
  descriptions: [1],
};

function readDate(text: string): string | null {
  // "2025-01-10" ou, na Caixa, "20250110".
  const iso = /^\d{4}(-?)\d{2}\1\d{2}(?!\d)/
    .exec(text)?.[0]
    .replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  return iso ? (isDate(iso) ? iso : null) : parseDate(text);
}

export function readCsv(text: string): ReadStatement {
  const rows = text.split(/\r?\n/).filter((row) => row.trim());
  if (/^"?date"?,"?(title|category)"?,/i.test(rows[0] ?? '')) {
    throw new UnreadableStatementError(
      'Este arquivo é da fatura do cartão. Baixe o extrato da conta.',
    );
  }
  for (const separator of [';', ',', '\t']) {
    for (const [index, row] of rows.slice(0, MAX_PREAMBLE).entries()) {
      const columns = findColumns(splitRow(row, separator));
      if (columns)
        return { lines: readRows(rows.slice(index + 1), separator, columns), balance: null };
    }
  }
  // O Itaú tem um arquivo de texto sem os nomes das colunas: data;descrição;valor.
  if (rows.length > 0 && rows.every((row) => HEADERLESS_ROW.test(row))) {
    return { lines: readRows(rows, ';', HEADERLESS), balance: null };
  }
  throw new UnreadableStatementError(
    'Não encontrei as colunas de data, valor e descrição nesta planilha. Se o banco oferecer, use o arquivo OFX.',
  );
}

function readRows(rows: string[], separator: string, columns: Columns) {
  return rows.flatMap((row) => {
    const cells = splitRow(row, separator);
    // Totais e avisos no fim do arquivo não têm data.
    const date = readDate(cells[columns.date] ?? '');
    if (!date) return [];
    const description = cleanDescription(
      [...new Set(columns.descriptions.map((index) => cells[index]).filter(Boolean))].join(' - '),
    );
    if (isBalance(description)) return [];
    // Avisos no meio da tabela têm data, mas nenhum valor.
    const { amount: single, credit, debit } = columns;
    if (![single, credit, debit].some((index) => cells[index])) return [];
    const amount = readAmount(cells, columns);
    if (amount === null) {
      throw new UnreadableStatementError(
        `Não entendi o valor de “${description}”, de ${date.split('-').reverse().join('/')}. Se o banco oferecer, use o arquivo OFX.`,
      );
    }
    return Number(amount) === 0 ? [] : [{ date, amount, description }];
  });
}

function readAmount(cells: string[], { amount, credit, debit, direction }: Columns): string | null {
  if (amount >= 0) {
    const value = parseSigned(cells[amount] ?? '');
    const isOut = /^(d$|deb|sai)/.test(plain(cells[direction] ?? ''));
    return value && isOut ? `-${value.replace('-', '')}` : value;
  }
  const income = cells[credit];
  const expense = cells[debit];
  if (expense && Number(parseSigned(expense)) !== 0) {
    const value = parseSigned(expense);
    // A coluna já diz que é saída, com ou sem o sinal.
    return value && `-${value.replace('-', '')}`;
  }
  return parseSigned(income || expense || '');
}
