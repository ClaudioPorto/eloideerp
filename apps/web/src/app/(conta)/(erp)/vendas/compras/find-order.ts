import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getPurchaseOrder } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';

/** O pedido de compra e a empresa dele. `null` se a área não está disponível para quem entrou. */
export const findOrder = cache(async (id: string) => {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) return null;
  for (const company of companies) {
    const order = await getPurchaseOrder(company.id, id);
    if (order) return { company, order };
  }
  notFound();
});
