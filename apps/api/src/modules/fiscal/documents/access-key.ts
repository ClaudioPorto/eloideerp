import type { FiscalDocumentKind } from '../../../generated/prisma/enums.ts';

/**
 * Chave de acesso de uma nota autorizada. As posições seguem os esquemas oficiais:
 *
 * - NF-e e NFC-e, 44: UF (2), ano e mês (4), CNPJ (14), modelo (2), série (3), número (9), tipo de
 *   emissão (1), código (8) e dígito verificador (1);
 * - NFS-e nacional, 50: município (7), ambiente gerador (1), tipo de inscrição (1), inscrição (14),
 *   número (13), ano e mês (4), código (9) e dígito verificador (1).
 *
 * O CNPJ e, desde a NT 009 da NFS-e, o código podem ter letras.
 */
export interface AccessKey {
  /** De quem emitiu. */
  cnpj: string;
  /** Sem zeros à esquerda. */
  number: string;
  /** Mês da emissão, como 2026-12. */
  month: string;
}

const MODELS = { NFE: '55', NFCE: '65' };

const NFSE = /^\d{7}[12]2([\dA-Z]{14})(\d{13})(\d{2})(0[1-9]|1[0-2])[\dA-Z]{9}\d$/;
const GOODS = /^\d{2}(\d{2})(0[1-9]|1[0-2])([\dA-Z]{14})(55|65)(\d{3})(\d{9})\d{10}$/;

/** Tira os espaços e o "NFS" ou "NFe" que o arquivo da nota traz antes da chave. */
export const cleanAccessKey = (typed: string): string =>
  typed
    .replace(/[\s.-]/g, '')
    .toUpperCase()
    .replace(/^NF[ES]/, '');

/** Lê a chave já limpa. Devolve `null` se não for de uma nota deste tipo. */
export function readAccessKey(kind: FiscalDocumentKind, key: string): AccessKey | null {
  if (kind === 'NFSE') {
    const [, cnpj, number, year, month] = NFSE.exec(key) ?? [];
    return cnpj ? { cnpj, number: BigInt(number!).toString(), month: `20${year}-${month}` } : null;
  }
  const [, year, month, cnpj, model, , number] = GOODS.exec(key) ?? [];
  if (!cnpj || model !== MODELS[kind] || checkDigit(key.slice(0, -1)) !== key.at(-1)) return null;
  return { cnpj, number: BigInt(number!).toString(), month: `20${year}-${month}` };
}

/** Módulo 11, com pesos de 2 a 9 a partir do fim. Cada caractere vale o código ASCII menos 48. */
export function checkDigit(characters: string): string {
  const sum = [...characters]
    .reverse()
    .reduce((total, char, index) => total + (char.charCodeAt(0) - 48) * ((index % 8) + 2), 0);
  const rest = sum % 11;
  return String(rest < 2 ? 0 : 11 - rest);
}
