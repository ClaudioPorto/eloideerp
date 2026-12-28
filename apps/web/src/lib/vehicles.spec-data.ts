import type { Vehicle, VehiclePart } from './session';

/** Veículo fictício dos testes, com as trocas em `parts`. */
export const vehicle = (parts: Partial<VehiclePart>[], data: Partial<Vehicle> = {}): Vehicle => ({
  id: 'gol',
  name: 'Gol',
  plate: null,
  fuels: [
    {
      ...{ fuel: 'GASOLINE', consumption: '10', fuelPrice: '6', product: null },
      use: {
        ...{ consumption: '10', price: '6', priceSource: 'INFORMED' },
        ...{ costPerKm: '0.6', isMeasured: false },
      },
      ...{ savingPerKm: '0', yearlySaving: null, isCheapest: false },
    },
  ],
  isMain: true,
  archived: false,
  createdAt: '2026-12-01T12:00:00.000Z',
  odometer: 50_000,
  lastReading: { date: '2026-12-01', odometer: 50_000 },
  since: '2026-12-01',
  kilometers: 0,
  soldKilometers: 0,
  parts: parts.map((part, index) => ({
    id: `item-${index}`,
    name: 'Óleo',
    product: null,
    quantity: '1',
    unitCost: '400.00',
    isCostFromProduct: false,
    lifespanKm: 10_000,
    installedAtKm: 40_800,
    replaced: false,
    costPerKm: '0.04',
    remainingKm: 800,
    daysLeft: null,
    status: 'SOON',
    ...part,
  })),
  fixedCosts: null,
  variableCostPerKm: '0.64',
  costPerKm: '0.64',
  ...data,
});
