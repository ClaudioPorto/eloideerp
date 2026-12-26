import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getVehicles } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';

/** O veículo e a empresa dele. `null` se a área não está disponível. */
export const findVehicle = cache(async (id: string) => {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) return null;
  for (const company of companies) {
    const vehicle = (await getVehicles(company.id)).find((item) => item.id === id);
    if (vehicle) return { company, vehicle };
  }
  notFound();
});
