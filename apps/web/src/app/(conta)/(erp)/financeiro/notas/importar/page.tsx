import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import { Area } from '../../../../../../components/area';
import { PageHeader } from '../../../../../../components/page-header';
import { todayInBrazil } from '../../../../../../lib/dates';
import {
  type Company,
  getAccounts,
  getCards,
  getCategories,
  getContacts,
  getProducts,
  getPurchaseInvoices,
  getPurchaseOrders,
} from '../../../../../../lib/session';
import { requireWorkspace } from '../../../../../../lib/workspace';
import { ImportInvoice } from './import-invoice';

export const metadata: Metadata = { title: 'Importar nota' };

export default async function ImportInvoicePage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={ReceiptText}
        title="Importar nota"
        parent={{ href: '/financeiro/notas', label: 'Notas de compra' }}
      >
        Escolha a nota do fornecedor. Você confere tudo antes de salvar.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Import key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Import({ company: { id, establishments } }: { company: Company }) {
  const [contacts, products, orders, invoices, accounts, cards, categories] = await Promise.all([
    getContacts(id),
    getProducts(id),
    getPurchaseOrders(id),
    getPurchaseInvoices(id),
    getAccounts(id),
    getCards(id),
    getCategories(id),
  ]);
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  return (
    <ImportInvoice
      companyId={id}
      ownDocuments={establishments.map(({ cnpj }) => cnpj)}
      contacts={active(contacts)}
      products={active(products)}
      orders={orders.filter(({ status }) => status === 'OPEN')}
      invoices={invoices}
      accounts={active(accounts)}
      cards={active(cards)}
      categories={active(categories)}
      today={todayInBrazil()}
    />
  );
}
