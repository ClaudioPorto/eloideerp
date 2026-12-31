import { describe, expect, it } from 'vitest';
import {
  availableOf,
  nextSalary,
  ownerDefaults,
  ownerFromLegalName,
  ownerPending,
} from './owner-pay';
import { forecastCash } from './panel';
import type { OwnerRecord } from './session';

const record: OwnerRecord = {
  isMei: true,
  owner: {
    ...{ id: 'dono', name: 'Motorista Fictício', document: '52998224725' },
    ...{ phone: null, specialty: 'Motorista' },
  },
  ...{ salary: '3000.00', daysPerMonth: 22, payDay: 5, charges: null },
  salaryTitle: { id: 'salario', nextDate: '2027-02-05' },
  nextReserve: { date: '2027-01-05', amount: '722.42' },
  ...{ reserves: [], reserved: '722.42', movements: [] },
};
const title = (dueDate: string, openAmount = '3000.00') => ({
  ...{ recurringTitleId: 'salario', dueDate, openAmount },
});

describe('cadastro do dono', () => {
  it.each([
    ['MARIA DA SILVA 52998224725', 'Maria da Silva', '52998224725'],
    ['MARIA DA SILVA 529.982.247-25', 'Maria da Silva', '52998224725'],
    // Nos mais novos, o número é o começo do CNPJ.
    ['12.345.678 JOSÉ E FILHOS', 'José e Filhos', ''],
    ['Motorista Fictício', 'Motorista Fictício', ''],
  ])('lê o nome empresarial %s', (legalName, name, document) => {
    expect(ownerFromLegalName(legalName)).toEqual({ name, document });
  });

  it('a função vem do ramo, e o que já foi salvo vale mais', () => {
    const company = (drives: boolean) => ({
      legalName: 'MARIA 52998224725',
      activities: [{ code: '9602501', name: 'Cabeleireiros' }],
      features: (['VEHICLES', 'DRIVER_SHIFTS'] as const).map((feature) => ({
        ...{ feature, enabled: drives, suggested: drives },
      })),
    });
    const empty = { ...record, owner: null, payDay: null };
    expect(ownerDefaults(company(true), empty)?.specialty).toBe('Motorista');
    expect(ownerDefaults(company(false), empty)?.specialty).toBe('Cabeleireiros');
    expect(ownerDefaults(company(false), record)).toMatchObject({
      specialty: 'Motorista',
      payDay: 5,
    });
    expect(ownerDefaults(company(true), { ...empty, isMei: false })).toBeNull();
  });
});

describe('salário e reserva', () => {
  it('o disponível é o saldo sem o reservado, e pode faltar', () => {
    expect(availableOf('5000.00', record)).toBe('4277.58');
    expect(availableOf('700.00', record)).toBe('-22.42');
    expect(availableOf('700.00', null)).toBe('700.00');
  });

  it('mostra o salário mais antigo em aberto ou o do próximo mês', () => {
    const late = title('2026-12-05', '1000.00');
    expect(nextSalary(record, [title('2027-01-05'), late])).toEqual({
      ...{ date: '2026-12-05', amount: '1000.00' },
    });
    const other = { ...late, recurringTitleId: null };
    expect(nextSalary(record, [other])).toEqual({ date: '2027-02-05', amount: '3000.00' });
    expect(nextSalary({ ...record, salaryTitle: null }, [])).toBeNull();
  });

  it('lembra do cadastro, do salário perto e da reserva gasta', () => {
    const ids = (...args: Parameters<typeof ownerPending>) =>
      ownerPending(...args).map(({ id }) => id);
    const today = '2026-12-31';
    expect(ids({ ...record, owner: null }, [], '0.00', today)).toEqual(['dono']);
    expect(ids({ ...record, isMei: false }, [], '-1.00', today)).toEqual([]);
    expect(ids(record, [title('2027-01-05')], '-22.42', today)).toEqual(['reserva', 'salario']);
    expect(ids(record, [title('2027-01-20')], '0.00', today)).toEqual([]);
    // O de hoje já está entre as contas a pagar.
    expect(ids(record, [title(today)], '0.00', today)).toEqual([]);
  });

  it('a previsão desconta o que ainda vai ser reservado', () => {
    const { nextReserve } = record;
    expect(forecastCash([], '1000.00', '2026-12-31', nextReserve)).toMatchObject({
      ...{ toReserve: '722.42', projected: '277.58' },
    });
    expect(forecastCash([], '1000.00', '2026-11-01', nextReserve).projected).toBe('1000.00');
  });
});
