import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getFiscalDocument } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';

/** A nota e a empresa dela. `null` se a área não está disponível para quem entrou. */
export const findDocument = cache(async (id: string) => {
  const { companies, isOwner, capabilities } = await requireWorkspace();
  const canOpen = capabilities.includes('FISCAL') && capabilities.includes('FINANCIAL');
  if (!isOwner || !canOpen) return null;
  for (const company of companies) {
    const document = await getFiscalDocument(company.id, id);
    if (document) return { company, document };
  }
  notFound();
});
