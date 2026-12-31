/** O que o arquivo do banco diz, no formato que a API recebe. */
export interface ReadStatement {
  lines: ReadLine[];
  /** Saldo no fim do dia. Nem todo arquivo traz. */
  balance: { amount: string; date: string } | null;
}

export interface ReadLine {
  /** AAAA-MM-DD. */
  date: string;
  /** Positivo entra na conta; negativo sai. */
  amount: string;
  description: string;
}

/** O arquivo não é um extrato que dê para ler. A mensagem vai para a tela. */
export class UnreadableStatementError extends Error {}

/** O mesmo limite da API. */
const MAX_DESCRIPTION = 200;

export const cleanDescription = (text: string): string =>
  text
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .slice(0, MAX_DESCRIPTION)
    .trim() || 'Sem descrição';

/** Alguns bancos misturam o saldo com os movimentos. */
export const isBalance = (description: string): boolean =>
  /^(saldo|sdo|s a l d o)($|[\s:]+(\d|(do dia|dia|em|ant|anterior|inicial|final|total|atual|parcial|dispon[ií]vel|bloqueado|aplic|cta\/apl)([\s.]|$)))/i.test(
    description,
  );

/**
 * "-1.234,56", "1234.56", "R$ 5,00", "10,00-", "(10,00)" ou "10,00 D" vira o formato da API. Vale
 * como decimal o último separador, se depois dele houver uma ou duas casas.
 */
export function parseSigned(text: string): string | null {
  const clean = text.replace(/R\$|\s/gi, '').replace('−', '-');
  const [, before, number, after] = /^([-+(]?)(\d[\d.,]*)([-)DC]?)$/i.exec(clean) ?? [];
  if (!number) return null;
  const [, whole = '', fraction = ''] = /^([\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(number) ?? [];
  const digits = whole.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '') || '0';
  const isOut = before === '-' || before === '(' || /^[-)D]$/i.test(after ?? '');
  return `${isOut ? '-' : ''}${digits}.${fraction.padEnd(2, '0')}`;
}
