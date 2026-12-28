import { describe, expect, it } from 'vitest';
import {
  dueParts,
  formatKm,
  formatPlate,
  formatUnitCost,
  parseKm,
  partNeeds,
  profitOf,
  savingText,
  wearText,
} from './vehicles';
import { vehicle } from './vehicles.spec-data';

describe('números', () => {
  it('mostra o custo por km sem esconder os décimos de centavo', () => {
    expect(formatUnitCost('0.008')).toBe('R$\u00A00,008');
    expect(formatUnitCost('0.0324')).toBe('R$\u00A00,0324');
    expect(formatUnitCost('2.5')).toBe('R$\u00A02,50');
    expect(formatKm(52_300)).toBe('52.300 km');
    expect(formatKm('120.5')).toBe('120,5 km');
  });

  it('lê o km do painel', () => {
    expect(['52300', ' 52.300 ', '0'].map(parseKm)).toEqual([52_300, 52_300, 0]);
    expect(['', '52,3', '5.23', '-1', '99999999'].map(parseKm)).toEqual(Array(5).fill(null));
  });

  it('subtrai o custo do preço sem passar por ponto flutuante', () => {
    expect(profitOf('2.50', '0.672')).toBe('1.828');
    expect(profitOf('0.50', '0.672')).toBe('-0.172');
  });

  it('diz se o combustível economiza ou gasta mais', () => {
    expect(['0.2', '-0.05', '0'].map((saving) => savingText(saving, 'GASOLINE'))).toEqual([
      'Economiza R$\u00A00,20 por km no lugar de gasolina',
      'Gasta mais R$\u00A00,05 por km no lugar de gasolina',
      'Custa o mesmo por km no lugar de gasolina',
    ]);
    expect(savingText('0.2', 'GAS')).toContain('no lugar de gás (GNV)');
  });

  it('põe o traço só na placa antiga', () => {
    expect(['ABC1234', 'ABC1D23'].map(formatPlate)).toEqual(['ABC-1234', 'ABC1D23']);
  });
});

describe('trocas', () => {
  it('diz quanto falta e os dias só quando estão perto', () => {
    const texts = [
      { remainingKm: 800, daysLeft: 1 },
      { remainingKm: 45_000, daysLeft: 900 },
      { remainingKm: 0 },
      { remainingKm: -1200 },
    ];
    expect(vehicle(texts).parts.map(wearText)).toEqual([
      'Faltam 800 km, cerca de 1 dia',
      'Faltam 45.000 km',
      'Chegou a hora de trocar',
      'Passou 1.200 km da hora de trocar',
    ]);
  });

  it('põe a mais atrasada primeiro e só leva às compras o que sai do estoque', () => {
    const tire = { id: 'pneu', name: 'Pneu', unit: 'UNIT' as const, tracksStock: true };
    const gol = vehicle([
      { name: 'Pneus', product: tire, quantity: '4', remainingKm: 500 },
      { name: 'Óleo', remainingKm: -10, status: 'DUE' },
      { name: 'Correia', status: 'OK', product: tire },
    ]);
    const vehicles = [gol, { ...gol, archived: true }];
    expect(dueParts(vehicles).map(({ part }) => part.name)).toEqual(['Óleo', 'Pneus']);
    expect(partNeeds(vehicles)).toEqual([{ productId: 'pneu', quantity: '4' }]);
  });
});
