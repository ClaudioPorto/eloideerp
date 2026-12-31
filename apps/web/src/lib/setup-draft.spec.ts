import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from './api-client';
import { setupSteps } from './setup';
import {
  type CompanyApi,
  emptyDraft,
  parseDraft,
  saveDraft,
  type SetupDraft,
  setupOfDraft,
} from './setup-draft';

const charges = { thirteenth: '272.73', vacation: '363.64', das: '92.15', total: '728.52' };

const owner = {
  ...{ name: 'Motorista Fictício', document: '52998224725' },
  ...{ phone: '', specialty: 'Motorista' },
};

/** Motorista fictício, com tudo preenchido. */
const draft = (change: Partial<SetupDraft> = {}): SetupDraft => ({
  ...emptyDraft('pessoa@example.com'),
  company: { cnpj: '12ABC34501DE35', legalName: 'Fictícia', tradeName: '', meiSince: '2024-03-15' },
  activities: [
    { code: '4923002', name: 'Motorista', features: ['VEHICLES', 'DRIVER_SHIFTS', 'STOCK'] },
  ],
  pay: { monthlyIncome: '3000', daysPerMonth: 22, payDay: 5, owner, charges },
  vehicle: {
    ...{ id: 'gol', name: 'Gol', plate: null, odometer: 50_000 },
    fuels: [{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6', productId: null }],
  },
  parts: [
    {
      ...{ id: 'oleo', name: 'Óleo', quantity: '1', unitCost: '200', lifespanKm: 10_000 },
      productId: null,
    },
  ],
  costs: {
    ...{ insurance: '2400', vehicleTax: '1200', licensing: null, otherYearly: null },
    ...{ purchasePrice: null, resalePrice: null, yearsOfUse: null },
    ...{ dailyKm: 150, includesSalary: false, extras: [] },
  },
  categories: [
    {
      ...{ id: 'corridas', name: 'Corridas', kind: 'INCOME', parentId: null },
      use: { fromYear: 2026, activity: 'SERVICE' },
    },
  ],
  ...change,
});

describe('rascunho', () => {
  it('é lido do aparelho só por quem o preencheu', () => {
    const stored = JSON.stringify(draft());
    expect(parseDraft(stored, 'pessoa@example.com')).toEqual(draft());
    for (const other of [stored, null, '{', 'null']) {
      expect(parseDraft(other, 'outra@example.com')).toEqual(emptyDraft('outra@example.com'));
    }
  });

  it('segue as etapas do ramo, com a empresa em primeiro', () => {
    const steps = (value: SetupDraft) => setupSteps(setupOfDraft(value)).map(({ id }) => id);
    expect(steps(draft()).slice(0, 4)).toEqual(['empresa', 'ramo', 'salario', 'veiculo']);
    expect(steps(draft({ activities: [] }))).not.toContain('veiculo');
  });

  it('calcula o custo do km e os km do ano', () => {
    const [car] = setupOfDraft(draft()).vehicles;
    expect(car).toMatchObject({ variableCostPerKm: '0.62', costPerKm: '0.710909' });
    expect(car!.fixedCosts).toMatchObject({ yearlyKm: 39_600, perYear: '3600.00' });
    const costs = { ...draft().costs!, includesSalary: true };
    // (3.000,00 + 728,52) × 12, mais os R$ 3.600,00.
    expect(setupOfDraft(draft({ costs })).vehicles[0]!.fixedCosts).toMatchObject({
      perYear: '48342.24',
    });
  });

  it('a meta paga as contas, os custos do veículo, o salário e os encargos', () => {
    const bill = (description: string, amount: string) => ({
      ...{ id: description, description, amount, categoryId: 'x', contactId: null, cardId: null },
      ...{ dueDate: '2027-01-10', competenceDate: '2027-01-10' },
    });
    const goal = (bills: SetupDraft['bills']) => setupOfDraft(draft({ bills })).goal;
    // 185,95 de contas, 300,00 do veículo, 728,52 de encargos e 3.000,00 de salário, em 22 dias.
    expect(goal([bill('Internet', '185.95')])).toMatchObject({
      ...{ recurringBills: '185.95', monthlyBills: '1214.47' },
      ...{ dailyMinimum: '55.20', dailyTarget: '191.57' },
      driving: { kilometers: 150, cost: '93.00', revenue: '284.57' },
    });
    // A parcela do veículo é conta fixa: entra inteira, uma vez só.
    const bill900 = { nextDueDate: '2027-01-10', installments: { total: 48, paid: 12 } };
    const extras = [
      { name: 'Financiamento', amount: '900', period: 'MONTH' as const, bill: bill900 },
    ];
    const financed = setupOfDraft(draft({ costs: { ...draft().costs!, extras } }));
    expect(financed.goal).toMatchObject({ recurringBills: '900.00', monthlyBills: '1928.52' });
    expect(financed.goal!.vehicleBills.map(({ name }) => name)).toEqual(['Seguro', 'IPVA']);
    expect(financed.vehicles[0]!.fixedCosts).toMatchObject({ perYear: '14400.00' });
    // A perda de R$ 4.000,00 por ano só soma quando não há parcelas.
    const loss = { purchasePrice: '60000', resalePrice: '40000', yearsOfUse: 5 };
    const losing = (extras: SetupDraft['costs'] & object) =>
      setupOfDraft(draft({ costs: extras })).vehicles[0]!.fixedCosts;
    expect(losing({ ...draft().costs!, ...loss, extras })).toMatchObject({
      ...{ perYear: '14400.00', yearlyDepreciation: '4000.00', countsDepreciation: false },
    });
    expect(losing({ ...draft().costs!, ...loss })).toMatchObject({ perYear: '7600.00' });
    // O DAS que já é uma conta do mês não entra duas vezes.
    expect(goal([bill('DAS do MEI', '92.15')])).toMatchObject({ monthlyBills: '1028.52' });
  });
});

describe('salvar', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** API de mentira, que anota o que recebeu e recusa o que estiver em `failing`. */
  function fakeApi(failing = new Set<string>()) {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (path: string) => {
      calls.push(path);
      return Response.json([{ id: 'empresa-1' }]);
    });
    const answer = (name: string) => async (): Promise<ActionResult> => {
      calls.push(name);
      return failing.has(name) ? { ok: false, message: 'recusado' } : { ok: true };
    };
    const names = ['setPay', 'createVehicle', 'changeVehicle', 'addPart', 'createAccount'];
    const others = ['createCard', 'createCategory', 'classifyCategory', 'createRecurring'];
    const api = Object.fromEntries(
      [...names, ...others].map((name) => [name, answer(name)]),
    ) as unknown as CompanyApi;
    return { calls, api };
  }

  it('envia tudo só agora, com o salário antes dos custos', async () => {
    const { calls, api } = fakeApi();
    const progress = vi.fn();
    const result = await saveDraft(draft(), {
      ...{ apiOf: () => api, keep: () => {}, onProgress: progress },
    });
    expect(result).toEqual({ ok: true });
    expect(calls).toEqual([
      ...['/api/v1/companies', '/api/v1/companies/empresa-1/activities'],
      ...['setPay', 'createVehicle', 'addPart', 'changeVehicle'],
      ...['createCategory', 'classifyCategory'],
    ]);
    expect(progress).toHaveBeenLastCalledWith(6, 7);
  });

  it('para no erro, diz a etapa e depois continua sem repetir', async () => {
    const failing = new Set(['addPart']);
    const { calls, api } = fakeApi(failing);
    let kept = draft();
    const options = {
      ...{ apiOf: () => api, onProgress: () => {} },
      keep: (next: SetupDraft) => (kept = next),
    };
    expect(await saveDraft(kept, options)).toEqual({
      ...{ ok: false, step: 'custos-por-km', message: 'Óleo: recusado' },
    });
    expect(kept).toMatchObject({ companyId: 'empresa-1', saved: ['gol'] });
    failing.clear();
    calls.length = 0;
    expect(await saveDraft(kept, options)).toEqual({ ok: true });
    expect(calls).not.toContain('/api/v1/companies');
    expect(calls).not.toContain('createVehicle');
    // O veículo já salvo recebe o que a pessoa tiver corrigido.
    expect(calls.filter((name) => name === 'changeVehicle')).toHaveLength(2);
  });
});
