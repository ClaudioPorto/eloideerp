import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getProducts } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';

/** O produto, a empresa dele e os outros cadastros. `null` se a área não está disponível. */
export const findProduct = cache(async (id: string) => {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) return null;
  for (const company of companies) {
    const products = await getProducts(company.id);
    const product = products.find((item) => item.id === id);
    if (product) return { company, product, products };
  }
  notFound();
});
