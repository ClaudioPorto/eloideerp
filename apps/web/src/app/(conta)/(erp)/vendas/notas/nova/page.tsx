import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { todayInBrazil } from '../../../../../../lib/dates';
import {
  type Company,
  getContacts,
  getFiscalDocuments,
  getProducts,
  type Quote,
} from '../../../../../../lib/session';
import { requireWorkspace } from '../../../../../../lib/workspace';
import { findQuote } from '../../find-quote';
import { DocumentForm } from '../document-form';

export const metadata: Metadata = { title: 'Preparar nota fiscal' };

export default async function NewDocumentPage({ searchParams }: PageProps<'/vendas/notas/nova'>) {
  await requireWorkspace();
  const { orcamento } = await searchParams;
  const found = typeof orcamento === 'string' ? await findQuote(orcamento) : null;
  // A API só aceita a nota de um orçamento que virou venda.
  const sale = found?.quote.sale ? found.quote : undefined;
  return (
    <>
      <PageHeader
        icon={ReceiptText}
        title="Preparar nota fiscal"
        parent={{ href: '/vendas/notas', label: 'Notas fiscais' }}
      >
        {sale
          ? `Com os dados do orçamento ${sale.number}. Confira antes de salvar.`
          : 'Fica guardada como rascunho até você emitir no portal do governo.'}
      </PageHeader>
      <Area capability={['FINANCIAL', 'FISCAL']}>
        {(company) => <NewDocument key={company.id} company={company} sale={sale} />}
      </Area>
    </>
  );
}

async function NewDocument({ company, sale }: { company: Company; sale: Quote | undefined }) {
  const [contacts, products, documents] = await Promise.all([
    getContacts(company.id),
    getProducts(company.id),
    getFiscalDocuments(company.id),
  ]);
  const sold = new Set(sale?.items.map(({ productId }) => productId));
  return (
    <DocumentForm
      companyId={company.id}
      contacts={contacts.filter(({ archived }) => !archived)}
      products={products.filter(
        ({ id, forSale, archived }) => (forSale && !archived) || sold.has(id),
      )}
      today={todayInBrazil()}
      lastServiceCode={documents.find(({ serviceCode }) => serviceCode)?.serviceCode ?? null}
      sale={sale}
    />
  );
}
