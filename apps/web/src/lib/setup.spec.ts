import { describe, expect, it } from 'vitest';
import type { Category, Company, FixedCosts, RecurringTitle } from './session';
import {
  expenseCategoryFor,
  listNames,
  mainVehicle,
  missingSteps,
  nextDueDate,
  reachableStep,
  resumeAt,
  type SetupData,
  setupSteps,
  suggestedBills,
  suggestedCategories,
  suggestedParts,
} from './setup';
import { vehicle } from './vehicles.spec-data';

const ALL = ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'] as const;

/** Empresa com a atividade `code`, que usa `features`. */
const company = (
  code: string | null,
  features: readonly (typeof ALL)[number][] = ALL,
): Pick<Company, 'activities' | 'features'> => ({
  activities: code ? [{ code, name: 'Atividade' }] : [],
  features: ALL.map((feature) => ({
    feature,
    enabled: features.includes(feature),
    suggested: features.includes(feature),
  })),
});

const DRIVER = company('4923002');
const SALON = company('9602501', ['APPOINTMENTS', 'STOCK']);

const OWNER = {
  ...{ id: 'dono', name: 'Motorista Fictício', document: '52998224725' },
  ...{ phone: null, specialty: 'Motorista' },
};

const category = (name: string, kind: Category['kind'], archived = false): Category => ({
  ...{ id: name, name, kind, archived },
  parentId: null,
});

const setup = (data: Partial<SetupData> = {}): SetupData => ({
  company: DRIVER,
  hasFinancial: true,
  hasFiscal: true,
  vehicles: [],
  accounts: [],
  cards: [],
  categories: [],
  revenueCategories: [],
  recurring: [],
  goal: null,
  pay: { isMei: true, owner: null, payDay: null },
  ...data,
});

const ids = (steps: { id: string }[]) => steps.map(({ id }) => id);

describe('etapas do cadastro', () => {
  it('motorista de aplicativo passa por todas', () => {
    expect(ids(setupSteps(setup()))).toEqual([
      ...['ramo', 'salario', 'veiculo', 'combustiveis', 'custos-por-km', 'custos-do-ano'],
      ...['dinheiro', 'categorias', 'contas-do-mes'],
    ]);
  });

  it('só pergunta do veículo a quem o ramo usa', () => {
    const others = ['ramo', 'salario', 'dinheiro', 'categorias', 'contas-do-mes'];
    expect(ids(setupSteps(setup({ company: SALON })))).toEqual(others);
    // Sem o ramo, tudo está ligado, mas ainda não se sabe se há veículo.
    expect(ids(setupSteps(setup({ company: company(null) })))).toEqual(others);
  });

  it('sem o financeiro no contrato, só pergunta o ramo', () => {
    expect(ids(setupSteps(setup({ hasFinancial: false })))).toEqual(['ramo']);
  });

  it('continua na primeira que falta e termina no resumo', () => {
    expect(resumeAt(setupSteps(setup({ company: company(null) })))).toBe('ramo');
    expect(resumeAt(setupSteps(setup()))).toBe('salario');
    // O salário informado antes, sem o cadastro do dono, ainda não basta no MEI.
    const goal = { monthlyIncome: '3000.00' } as SetupData['goal'];
    expect(resumeAt(setupSteps(setup({ goal })))).toBe('salario');
    const pay = { ...{ isMei: true, payDay: 5 }, owner: OWNER };
    const other = { isMei: false, owner: null, payDay: null };
    expect(resumeAt(setupSteps(setup({ goal, pay: other })))).toBe('veiculo');
    expect(resumeAt(setupSteps(setup({ goal, pay })))).toBe('veiculo');
    const noFuel = vehicle([], { variableCostPerKm: null, costPerKm: null });
    expect(resumeAt(setupSteps(setup({ goal, pay, vehicles: [noFuel] })))).toBe('combustiveis');
    expect(resumeAt(setupSteps(setup({ goal, pay, vehicles: [vehicle([])] })))).toBe(
      'custos-por-km',
    );

    const salon = setup({
      ...{ company: SALON, pay },
      accounts: [
        {
          ...{ id: 'a', name: 'Caixa', kind: 'CASH', openingBalance: '0.00' },
          ...{ openingDate: '2026-12-31', archived: false },
        },
      ],
      categories: [category('Serviços', 'INCOME'), category('Material', 'EXPENSE')],
    });
    // Conta fixa pode não existir: não conta como falta.
    expect(missingSteps(setupSteps(salon))).toEqual([]);
    expect(resumeAt(setupSteps(salon))).toBe('pronto');
    const unclassified = {
      ...{ id: 'Serviços', name: 'Serviços', archived: false, activity: null },
      amount: '0.00',
    };
    expect(resumeAt(setupSteps({ ...salon, revenueCategories: [unclassified] }))).toBe(
      'categorias',
    );
  });

  it('o que está arquivado não conta', () => {
    const steps = setupSteps(
      setup({
        vehicles: [vehicle([], { archived: true })],
        categories: [category('Corridas', 'INCOME', true), category('Outras', 'EXPENSE')],
      }),
    );
    expect(ids(missingSteps(steps))).toEqual(
      expect.arrayContaining(['veiculo', 'categorias', 'dinheiro']),
    );
  });

  it('pede antes o que a etapa precisa', () => {
    const at = (data: SetupData, wanted: string) => reachableStep(setupSteps(data), wanted)?.id;
    expect(at(setup(), 'custos-do-ano')).toBe('veiculo');
    expect(at(setup(), 'dinheiro')).toBe('dinheiro');
    expect(at(setup({ company: company(null) }), 'dinheiro')).toBe('ramo');
    expect(at(setup({ vehicles: [vehicle([])] }), 'custos-do-ano')).toBe('custos-do-ano');
    expect(at(setup({ company: SALON }), 'veiculo')).toBeUndefined();
    expect(at(setup(), 'inventada')).toBeUndefined();
  });

  it('escreve o que falta em uma frase', () => {
    expect(listNames(['o veículo', 'o caixa', 'as categorias'])).toBe(
      'o veículo, o caixa e as categorias',
    );
  });
});

describe('veículo do guia', () => {
  it('é o principal ou, sem ele, o primeiro ativo', () => {
    const [old, second, main] = [
      vehicle([], { id: 'velho', archived: true, isMain: false }),
      vehicle([], { id: 'segundo', isMain: false }),
      vehicle([], { id: 'principal' }),
    ];
    expect(mainVehicle([old!, second!, main!])?.id).toBe('principal');
    expect(mainVehicle([old!, second!])?.id).toBe('segundo');
    expect(mainVehicle([old!])).toBeUndefined();
  });
});

describe('sugestões', () => {
  it('tira das trocas as que o veículo já tem', () => {
    const names = suggestedParts(vehicle([{ name: 'pneus' }])).map(({ name }) => name);
    expect(names).toContain('Troca de óleo e filtro');
    expect(names).not.toContain('Pneus');
  });

  it('carro elétrico não troca óleo nem correia', () => {
    const [fuel] = vehicle([]).fuels;
    const electric = vehicle([], { fuels: [{ ...fuel, fuel: 'ELECTRIC' }] });
    expect(suggestedParts(electric).map(({ name }) => name)).toEqual([
      ...['Pneus', 'Alinhamento e balanceamento', 'Pastilhas de freio (jogo)'],
    ]);
  });

  it.each([
    ['4923002', ALL, 'Corridas', 'SERVICE'],
    ['5229099', ALL, 'Corridas', 'SERVICE'],
    // Entre cidades, a receita conta em outro campo da declaração.
    ['4929902', ALL, 'Corridas', null],
    ['4930202', ['VEHICLES'] as const, 'Fretes', null],
    ['4781400', ['STOCK'] as const, 'Vendas', 'COMMERCE'],
    ['4520001', ['STOCK'] as const, 'Serviços', 'SERVICE'],
    ['1091102', ['STOCK'] as const, 'Vendas', 'INDUSTRY'],
    ['5611201', ['STOCK'] as const, 'Vendas', null],
    ['9602501', ['APPOINTMENTS'] as const, 'Serviços', 'SERVICE'],
  ])('CNAE %s: a receita é %s', (code, features, name, activity) => {
    const [income] = suggestedCategories(company(code, features), []);
    expect(income).toEqual({ name, kind: 'INCOME', activity });
  });

  it('não repete categoria ativa, e a arquivada pode voltar', () => {
    const names = suggestedCategories(DRIVER, [
      category('combustivel', 'EXPENSE'),
      category('Corridas', 'INCOME', true),
    ]).map(({ name }) => name);
    expect(names).not.toContain('Combustível');
    expect(names).toContain('Corridas');
  });

  it('não repete conta fixa e acha a categoria dela', () => {
    const recurring = [{ description: 'das do mei' }] as RecurringTitle[];
    const names = suggestedBills(DRIVER, recurring).map(({ name }) => name);
    expect(names).not.toContain('DAS do MEI');
    expect(names).toContain('Seguro do veículo');
    // O seguro que já está nos custos do ano entraria duas vezes na meta.
    const insured = vehicle([], {
      fixedCosts: { insurance: '2400.00', extras: [] } as unknown as FixedCosts,
    });
    const left = suggestedBills(DRIVER, [], { vehicle: insured }).map(({ name }) => name);
    expect(left).not.toContain('Seguro do veículo');
    // O DAS que já é reservado com os encargos também.
    expect(left).toContain('DAS do MEI');
    const reserved = suggestedBills(DRIVER, [], { hasDas: true }).map(({ name }) => name);
    expect(reserved).not.toContain('DAS do MEI');
    expect(left).toContain('Parcela ou aluguel do veículo');
    const categories = [
      category('Corridas', 'INCOME'),
      category('Antiga', 'EXPENSE', true),
      category('Outras', 'EXPENSE'),
      category('Contas do mês', 'EXPENSE'),
    ];
    expect(expenseCategoryFor('Contas do mês', categories)?.name).toBe('Contas do mês');
    expect(expenseCategoryFor('Não existe', categories)?.name).toBe('Outras');
  });
});

describe('próximo vencimento', () => {
  it.each([
    ['2026-12-31', 31, '2026-12-31'],
    ['2026-12-31', 5, '2027-01-05'],
    ['2026-12-10', 20, '2026-12-20'],
    ['2027-02-10', 31, '2027-02-28'],
    ['2027-01-31', 30, '2027-02-28'],
  ])('em %s, dia %i vence em %s', (today, day, expected) => {
    expect(nextDueDate(today, day)).toBe(expected);
  });
});
