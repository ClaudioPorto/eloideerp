import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '../../../../../../components/page-header';
import { todayInBrazil } from '../../../../../../lib/dates';
import { getContacts, getProducts } from '../../../../../../lib/session';
import { findQuote } from '../../find-quote';
import { QuoteForm } from '../../quote-form';

export const metadata: Metadata = { title: 'Editar orçamento' };

export default async function EditQuotePage({ params }: PageProps<'/vendas/[id]/editar'>) {
  const { id } = await params;
  const found = await findQuote(id);
  // A tela do orçamento explica por que ele não pode ser editado.
  if (found?.quote.status !== 'OPEN') redirect(`/vendas/${id}`);
  const { company, quote } = found;
  const [contacts, products] = await Promise.all([
    getContacts(company.id),
    getProducts(company.id),
  ]);
  return (
    <>
      <PageHeader
        icon={FileText}
        title={`Editar orçamento ${quote.number}`}
        parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
      />
      <QuoteForm
        companyId={company.id}
        contacts={contacts.filter(({ archived }) => !archived)}
        products={products.filter(
          ({ id, kind, archived }) =>
            (!archived && kind !== 'INGREDIENT') ||
            quote.items.some(({ productId }) => productId === id),
        )}
        today={todayInBrazil()}
        source={quote}
        editing
      />
    </>
  );
}
