import { parseReais } from './money';
import type { CollaboratorBond, Contact } from './session';

/** O que a pessoa escolhe. O dono do MEI tem um cadastro só dele. */
export const BONDS: Record<Exclude<CollaboratorBond, 'OWNER'>, string> = {
  EMPLOYEE: 'CLT, com salário',
  COMMISSION: 'Terceiro, recebe comissão',
  SPACE_RENTAL: 'Terceiro, aluga um espaço',
};

/** "12.5" vira "12,5%". */
export const formatRate = (rate: string): string => `${rate.replace('.', ',')}%`;

/** "40%" ou "12,5" vira "40" ou "12.5". `null` se não dá para entender. A API confere o limite. */
export const parseRate = (typed: string): string | null => parseReais(typed.replace('%', ''));

/** O vínculo com o que foi combinado, em uma linha. */
export function describeBond({
  bond,
  commissionRate,
  rentedSpace,
}: Pick<Contact, 'bond' | 'commissionRate' | 'rentedSpace'>): string | null {
  if (!bond) return null;
  if (bond === 'OWNER') return 'Dono do MEI';
  const rate = commissionRate && formatRate(commissionRate);
  if (bond === 'COMMISSION') return `Comissão de ${rate}`;
  if (bond === 'SPACE_RENTAL') return rentedSpace ? `Aluga: ${rentedSpace}` : 'Aluga um espaço';
  return rate ? `CLT, com comissão de ${rate}` : 'CLT';
}

/** O que se registra todo mês no Financeiro. Quem recebe só comissão não tem valor fixo. */
export function monthlyOf({ name, bond, rentedSpace }: Contact) {
  if (bond === 'EMPLOYEE') {
    return {
      kind: 'EXPENSE',
      label: 'Registrar salário',
      description: `Salário de ${name}`,
    } as const;
  }
  if (bond === 'SPACE_RENTAL') {
    const space = rentedSpace ?? 'espaço';
    return {
      kind: 'INCOME',
      label: 'Registrar aluguel do espaço',
      description: `Aluguel de ${space}, ${name}`,
    } as const;
  }
  return null;
}
