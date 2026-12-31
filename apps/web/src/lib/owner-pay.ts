import { addDays, formatDate } from './dates';
import { formatReais, subtractAmounts } from './money';
import type { PendingItem } from './panel';
import { usesShifts } from './setup';
import type { Company, OwnerRecord, ReserveKind, Title } from './session';

export const RESERVES: Record<ReserveKind, string> = {
  THIRTEENTH: '13º salário',
  VACATION: 'Férias e um terço',
  DAS: 'DAS do MEI',
};

/** O que já vem escrito no cadastro do dono. */
export interface OwnerDefaults {
  name: string;
  document: string;
  phone: string;
  specialty: string;
  payDay: number | null;
}

const MAX_SPECIALTY = 60;
const SMALL_WORDS = ['da', 'das', 'de', 'do', 'dos', 'e'];

/** "MARIA DA SILVA" vira "Maria da Silva". Um nome que já tem minúsculas não muda. */
const readable = (name: string) =>
  name === name.toUpperCase()
    ? name
        .toLowerCase()
        .split(' ')
        .map((word) =>
          SMALL_WORDS.includes(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
        )
        .join(' ')
    : name;

/**
 * O nome empresarial do MEI é o nome da pessoa com o CPF no fim ou, nos mais novos, com o começo do
 * CNPJ na frente.
 */
export function ownerFromLegalName(legalName: string): { name: string; document: string } {
  const document = /(?:^|\s)(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.exec(legalName.trim())?.[1] ?? '';
  const name = legalName.replace(/(^|\s)[\d./-]+(?=\s|$)/g, ' ').trim();
  return { name: readable(name), document: document.replace(/\D/g, '') };
}

/**
 * O que a pessoa já informou ou o que dá para saber pela empresa. Ela confere antes de salvar.
 * `null` fora do MEI.
 */
export function ownerDefaults(
  company: Pick<Company, 'legalName' | 'activities' | 'features'>,
  record: Pick<OwnerRecord, 'isMei' | 'owner' | 'payDay'> | null,
): OwnerDefaults | null {
  if (!record?.isMei) return null;
  if (record.owner) {
    const { name, document, phone, specialty } = record.owner;
    return {
      ...{ name, document: document ?? '', phone: phone ?? '', specialty: specialty ?? '' },
      payDay: record.payDay,
    };
  }
  const activity = company.activities[0]?.name ?? '';
  return {
    ...ownerFromLegalName(company.legalName),
    ...{ phone: '', payDay: null },
    specialty: usesShifts(company) ? 'Motorista' : activity.length > MAX_SPECIALTY ? '' : activity,
  };
}

/** O que sobra do saldo sem o que já tem dono. Negativo: o reservado foi gasto. */
export const availableOf = (balance: string, record: Pick<OwnerRecord, 'reserved'> | null) =>
  subtractAmounts(balance, record?.reserved ?? '0.00');

export interface SalaryPayment {
  date: string;
  amount: string;
}

/** O salário mais antigo em aberto ou, sem nenhum, o do próximo mês. */
export function nextSalary(
  { salary, salaryTitle }: Pick<OwnerRecord, 'salary' | 'salaryTitle'>,
  open: Pick<Title, 'recurringTitleId' | 'dueDate' | 'openAmount'>[],
): SalaryPayment | null {
  if (!salaryTitle || !salary) return null;
  const [due] = open
    .filter(({ recurringTitleId }) => recurringTitleId === salaryTitle.id)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return due
    ? { date: due.dueDate, amount: due.openAmount }
    : { date: salaryTitle.nextDate, amount: salary };
}

/** Quando o próximo pagamento é lembrado, em dias antes. */
const REMIND_DAYS = 7;

export const OWNER_SETUP_PATH = '/primeiros-passos/salario';

/** O que o dono precisa fazer sobre o salário dele e a reserva. */
export function ownerPending(
  record: OwnerRecord | null,
  open: Parameters<typeof nextSalary>[1],
  available: string,
  today: string,
): PendingItem[] {
  if (!record?.isMei) return [];
  if (!record.owner) {
    return [
      {
        ...{ id: 'dono', isUrgent: false, href: OWNER_SETUP_PATH },
        text: 'Cadastre-se como colaborador, para separar o seu salário e os encargos',
      },
    ];
  }
  const href = `/colaboradores/${record.owner.id}`;
  const items: PendingItem[] = [];
  if (available.startsWith('-')) {
    items.push({
      ...{ id: 'reserva', isUrgent: true, href },
      text: `Faltam ${formatReais(available.slice(1))} para cobrir a reserva dos encargos`,
    });
  }
  // O de hoje e os atrasados já estão entre as contas a pagar.
  const salary = nextSalary(record, open);
  if (salary && salary.date > today && salary.date <= addDays(today, REMIND_DAYS)) {
    items.push({
      ...{ id: 'salario', isUrgent: false, href },
      text: `Dia ${formatDate(salary.date)}: pague o seu salário, de ${formatReais(salary.amount)}`,
    });
  }
  return items;
}
