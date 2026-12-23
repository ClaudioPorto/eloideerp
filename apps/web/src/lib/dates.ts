/** Apresenta AAAA-MM-DD. Não passa por `Date`, que mudaria o dia conforme o fuso. */
export const formatDate = (date: string): string => date.split('-').reverse().join('/');
