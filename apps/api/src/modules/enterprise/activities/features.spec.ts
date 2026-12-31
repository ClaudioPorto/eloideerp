import { describe, expect, it } from 'vitest';
import { featureStates } from './features.ts';

const enabled = (codes: string[], choices: Parameters<typeof featureStates>[1] = []) =>
  featureStates(codes, choices)
    .filter((state) => state.enabled)
    .map(({ feature }) => feature);

const EVERYTHING = ['VEHICLES', 'DRIVER_SHIFTS', 'APPOINTMENTS', 'STOCK'];

describe('featureStates', () => {
  it.each([
    ['táxi', '4923001', EVERYTHING],
    ['motorista de aplicativo', '5229099', EVERYTHING],
    ['motorista com carro próprio', '4923002', EVERYTHING],
    ['entregador', '5320202', EVERYTHING],
    ['frete', '4930201', ['VEHICLES', 'APPOINTMENTS', 'STOCK']],
    ['salão de beleza', '9602501', ['APPOINTMENTS', 'STOCK']],
    ['loja de autopeças', '4530703', ['STOCK']],
    ['oficina mecânica', '4520001', ['APPOINTMENTS', 'STOCK']],
    ['padaria', '1091102', ['STOCK']],
    ['mercado', '4712100', ['STOCK']],
    ['loja de roupas', '4781400', ['STOCK']],
    ['pedreiro', '4399103', ['APPOINTMENTS', 'STOCK']],
    ['serralheiro', '2542000', ['APPOINTMENTS', 'STOCK']],
    ['contador', '6920601', ['APPOINTMENTS']],
  ])('%s', (_name, code, features) => {
    expect(enabled([code])).toEqual(features);
  });

  it('sem atividade informada, mostra tudo', () => {
    expect(enabled([])).toEqual(EVERYTHING);
  });

  it('soma a atividade principal e as outras', () => {
    expect(enabled(['4712100', '4930201'])).toEqual(['VEHICLES', 'APPOINTMENTS', 'STOCK']);
  });

  it('a escolha da pessoa vale mais que o ramo, que continua como sugestão', () => {
    const states = featureStates(
      ['4712100'],
      [
        { feature: 'VEHICLES', enabled: true },
        { feature: 'STOCK', enabled: false },
      ],
    );
    expect(states).toEqual([
      { feature: 'VEHICLES', enabled: true, suggested: false },
      { feature: 'DRIVER_SHIFTS', enabled: false, suggested: false },
      { feature: 'APPOINTMENTS', enabled: false, suggested: false },
      { feature: 'STOCK', enabled: false, suggested: true },
    ]);
  });

  it('sem veículos, não há turnos', () => {
    const off = [{ feature: 'VEHICLES' as const, enabled: false }];
    expect(enabled(['4923001'], off)).toEqual(['APPOINTMENTS', 'STOCK']);
  });
});
