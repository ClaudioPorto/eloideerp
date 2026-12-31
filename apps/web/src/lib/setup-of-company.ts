import { todayInBrazil } from './dates';
import { isEnabled } from './features';
import {
  type Company,
  type Contract,
  getAccounts,
  getCards,
  getCategories,
  getDriverGoal,
  getGrossRevenue,
  getMonthlyBills,
  getOwnerRecord,
  getVehicles,
} from './session';
import type { SetupData } from './setup';

/** Lê o que já foi cadastrado na empresa. Só para componentes de servidor. */
export async function loadSetup(
  company: Company,
  capabilities: Contract['capabilities'],
): Promise<SetupData> {
  const { id } = company;
  const hasFinancial = capabilities.includes('FINANCIAL');
  const hasFiscal = capabilities.includes('FISCAL');
  const year = Number(todayInBrazil().slice(0, 4));
  const [vehicles, accounts, cards, categories, revenue, recurring, goal, pay] = hasFinancial
    ? await Promise.all([
        isEnabled(company, 'VEHICLES') ? getVehicles(id) : [],
        getAccounts(id),
        getCards(id),
        getCategories(id),
        hasFiscal ? getGrossRevenue(id, year) : null,
        getMonthlyBills(id),
        getDriverGoal(id),
        getOwnerRecord(id),
      ])
    : ([[], [], [], [], null, [], null, null] as const);
  return {
    ...{ company, hasFinancial, hasFiscal, goal, pay },
    vehicles: [...vehicles],
    accounts: [...accounts],
    cards: [...cards],
    categories: [...categories],
    revenueCategories: revenue?.categories ?? [],
    // As do veículo são de outra etapa.
    recurring: recurring.filter(({ vehicle }) => !vehicle),
  };
}
