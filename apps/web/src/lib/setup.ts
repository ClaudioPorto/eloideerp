import { isEnabled } from './features';
import type {
  Account,
  Card,
  Category,
  Company,
  DriverGoal,
  OwnerRecord,
  RecurringTitle,
  RevenueActivity,
  RevenueCategory,
  Vehicle,
} from './session';

/** O que já foi cadastrado, para o guia continuar de onde a pessoa parou. */
export interface SetupData {
  /** Só no cadastro de uma empresa nova: se a pessoa já informou os dados dela. */
  hasCompanyData?: boolean;
  company: Pick<Company, 'activities' | 'features'>;
  /** Contratado. Sem o financeiro, o guia só pergunta o que a empresa faz. */
  hasFinancial: boolean;
  hasFiscal: boolean;
  vehicles: Vehicle[];
  accounts: Account[];
  cards: Card[];
  categories: Category[];
  /** Vazia sem o módulo fiscal: aí, não há o que classificar. */
  revenueCategories: RevenueCategory[];
  recurring: RecurringTitle[];
  goal: DriverGoal | null;
  /** O dono do MEI. Nulo sem o financeiro. */
  pay: Pick<OwnerRecord, 'isMei' | 'owner' | 'payDay'> | null;
}

const STEPS = {
  empresa: { title: 'Sua empresa', missing: 'os dados da empresa' },
  ramo: { title: 'O que a sua empresa faz', missing: 'o que a empresa faz' },
  salario: { title: 'Você e o seu salário', missing: 'o seu cadastro e o seu salário' },
  veiculo: { title: 'Seu veículo', missing: 'o veículo' },
  combustiveis: { title: 'Combustíveis', missing: 'o consumo e o preço do combustível' },
  'custos-por-km': { title: 'Custos por km', missing: 'pneus, óleo e outras trocas' },
  'custos-do-ano': { title: 'Custos do ano', missing: 'seguro, IPVA e outros custos do ano' },
  dinheiro: { title: 'Onde fica o dinheiro', missing: 'o caixa ou o banco' },
  categorias: { title: 'Categorias', missing: 'as categorias de receitas e despesas' },
  'contas-do-mes': { title: 'Contas do mês', missing: 'as contas do mês' },
} as const;

export type StepId = keyof typeof STEPS;

export interface SetupStep {
  id: StepId;
  title: string;
  done: boolean;
  /**
   * `required`: sem ela, o sistema não funciona. `important`: dá para pular, mas algum número sai
   * incompleto. `optional`: pode não existir.
   */
  need: 'required' | 'important' | 'optional';
  /** Como aparece na lista do que falta. */
  missing: string;
}

export const SETUP_PATH = '/primeiros-passos';
/** A tela depois da última etapa. */
export const SETUP_END = 'pronto';

/** O guia de quem ainda não tem empresa: nada é salvo até a última tela. */
export const NEW_COMPANY_PATH = '/cadastrar-empresa';

export const stepPath = (id: StepId | typeof SETUP_END) => `${SETUP_PATH}/${id}`;

const isActive = ({ archived }: { archived: boolean }) => !archived;

/** O guia trata de um veículo só. Os outros são cadastrados na tela de veículos. */
export const mainVehicle = (vehicles: Vehicle[]): Vehicle | undefined => {
  const active = vehicles.filter(isActive);
  return active.find(({ isMain }) => isMain) ?? active[0];
};

/** Só pergunta do veículo a quem o ramo usa: sem o ramo, tudo está ligado. */
const usesVehicle = ({ activities, features }: SetupData['company']) =>
  activities.length > 0 &&
  isEnabled({ features }, 'VEHICLES') &&
  features.some(({ feature, suggested }) => feature === 'VEHICLES' && suggested);

export const usesShifts = (company: SetupData['company']) =>
  usesVehicle(company) && isEnabled(company, 'DRIVER_SHIFTS');

/** As etapas desta empresa, na ordem. As que dependem do ramo só aparecem depois dele. */
export function setupSteps(data: SetupData): SetupStep[] {
  const { company, hasFinancial, accounts, categories, revenueCategories, recurring, goal, pay } =
    data;
  const step = (id: StepId, done: boolean, need: SetupStep['need'] = 'required'): SetupStep => ({
    ...{ id, done, need },
    ...STEPS[id],
  });
  const steps = [
    ...(data.hasCompanyData === undefined ? [] : [step('empresa', data.hasCompanyData)]),
    step('ramo', company.activities.length > 0),
  ];
  if (!hasFinancial) return steps;
  if (pay?.isMei) steps.push(step('salario', pay.owner !== null, 'important'));
  else if (usesVehicle(company)) {
    steps.push(step('salario', goal?.monthlyIncome != null, 'important'));
  }
  if (usesVehicle(company)) {
    const vehicle = mainVehicle(data.vehicles);
    steps.push(
      step('veiculo', vehicle !== undefined),
      step('combustiveis', typeof vehicle?.variableCostPerKm === 'string'),
      step('custos-por-km', (vehicle?.parts.length ?? 0) > 0, 'important'),
      step('custos-do-ano', Boolean(vehicle?.fixedCosts), 'important'),
    );
  }
  const active = categories.filter(isActive);
  const isClassified = revenueCategories.every(({ archived, activity }) => archived || activity);
  steps.push(
    step('dinheiro', accounts.some(isActive)),
    step(
      'categorias',
      isClassified && (['INCOME', 'EXPENSE'] as const).every((kind) => hasKind(active, kind)),
    ),
    step('contas-do-mes', recurring.length > 0, 'optional'),
  );
  return steps;
}

const hasKind = (categories: Category[], kind: Category['kind']) =>
  categories.some((category) => category.kind === kind);

/** O que ainda falta, sem contar o que pode não existir. */
export const missingSteps = (steps: SetupStep[]) =>
  steps.filter(({ done, need }) => !done && need !== 'optional');

const LIST = new Intl.ListFormat('pt-BR');

/** ["o veículo", "o caixa"] vira "o veículo e o caixa". */
export const listNames = (names: string[]): string => LIST.format(names);

/** Antes do ramo, ainda não se sabe quais são as próximas. */
export const knowsAllSteps = (steps: SetupStep[]) =>
  steps.every(({ id, done }) => id !== 'ramo' || done);

/** Endereço de cada etapa. */
export type PathOf = (id: StepId | typeof SETUP_END) => string;

/** Para onde o guia leva quem chega sem dizer a etapa. */
export const resumeAt = (steps: SetupStep[]): StepId | typeof SETUP_END =>
  missingSteps(steps)[0]?.id ?? SETUP_END;

/**
 * Etapa que a pessoa pode ver agora. Sem o ramo, não se sabe o que perguntar; sem o veículo, não há
 * onde guardar os custos dele. `null` se a etapa pedida não existe para esta empresa.
 */
export function reachableStep(steps: SetupStep[], wanted: string): SetupStep | null {
  const index = steps.findIndex(({ id }) => id === wanted);
  if (index === -1) return null;
  const needsVehicle = ['combustiveis', 'custos-por-km', 'custos-do-ano'].includes(wanted);
  const before = steps
    .slice(0, index)
    .find(
      ({ id, done }) =>
        !done && (id === 'empresa' || id === 'ramo' || (needsVehicle && id === 'veiculo')),
    );
  return before ?? steps[index]!;
}

export interface PartSuggestion {
  name: string;
  quantity: string;
  lifespanKm: number;
}

const WHEELS: PartSuggestion[] = [
  { name: 'Pneus', quantity: '4', lifespanKm: 50_000 },
  { name: 'Alinhamento e balanceamento', quantity: '1', lifespanKm: 10_000 },
  { name: 'Pastilhas de freio (jogo)', quantity: '1', lifespanKm: 30_000 },
];
const ENGINE: PartSuggestion[] = [
  { name: 'Troca de óleo e filtro', quantity: '1', lifespanKm: 10_000 },
  { name: 'Correia dentada', quantity: '1', lifespanKm: 60_000 },
];

const sameName = (a: string, b: string) =>
  a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/**
 * Trocas comuns que ainda não estão no veículo. As durações são só um ponto de partida, que a
 * pessoa confere e muda. Um carro só elétrico não troca óleo nem correia.
 */
export function suggestedParts({ fuels, parts }: Pick<Vehicle, 'fuels' | 'parts'>) {
  const isElectric = fuels.every(({ fuel }) => fuel === 'ELECTRIC');
  const [oil, belt] = ENGINE as [PartSuggestion, PartSuggestion];
  return (isElectric ? WHEELS : [oil, ...WHEELS, belt]).filter(
    ({ name }) => !parts.some((part) => sameName(part.name, name)),
  );
}

export interface CategorySuggestion {
  name: string;
  kind: Category['kind'];
  /** Como a receita conta no limite do MEI. Nulo quando depende do que a empresa vende. */
  activity: RevenueActivity | null;
}

const BILLS_CATEGORY = 'Contas do mês';

const income = (name: string, activity: RevenueActivity | null): CategorySuggestion => ({
  ...{ name, activity },
  kind: 'INCOME',
});

/** O que a empresa vende, pelo código da atividade principal. A pessoa confere antes de salvar. */
function suggestedIncome(company: SetupData['company']): CategorySuggestion {
  const code = company.activities[0]?.code ?? '';
  const starts = (...prefixes: string[]) => prefixes.some((prefix) => code.startsWith(prefix));
  // Entre cidades, o transporte conta junto com o comércio na declaração do MEI: a pessoa escolhe.
  if (usesShifts(company)) return income('Corridas', starts('4922', '4929') ? null : 'SERVICE');
  if (starts('49')) return income('Fretes', null);
  if (starts('4520', '4543')) return income('Serviços', 'SERVICE');
  if (starts('45', '46', '47')) return income('Vendas', 'COMMERCE');
  if (starts('1', '2', '30', '31', '32')) return income('Vendas', 'INDUSTRY');
  if (starts('0', '56')) return income('Vendas', null);
  return income('Serviços', 'SERVICE');
}

/** Categorias para começar, sem as que já existem. */
export function suggestedCategories(
  company: SetupData['company'],
  categories: Category[],
): CategorySuggestion[] {
  const suggestedKind = suggestedIncome(company);
  const spending = usesVehicle(company)
    ? ['Combustível', 'Manutenção do veículo', 'Seguro e impostos do veículo']
    : [suggestedKind.name === 'Vendas' ? 'Compra de mercadorias' : 'Material de trabalho'];
  return [
    suggestedKind,
    ...[...spending, 'Impostos e taxas', BILLS_CATEGORY, 'Outras despesas'].map(
      (name): CategorySuggestion => ({ name, kind: 'EXPENSE', activity: null }),
    ),
  ].filter(
    ({ name, kind }) =>
      !categories.some((item) => isActive(item) && item.kind === kind && sameName(item.name, name)),
  );
}

export interface BillSuggestion {
  name: string;
  /** Categoria em que entra, se ela existe. */
  category: string;
}

/**
 * Contas comuns que se repetem todo mês e ainda não foram cadastradas. O que já está nos custos do
 * ano do veículo ou nos encargos do salário (`hasDas`) não aparece de novo: entraria duas vezes na
 * meta.
 */
export function suggestedBills(
  company: SetupData['company'],
  recurring: Pick<RecurringTitle, 'description'>[],
  { vehicle, hasDas = false }: { vehicle?: Vehicle | undefined; hasDas?: boolean } = {},
) {
  const costs = vehicle?.fixedCosts;
  const hasExtras = (costs?.extras.length ?? 0) > 0;
  const all: BillSuggestion[] = [
    ...(hasDas ? [] : [{ name: 'DAS do MEI', category: 'Impostos e taxas' }]),
    { name: 'Celular e internet', category: BILLS_CATEGORY },
    { name: 'Aluguel', category: BILLS_CATEGORY },
    ...(usesVehicle(company)
      ? [
          ...(hasExtras
            ? []
            : [{ name: 'Parcela ou aluguel do veículo', category: BILLS_CATEGORY }]),
          ...(costs?.insurance
            ? []
            : [{ name: 'Seguro do veículo', category: 'Seguro e impostos do veículo' }]),
        ]
      : [{ name: 'Água e luz', category: BILLS_CATEGORY }]),
  ];
  return all.filter(({ name }) => !recurring.some((title) => sameName(title.description, name)));
}

/** A categoria de despesa com este nome ou, sem ela, a primeira. */
export const expenseCategoryFor = (name: string, categories: Category[]): Category | undefined => {
  const expenses = categories.filter((item) => isActive(item) && item.kind === 'EXPENSE');
  return expenses.find((item) => sameName(item.name, name)) ?? expenses[0];
};

/**
 * Próximo vencimento, de hoje em diante, de uma conta que vence no dia `day`. Em mês mais curto,
 * vale o último dia.
 */
export function nextDueDate(today: string, day: number): string {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const dateIn = (offset: number) => {
    const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1 + offset, Math.min(day, lastDay)))
      .toISOString()
      .slice(0, 10);
  };
  const thisMonth = dateIn(0);
  return thisMonth >= today ? thisMonth : dateIn(1);
}
