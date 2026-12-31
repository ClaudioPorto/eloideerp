import { isDate } from '../invoice-reader/numbers';
import {
  cleanDescription,
  isBalance,
  parseSigned,
  type ReadStatement,
  UnreadableStatementError,
} from './types';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name]!);

/** Nos arquivos mais antigos, os campos não são fechados: valem até o fim da linha. */
const field = (block: string, tag: string): string =>
  decode(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block)?.[1] ?? '').trim();

/** "20250110120000[-3:BRT]" vira "2025-01-10": é o dia que o banco mostra. */
function readDate(text: string): string | null {
  const [, year, month, day] = /^(\d{4})(\d{2})(\d{2})/.exec(text) ?? [];
  const date = `${year}-${month}-${day}`;
  return year && isDate(date) ? date : null;
}

export const isOfx = (text: string): boolean => /<OFX>/i.test(text);

/** O nome e o complemento podem dizer coisas diferentes, ou um repetir o começo do outro. */
function readDescription(block: string): string {
  const name = field(block, 'NAME');
  const memo = field(block, 'MEMO');
  if (memo.toLowerCase().startsWith(name.toLowerCase())) return cleanDescription(memo);
  if (name.toLowerCase().startsWith(memo.toLowerCase())) return cleanDescription(name);
  return cleanDescription(`${name} - ${memo}`);
}

export function readOfx(text: string): ReadStatement {
  if (!/<STMTRS>/i.test(text)) {
    throw new UnreadableStatementError(
      /<CCSTMTRS>/i.test(text)
        ? 'Este arquivo é da fatura do cartão. Baixe o extrato da conta.'
        : 'Este arquivo não traz o extrato de uma conta. Baixe-o de novo no banco.',
    );
  }
  const accounts = new Set(
    [...text.matchAll(/<ACCTID>([^<\r\n]*)/gi)].map(([, account]) => account!.trim()),
  );
  if (accounts.size > 1) {
    throw new UnreadableStatementError(
      'Este arquivo tem mais de uma conta. Baixe um extrato para cada conta.',
    );
  }
  const blocks = text
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((part) => part.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]!);
  // Sem nenhum valor negativo no arquivo, quem diz que é saída é o tipo do movimento.
  const isUnsigned = !blocks.some((block) => parseSigned(field(block, 'TRNAMT'))?.startsWith('-'));
  const lines = blocks.flatMap((block) => {
    const description = readDescription(block);
    // A linha de saldo pode vir com a data zerada.
    if (isBalance(description)) return [];
    const date = readDate(field(block, 'DTPOSTED'));
    let amount = parseSigned(field(block, 'TRNAMT'));
    if (amount && isUnsigned && /^DEBIT$/i.test(field(block, 'TRNTYPE'))) amount = `-${amount}`;
    if (!date || !amount) {
      throw new UnreadableStatementError(
        'O arquivo está incompleto: há um movimento sem data ou sem valor. Baixe-o de novo.',
      );
    }
    return Number(amount) === 0 ? [] : [{ date, amount, description }];
  });
  const balance = text.split(/<LEDGERBAL>/i)[1] ?? '';
  const amount = parseSigned(field(balance, 'BALAMT'));
  const date = readDate(field(balance, 'DTASOF'));
  return { lines, balance: amount && date ? { amount, date } : null };
}
