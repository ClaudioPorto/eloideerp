const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** `value` vem da API como texto, "1234.56", e é formatado sem passar por ponto flutuante. */
export const formatReais = (value: string): string => REAIS.format(value as `${number}`);

/**
 * Lê um valor digitado, como "1.234,56" ou "R$ 50", e devolve "1234.56". Devolve `null` quando
 * não entende: "10.50" é recusado, porque o ponto separa milhares.
 */
export function parseReais(typed: string): string | null {
  const text = typed.replace(/\s|R\$/g, '');
  if (!/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(text)) return null;
  return text.replaceAll('.', '').replace(',', '.');
}
