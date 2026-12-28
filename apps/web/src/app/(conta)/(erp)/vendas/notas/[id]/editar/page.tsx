import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '../../../../../../../components/page-header';
import { todayInBrazil } from '../../../../../../../lib/dates';
import { documentTitle } from '../../../../../../../lib/fiscal-documents';
import { getContacts, getProducts } from '../../../../../../../lib/session';
import { DocumentForm } from '../../document-form';
import { findDocument } from '../../find-document';

export const metadata: Metadata = { title: 'Editar nota fiscal' };

export default async function EditDocumentPage({ params }: PageProps<'/vendas/notas/[id]/editar'>) {
  const { id } = await params;
  const found = await findDocument(id);
  // A tela da nota explica por que ela não pode ser editada.
  if (found?.document.status !== 'DRAFT') redirect(`/vendas/notas/${id}`);
  const { company, document } = found;
  const [contacts, products] = await Promise.all([
    getContacts(company.id),
    getProducts(company.id),
  ]);
  return (
    <>
      <PageHeader
        icon={ReceiptText}
        title={`Editar ${documentTitle(document)}`}
        parent={{ href: '/vendas/notas', label: 'Notas fiscais' }}
      />
      <DocumentForm
        companyId={company.id}
        contacts={contacts.filter(({ archived }) => !archived)}
        products={products.filter(
          ({ id, forSale, archived }) =>
            (forSale && !archived) || document.items.some(({ productId }) => productId === id),
        )}
        today={todayInBrazil()}
        lastServiceCode={null}
        editing={document}
      />
    </>
  );
}
