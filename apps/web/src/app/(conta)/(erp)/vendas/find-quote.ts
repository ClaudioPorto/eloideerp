import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getQuote } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

/** O orçamento e a empresa dele. `null` se a área não está disponível para quem entrou. */
export const findQuote = cache(async (id: string) => {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  if (!isOwner || !capabilities.includes('FINANCIAL')) return null;
  for (const company of companies) {
    const quote = await getQuote(company.id, id);
    if (quote) return { company, quote };
  }
  notFound();
});
