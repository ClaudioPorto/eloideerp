import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import { todayInBrazil } from '../../../../../lib/dates';
import { isEnabled } from '../../../../../lib/features';
import {
  type Company,
  getContacts,
  getProducts,
  getVehicles,
  type Quote,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { findQuote } from '../find-quote';
import { QuoteForm } from '../quote-form';

export const metadata: Metadata = { title: 'Novo orçamento' };

export default async function NewQuotePage({ searchParams }: PageProps<'/vendas/novo'>) {
  await requireWorkspace();
  const { de } = await searchParams;
  const source = typeof de === 'string' ? await findQuote(de) : null;
  return (
    <>
      <PageHeader
        icon={FileText}
        title="Novo orçamento"
        parent={{ href: '/vendas', label: 'Orçamentos e vendas' }}
      >
        {source && `Copiado do orçamento ${source.quote.number}. Confira antes de salvar.`}
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <NewQuote key={company.id} company={company} source={source?.quote} />}
      </Area>
    </>
  );
}

async function NewQuote({ company, source }: { company: Company; source: Quote | undefined }) {
  const [contacts, products, vehicles] = await Promise.all([
    getContacts(company.id),
    getProducts(company.id),
    getVehicles(company.id),
  ]);
  return (
    <QuoteForm
      companyId={company.id}
      contacts={contacts.filter(({ archived }) => !archived)}
      products={products.filter(({ forSale, archived }) => forSale && !archived)}
      vehicles={
        isEnabled(company, 'VEHICLES') ? vehicles.filter(({ archived }) => !archived) : null
      }
      today={todayInBrazil()}
      source={source}
    />
  );
}
