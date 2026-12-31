import type { ActionResult } from './api-client';
import { changeActivities, type NewCompany, registerCompany } from './company-client';
import type {
  createAccount,
  createCard,
  createCategory,
  createRecurring,
} from './financial-client';
import { divideCents, monthOf, type PayData, yearlyKmOf } from './salary';
import { sumAmounts, toAmount, toCents, withCents as cents } from './money';
import type { FuelData, PartData } from './sales-client';
import type {
  Account,
  Activity,
  Card,
  Category,
  Company,
  DriverGoal,
  Feature,
  FixedCosts,
  RecurringTitle,
  SalaryCharges,
  Vehicle,
  VehicleFuel,
  VehiclePart,
  YearlyCosts,
} from './session';
import { yearlyCostOf } from './vehicle-bills';
import { type SetupData, setupSteps, type StepId } from './setup';

type Created<Send extends (companyId: string, data: never) => unknown> = Parameters<Send>[1] & {
  id: string;
};

/**
 * O cadastro de uma empresa nova, enquanto a pessoa preenche. Fica só no aparelho dela: nada vai
 * para a API antes da última etapa. Cada item já tem o `id` com que será salvo, e por isso tentar de
 * novo não duplica.
 */
export interface SetupDraft {
  /** E-mail de quem preenche: outra conta, no mesmo aparelho, não vê. */
  owner: string;
  company: NewCompany | null;
  activities: Activity[];
  pay: (PayData & { charges: SalaryCharges }) | null;
  vehicle: {
    id: string;
    name: string;
    plate: string | null;
    fuels: FuelData[];
    odometer: number;
  } | null;
  parts: (PartData & { id: string })[];
  costs: YearlyCosts | null;
  accounts: Created<typeof createAccount>[];
  cards: Created<typeof createCard>[];
  /** `use`: como a receita conta no limite do MEI. */
  categories: (Created<typeof createCategory> & {
    use: { fromYear: number; activity: string } | null;
  })[];
  bills: Created<typeof createRecurring>[];
  /** Só depois que começou a salvar e algo falhou no meio. */
  companyId: string | null;
  /** O que já foi salvo, pelo `id`. */
  saved: string[];
}

export const emptyDraft = (owner: string): SetupDraft => ({
  owner,
  company: null,
  activities: [],
  pay: null,
  vehicle: null,
  parts: [],
  costs: null,
  accounts: [],
  cards: [],
  categories: [],
  bills: [],
  companyId: null,
  saved: [],
});

/** O que ficou guardado no aparelho. Começa do zero se é de outra pessoa ou não dá para ler. */
export function parseDraft(stored: string | null, owner: string): SetupDraft {
  const empty = emptyDraft(owner);
  if (!stored) return empty;
  try {
    const draft = JSON.parse(stored) as Partial<SetupDraft> | null;
    return draft?.owner === owner ? { ...empty, ...draft } : empty;
  } catch {
    return empty;
  }
}

const ALL_FEATURES: Feature[] = ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'];

/** O que o ramo usa, somando as atividades. */
function featuresOf(activities: Activity[]): Company['features'] {
  const used = new Set(activities.flatMap(({ features }) => features ?? []));
  return ALL_FEATURES.map((feature) => {
    const suggested = activities.length === 0 || used.has(feature);
    return { feature, suggested, enabled: suggested };
  });
}

/** O rascunho no mesmo formato do que está salvo, para as mesmas telas mostrarem. */
export function setupOfDraft(draft: SetupDraft): SetupData {
  const { activities, accounts, cards, categories, bills } = draft;
  const vehicle = vehicleOf(draft);
  return {
    hasCompanyData: draft.company !== null,
    company: { activities, features: featuresOf(activities) },
    hasFinancial: true,
    hasFiscal: true,
    vehicles: vehicle ? [vehicle] : [],
    accounts: accounts.map((account): Account => ({ ...account, archived: false })),
    cards: cards.map((card): Card => ({ ...card, archived: false })),
    categories: categories.map(({ id, name, kind, parentId }): Category => ({
      ...{ id, name, kind, parentId },
      archived: false,
    })),
    revenueCategories: [],
    recurring: bills.map(
      ({ id, description, amount, dueDate }) =>
        ({ id, description, amount, startDate: dueDate, kind: 'EXPENSE' }) as RecurringTitle,
    ),
    goal: goalOf(draft, vehicle),
    // O cadastro é só de MEI.
    pay: {
      isMei: true,
      owner: draft.pay?.owner ? { id: 'novo', ...draft.pay.owner } : null,
      payDay: draft.pay?.payDay ?? null,
    },
  };
}

/** Prévia com seis casas, como a API mostra. Depois de salvar, vale a conta dela. */
const perKm = (value: number) => String(Number(value.toFixed(6)));

function vehicleOf({ vehicle, parts, costs, pay }: SetupDraft): Vehicle | null {
  if (!vehicle) return null;
  const fuels = vehicle.fuels.map(({ fuel, consumption, fuelPrice }) => ({
    ...{ fuel, consumption, fuelPrice, product: null },
    use: {
      costPerKm: consumption && fuelPrice ? perKm(Number(fuelPrice) / Number(consumption)) : null,
    },
  })) as unknown as [VehicleFuel, ...VehicleFuel[]];
  const wear = parts.map((part) => ({
    ...part,
    costPerKm: perKm((Number(part.unitCost) * Number(part.quantity)) / part.lifespanKm),
  })) as unknown as VehiclePart[];
  const fuelCost = fuels[0].use.costPerKm;
  const variable =
    fuelCost === null
      ? null
      : wear.reduce((sum, { costPerKm }) => sum + Number(costPerKm), Number(fuelCost));
  const fixedCosts = costs && fixedCostsOf(costs, pay);
  return {
    ...{ id: vehicle.id, name: vehicle.name, plate: vehicle.plate, odometer: vehicle.odometer },
    ...{ fuels, parts: wear, isMain: true, archived: false, fixedCosts },
    variableCostPerKm: variable === null ? null : perKm(variable),
    costPerKm: variable === null ? null : perKm(variable + Number(fixedCosts?.costPerKm ?? 0)),
  } as Vehicle;
}

const times = (amount: string, count: number) => toAmount(toCents(cents(amount)) * BigInt(count));

const YEARLY = [
  ['Seguro', 'insurance'],
  ['IPVA', 'vehicleTax'],
  ['Licenciamento', 'licensing'],
  ['Outros', 'otherYearly'],
] as const;

const fieldBillsOf = (costs: YearlyCosts) =>
  YEARLY.flatMap(([name, field]) =>
    Number(costs[field] ?? 0) > 0 ? [{ name, perYear: cents(costs[field]!) }] : [],
  );

/** O que se paga pelo veículo, por ano, fora as contas fixas. A perda de valor não é um pagamento. */
const yearlyBillsOf = (costs: YearlyCosts) => [
  ...fieldBillsOf(costs),
  ...costs.extras
    .filter(({ bill }) => !bill)
    .map(({ name, amount, period }) => ({
      name,
      perYear: times(amount, period === 'MONTH' ? 12 : 1),
    })),
];

function fixedCostsOf(costs: YearlyCosts, pay: SetupDraft['pay']): FixedCosts {
  const { purchasePrice, resalePrice, yearsOfUse, dailyKm, includesSalary } = costs;
  const salary =
    includesSalary && pay ? { salary: cents(pay.monthlyIncome), ...pay.charges } : null;
  const depreciation =
    purchasePrice && resalePrice && yearsOfUse
      ? toAmount(
          divideCents(
            toCents(cents(purchasePrice)) - toCents(cents(resalePrice)),
            BigInt(yearsOfUse),
          ),
        )
      : null;
  const extras = costs.extras.map((extra) => {
    const amount = cents(extra.amount);
    const financedAmount = extra.financedAmount ? cents(extra.financedAmount) : null;
    return {
      ...extra,
      perYear: yearlyCostOf({ ...extra, amount, financedAmount }, depreciation !== null),
      isInterestOnly: financedAmount !== null && depreciation !== null,
    };
  });
  const perYear = sumAmounts([
    ...[...fieldBillsOf(costs), ...extras].map(({ perYear }) => perYear),
    ...(depreciation ? [depreciation] : []),
    ...(salary ? [times(sumAmounts([salary.salary, salary.total]), 12)] : []),
  ]);
  const yearlyKm = yearlyKmOf(dailyKm ?? 1, pay?.daysPerMonth);
  return {
    ...costs,
    ...{ yearlyKm, kilometers: yearlyKm, isMeasured: false },
    ...{ salary, perYear, yearlyDepreciation: depreciation },
    costPerKm: perKm(Number(perYear) / yearlyKm),
    extras,
  };
}

const DAS = /\bDAS\b/i;

/** A mesma conta da API: tudo o que se paga em um mês, dividido pelos dias de trabalho. */
function goalOf({ pay, bills, costs }: SetupDraft, vehicle: Vehicle | null): DriverGoal {
  // As contas de todo mês do veículo também são contas fixas.
  const vehicleRecurring = vehicle && costs ? costs.extras.filter(({ bill }) => bill) : [];
  const recurringBills = sumAmounts(
    [...bills, ...vehicleRecurring].map(({ amount }) => cents(amount)),
  );
  const vehicleBills =
    vehicle && costs
      ? yearlyBillsOf(costs).map(({ name, perYear }) => ({
          ...{ vehicle: vehicle.name, name },
          amount: monthOf(perYear),
        }))
      : [];
  const isDasInBills = bills.some(({ description }) => DAS.test(description));
  const charges = pay && { ...pay.charges, isDasInBills };
  const monthlyBills = sumAmounts([
    recurringBills,
    ...vehicleBills.map(({ amount }) => amount),
    ...(charges ? [charges.thirteenth, charges.vacation] : []),
    ...(charges?.das && !isDasInBills ? [charges.das] : []),
  ]);
  const perDay = (amounts: string[]) =>
    pay && toAmount(divideCents(toCents(sumAmounts(amounts)), BigInt(pay.daysPerMonth)));
  const monthlyIncome = pay && cents(pay.monthlyIncome);
  const dailyTarget = perDay([monthlyBills, monthlyIncome ?? '0.00']);
  const variable = vehicle?.variableCostPerKm;
  const cost = costs?.dailyKm && variable ? (Number(variable) * costs.dailyKm).toFixed(2) : null;
  return {
    ...{ monthlyIncome, daysPerMonth: pay?.daysPerMonth ?? null, monthlyBills },
    ...{ dailyMinimum: perDay([monthlyBills]), dailyTarget, recurringBills, vehicleBills, charges },
    driving:
      dailyTarget && cost
        ? { kilometers: costs!.dailyKm!, cost, revenue: sumAmounts([dailyTarget, cost]) }
        : null,
  };
}

/** Para onde vai cada parte. É o que as etapas usam em uma empresa que já existe. */
export interface CompanyApi {
  setPay: (pay: PayData) => Promise<ActionResult>;
  createVehicle: (vehicle: NonNullable<SetupDraft['vehicle']>) => Promise<ActionResult>;
  changeVehicle: (
    id: string,
    change:
      | Pick<NonNullable<SetupDraft['vehicle']>, 'name' | 'plate' | 'fuels'>
      | {
          fixedCosts: YearlyCosts;
        },
  ) => Promise<ActionResult>;
  addPart: (vehicleId: string, part: SetupDraft['parts'][number]) => Promise<ActionResult>;
  createAccount: (account: SetupDraft['accounts'][number]) => Promise<ActionResult>;
  createCard: (card: SetupDraft['cards'][number]) => Promise<ActionResult>;
  createCategory: (category: Created<typeof createCategory>) => Promise<ActionResult>;
  classifyCategory: (
    id: string,
    use: { fromYear: number; activity: string },
  ) => Promise<ActionResult>;
  createRecurring: (bill: SetupDraft['bills'][number]) => Promise<ActionResult>;
}

interface Part {
  step: StepId;
  /** Como a pessoa a reconhece, se der erro. */
  name: string;
  /** Com ele, não é enviado de novo depois de salvo. Sem ele, repetir só confirma o mesmo dado. */
  id?: string;
  send: (api: CompanyApi) => Promise<ActionResult>;
}

/** O que falta salvar, na ordem em que uma parte depende da outra. */
export function pendingParts(draft: SetupDraft): Part[] {
  const { pay, vehicle, costs, saved } = draft;
  const steps = new Set(setupSteps(setupOfDraft(draft)).map(({ id }) => id));
  const parts: Part[] = [];
  if (pay && steps.has('salario')) {
    const { monthlyIncome, daysPerMonth, payDay, owner } = pay;
    const data = { monthlyIncome, daysPerMonth, ...(payDay && owner && { payDay, owner }) };
    parts.push({
      ...{ step: 'salario', name: 'Você e o seu salário' },
      send: (api) => api.setPay(data),
    });
  }
  if (vehicle && steps.has('veiculo')) {
    const { id, name, plate, fuels } = vehicle;
    parts.push(
      saved.includes(id)
        ? {
            ...{ step: 'veiculo', name },
            send: (api) => api.changeVehicle(id, { name, plate, fuels }),
          }
        : { ...{ step: 'veiculo', name, id }, send: (api) => api.createVehicle(vehicle) },
      ...draft.parts.map((part): Part => ({
        ...{ step: 'custos-por-km', name: part.name, id: part.id },
        send: (api) => api.addPart(id, part),
      })),
    );
    if (costs) {
      parts.push({
        ...{ step: 'custos-do-ano', name: 'Custos do ano' },
        send: (api) => api.changeVehicle(id, { fixedCosts: costs }),
      });
    }
  }
  parts.push(
    ...draft.accounts.map((account): Part => ({
      ...{ step: 'dinheiro', name: account.name, id: account.id },
      send: (api) => api.createAccount(account),
    })),
    ...draft.cards.map((card): Part => ({
      ...{ step: 'dinheiro', name: card.name, id: card.id },
      send: (api) => api.createCard(card),
    })),
    ...draft.categories.map(({ use, ...category }): Part => ({
      ...{ step: 'categorias', name: category.name, id: category.id },
      send: async (api) => {
        const created = await api.createCategory(category);
        return created.ok && use ? api.classifyCategory(category.id, use) : created;
      },
    })),
    ...draft.bills.map((bill): Part => ({
      ...{ step: 'contas-do-mes', name: bill.description, id: bill.id },
      send: (api) => api.createRecurring(bill),
    })),
  );
  return parts.filter(({ id }) => id === undefined || !saved.includes(id));
}

interface SaveDraftOptions {
  apiOf: (companyId: string) => CompanyApi;
  /** Guarda o que já foi salvo, para uma nova tentativa continuar daí. */
  keep: (draft: SetupDraft) => void;
  onProgress: (done: number, total: number) => void;
}

export type SaveResult = { ok: true } | { ok: false; message: string; step: StepId };

/** Salva tudo, uma parte de cada vez, e para no primeiro erro. */
export async function saveDraft(
  initial: SetupDraft,
  { apiOf, keep, onProgress }: SaveDraftOptions,
): Promise<SaveResult> {
  let draft = initial;
  const update = (change: Partial<SetupDraft>) => {
    draft = { ...draft, ...change };
    keep(draft);
  };
  const parts = pendingParts(draft);
  const total = parts.length + 2;
  onProgress(0, total);
  if (!draft.companyId) {
    const registered = await registerCompany(draft.company!, (companyId) => update({ companyId }));
    if (!registered.ok) return { ...registered, step: 'empresa' };
  }
  onProgress(1, total);
  const companyId = draft.companyId!;
  const changed = await changeActivities(
    companyId,
    draft.activities.map(({ code }) => code),
  );
  if (!changed.ok) return { ...changed, step: 'ramo' };
  const api = apiOf(companyId);
  for (const [index, { step, name, id, send }] of parts.entries()) {
    onProgress(index + 2, total);
    const result = await send(api);
    if (!result.ok) return { ok: false, step, message: `${name}: ${result.message}` };
    if (id) update({ saved: [...draft.saved, id] });
  }
  return { ok: true };
}
