'use client';

import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import type { PayData } from '../../../components/pay-fields';
import type { ActionResult } from '../../../lib/api-client';
import {
  createAccount,
  createCard,
  createCategory,
  createRecurring,
} from '../../../lib/financial-client';
import { classifyCategory } from '../../../lib/fiscal-client';
import {
  addPart,
  changeVehicle,
  createVehicle,
  type PartData,
  setDriverGoal,
  type VehicleData,
} from '../../../lib/sales-client';
import type { YearlyCosts } from '../../../lib/session';

type Data<Send extends (companyId: string, data: never) => unknown> = Parameters<Send>[1];
type Saved = Promise<ActionResult>;

/**
 * Onde o guia guarda cada etapa. Com a empresa cadastrada, na API, na hora. No cadastro de uma
 * empresa nova, neste aparelho, até a pessoa confirmar no fim.
 */
export interface SetupStore {
  submitLabel: string;
  /** Mostra o que acabou de ser guardado. */
  refresh: () => void;
  canChangeOdometer: boolean;
  setPay: (pay: PayData) => Saved;
  createVehicle: (data: Data<typeof createVehicle>) => Saved;
  changeVehicle: (id: string, change: VehicleData | { fixedCosts: YearlyCosts }) => Saved;
  addPart: (vehicleId: string, part: PartData & { id: string }) => Saved;
  createAccount: (data: Data<typeof createAccount> & { id: string }) => Saved;
  createCard: (data: Data<typeof createCard> & { id: string }) => Saved;
  createCategory: (data: Data<typeof createCategory> & { id: string }) => Saved;
  classifyCategory: (id: string, data: { fromYear: number; activity: string }) => Saved;
  createRecurring: (data: Data<typeof createRecurring> & { id: string }) => Saved;
}

/** Envia para a API o que é da empresa. */
export const companyStore = (companyId: string) =>
  ({
    setPay: (pay) => setDriverGoal(companyId, pay),
    createVehicle: (data) => createVehicle(companyId, data),
    changeVehicle: (id, change) => changeVehicle(companyId, id, change),
    addPart: (vehicleId, part) => addPart(companyId, vehicleId, part),
    createAccount: (data) => createAccount(companyId, data),
    createCard: (data) => createCard(companyId, data),
    createCategory: (data) => createCategory(companyId, data),
    classifyCategory: (id, data) => classifyCategory(companyId, id, data),
    createRecurring: (data) => createRecurring(companyId, data),
  }) satisfies Partial<SetupStore>;

const StoreContext = createContext<SetupStore | null>(null);

export const SetupStoreProvider = StoreContext.Provider;

export function useSetupStore(): SetupStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('Etapa do guia fora do guia.');
  return store;
}

/** Guia de uma empresa que já existe: cada etapa é salva na hora. */
export function CompanySetup({ companyId, children }: { companyId: string; children: ReactNode }) {
  const router = useRouter();
  const store = useMemo(
    (): SetupStore => ({
      ...companyStore(companyId),
      submitLabel: 'Salvar e continuar',
      refresh: () => router.refresh(),
      canChangeOdometer: false,
    }),
    [companyId, router],
  );
  return <SetupStoreProvider value={store}>{children}</SetupStoreProvider>;
}
