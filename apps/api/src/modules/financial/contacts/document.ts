import { parseCnpj } from '../../enterprise/index.ts';

function checkDigit(digits: string): string {
  const sum = [...digits].reduce(
    (total, digit, index) => total + Number(digit) * (digits.length + 1 - index),
    0,
  );
  const rest = sum % 11;
  return String(rest < 2 ? 0 : 11 - rest);
}

function parseCpf(input: string): string | null {
  const cpf = input.replace(/[\s.-]/g, '');
  // Sequências como 11111111111 passam no cálculo, mas não são CPF.
  if (!/^\d{11}$/.test(cpf) || /^(.)\1+$/.test(cpf)) return null;
  const base = cpf.slice(0, 9);
  const first = checkDigit(base);
  return cpf === base + first + checkDigit(base + first) ? cpf : null;
}

/** CPF ou CNPJ sem pontuação, ou `null` se não for válido. */
export const parseDocument = (input: string): string | null => parseCpf(input) ?? parseCnpj(input);
