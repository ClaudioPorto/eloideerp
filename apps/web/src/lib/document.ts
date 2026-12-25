/** Apresenta o CNPJ com pontuação. Ele pode ter letras. */
export function formatCnpj(cnpj: string): string {
  return cnpj.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
}

/** Apresenta o CPF ou o CNPJ com pontuação. */
export const formatDocument = (document: string): string =>
  document.length === 11
    ? document.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4')
    : formatCnpj(document);

/** Apresenta o telefone, que vem só com números e DDD. */
export const formatPhone = (phone: string): string =>
  phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
