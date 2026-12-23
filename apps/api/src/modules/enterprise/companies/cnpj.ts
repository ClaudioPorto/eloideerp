/**
 * CNPJ numérico ou alfanumérico (em uso desde julho de 2026).
 * Regra: IN RFB 2.119/2022, alterada pela IN RFB 2.229/2024. Cálculo e exemplo oficiais em
 * https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/cnpj/cnpj-alfanumerico.pdf
 * (consulta em 23/12/2026).
 */
const FORMAT = /^[0-9A-Z]{12}[0-9]{2}$/;
const WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

function checkDigit(characters: string): string {
  const weights = WEIGHTS.slice(-characters.length);
  // O valor de cada caractere é o código ASCII menos 48: "0" vale 0 e "A" vale 17.
  const sum = weights.reduce(
    (total, weight, index) => total + weight * (characters.charCodeAt(index) - 48),
    0,
  );
  const rest = sum % 11;
  return String(rest < 2 ? 0 : 11 - rest);
}

/** Remove a pontuação e passa para maiúsculas. Devolve `null` se o CNPJ não for válido. */
export function parseCnpj(input: string): string | null {
  const cnpj = input.replace(/[\s./-]/g, '').toUpperCase();
  // Sequências como 00000000000000 passam no cálculo, mas não são CNPJ.
  if (!FORMAT.test(cnpj) || /^(.)\1+$/.test(cnpj)) return null;
  const base = cnpj.slice(0, 12);
  const first = checkDigit(base);
  return cnpj === base + first + checkDigit(base + first) ? cnpj : null;
}
