/** O CNPJ dentro da chave pode ter letras. */
const PATTERN = /^\d{6}[\dA-Z]{12}\d{26}$/;

/** Dígito de módulo 11 com pesos de 2 a `maxWeight`, da direita para a esquerda. */
function checkDigit(text: string, maxWeight: number): number {
  let sum = 0;
  for (let index = 0; index < text.length; index++) {
    const value = text.charCodeAt(text.length - 1 - index) - 48;
    sum += value * (2 + (index % (maxWeight - 1)));
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

const endsWithDigits = (document: string, maxWeight: number) => {
  const base = document.slice(0, -2);
  const first = checkDigit(base, maxWeight);
  return document.endsWith(`${first}${checkDigit(`${base}${first}`, maxWeight)}`);
};

/** CPF ou CNPJ sem pontuação e com os dígitos certos. */
export const isDocument = (document: string): boolean =>
  !/^(.)\1+$/.test(document) &&
  ((/^\d{11}$/.test(document) && endsWithDigits(document, 11)) ||
    (/^[\dA-Z]{12}\d{2}$/.test(document) && endsWithDigits(document, 9)));

/** Chave de 44 caracteres da NF-e e da NFC-e. O dígito mostra se algum caractere foi lido errado. */
export const isAccessKey = (key: string): boolean =>
  PATTERN.test(key) &&
  /^(0[1-9]|1[0-2])$/.test(key.slice(4, 6)) &&
  Number(key.slice(-1)) === checkDigit(key.slice(0, -1), 9);

/** Chave de 50 dígitos da NFS-e nacional, conferida pelo mês e pelo documento de quem emitiu. */
const isServiceKey = (key: string): boolean =>
  /^\d{7}[12]{2}\d{29}(0[1-9]|1[0-2])\d{10}$/.test(key) && issuerOf(key) !== null;

/** CPF ou CNPJ de quem emitiu. */
function issuerOf(key: string): string | null {
  const document = key.length === 50 ? key.slice(9, 23) : key.slice(6, 20);
  if (isDocument(document)) return document;
  const cpf = document.slice(3);
  return document.startsWith('000') && isDocument(cpf) ? cpf : null;
}

const withoutZeros = (digits: string) => digits.replace(/^0+(?=\d)/, '');

/** O que a própria chave diz da nota. */
export const decodeKey = (key: string) =>
  key.length === 50
    ? {
        issuer: issuerOf(key),
        number: withoutZeros(key.slice(23, 36)),
        series: null,
        month: `20${key.slice(36, 38)}-${key.slice(38, 40)}`,
      }
    : {
        issuer: issuerOf(key),
        number: withoutZeros(key.slice(25, 34)),
        series: withoutZeros(key.slice(22, 25)),
        month: `20${key.slice(2, 4)}-${key.slice(4, 6)}`,
      };

/** Entre outros números, só o dígito não basta: o modelo e quem emitiu também têm de fazer sentido. */
const isLikelyKey = (key: string): boolean =>
  /^(55|65)$/.test(key.slice(20, 22)) && isAccessKey(key) && issuerOf(key) !== null;

/** Procura a chave em um texto, mesmo separada em blocos de quatro ou em duas linhas. */
export function findAccessKey(text: string): string | null {
  const joined = text.toUpperCase().replace(/[\s.\-/]/g, '');
  for (const [length, isKey] of [
    [44, isLikelyKey],
    [50, isServiceKey],
  ] as const) {
    for (let start = 0; start + length <= joined.length; start++) {
      const key = joined.slice(start, start + length);
      if (isKey(key)) return key;
    }
  }
  return null;
}

/** O QR code da nota ao consumidor traz a chave no endereço: `?p=CHAVE|2|1|...`. */
export const keyFromQrCode = (content: string): string | null => {
  const value = /[?&](?:p|chNFe|chaveNFe|chave)=([\dA-Z]+)/i.exec(content)?.[1];
  return findAccessKey(value ?? content);
};
