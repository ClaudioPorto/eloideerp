const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Palavras de uma busca, sem acento nem maiúscula. O ponto de milhar sai, porque o valor é
 * comparado sem ele: "1.250,00" vira "1250,00".
 */
export const searchWords = (text: string): string[] =>
  plain(text)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (/^\d{1,3}(\.\d{3})+(,\d*)?$/.test(word) ? word.replaceAll('.', '') : word));
