import { CreditCard } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { foldInvoices, type Invoice, isInvoice } from '../../../../../lib/invoices';
import { formatReais } from '../../../../../lib/money';
import {
  type Card,
  type Company,
  getAccounts,
  getCards,
  getCategories,
  getContacts,
  getTitles,
  type Title,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddMovement } from '../add-movement';
import { EditTitle, type Registry } from '../edit-record';
import { CancelInstallments, CancelTitle, ChangeAmount } from '../titulos/title-forms';
import { PayInvoice } from './pay-invoice';

export const metadata: Metadata = { title: 'Faturas dos cartões' };

export default async function CardsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={CreditCard}
        title="Faturas dos cartões"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        As compras de cada cartão, juntas pela data de vencimento. Pagar a fatura paga todas.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Cards key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Cards({ company }: { company: Company }) {
  const [accounts, cards, categories, contacts, open] = await Promise.all([
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
    getContacts(company.id),
    getTitles(company.id),
  ]);
  const active = <Item extends { archived: boolean }>(items: Item[]) =>
    items.filter(({ archived }) => !archived);
  const invoices = foldInvoices(open?.titles ?? []).filter(isInvoice);
  // Um cartão arquivado continua aqui enquanto tiver fatura para pagar.
  const shown = cards.filter(
    ({ id, archived }) => !archived || invoices.some(({ card }) => card.id === id),
  );
  const registry = {
    companyId: company.id,
    accounts: active(accounts),
    categories: active(categories),
    contacts: active(contacts),
    today: todayInBrazil(),
  };
  if (shown.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
        <p>
          Cadastre o cartão da empresa com o dia do fechamento e o do vencimento. As compras entram
          na fatura certa, e você paga todas de uma vez.
        </p>
        <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
          Cadastrar cartão
        </Link>
      </div>
    );
  }
  return (
    <>
      <AddMovement {...registry} cards={active(cards)} start="card" />
      {shown.map((card) => (
        <CardSection
          key={card.id}
          registry={registry}
          card={card}
          invoices={invoices.filter((invoice) => invoice.card.id === card.id)}
        />
      ))}
    </>
  );
}

interface CardSectionProps {
  registry: Registry;
  card: Card;
  invoices: Invoice[];
}

function CardSection({ registry, card, invoices }: CardSectionProps) {
  const { companyId, accounts, today } = registry;
  return (
    <section aria-labelledby={card.id} className="flex flex-col gap-4">
      <div>
        <h2 id={card.id} className="text-xl font-semibold wrap-anywhere">
          {card.name}
        </h2>
        <p>
          Fecha no dia {card.closingDay} e vence no dia {card.dueDay}
        </p>
      </div>
      {invoices.length > 0 ? (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {invoices.map((invoice) => (
            <li key={invoice.id} className={`${cardClass} flex flex-col gap-3 wrap-anywhere`}>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h3 className="font-semibold">Fatura de {formatDate(invoice.dueDate)}</h3>
                {invoice.dueDate < today && <Chip tone="action">Vencida</Chip>}
                <p className="text-lg font-bold">{formatReais(invoice.openAmount)}</p>
              </div>
              {accounts.length > 0 ? (
                <PayInvoice
                  companyId={companyId}
                  invoice={{
                    card: invoice.card,
                    dueDate: invoice.dueDate,
                    openAmount: invoice.openAmount,
                  }}
                  accounts={accounts}
                  today={today}
                />
              ) : (
                <p>
                  Para pagar,{' '}
                  <Link href="/financeiro/cadastros" className={linkClass}>
                    cadastre o caixa ou o banco
                  </Link>
                  .
                </p>
              )}
              <ul className="flex flex-col divide-y divide-areia border-t border-areia">
                {invoice.purchases.map((purchase) => (
                  <Purchase key={purchase.id} registry={registry} purchase={purchase} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nenhuma fatura em aberto.</p>
      )}
    </section>
  );
}

function Purchase({ registry, purchase }: { registry: Registry; purchase: Title }) {
  const { companyId } = registry;
  const { description, category, contact, competenceDate, openAmount, installmentPlanId } =
    purchase;
  return (
    <li className="flex flex-col py-3">
      <div className="flex justify-between gap-4 font-medium">
        <p>{description}</p>
        <p className="shrink-0">{formatReais(openAmount)}</p>
      </div>
      <p className="text-sm">
        {category.name}, em {formatDate(competenceDate)}
        {contact && `, ${contact.name}`}
        {purchase.recurringTitleId && ', todo mês'}
      </p>
      <div className="flex flex-wrap gap-2 pt-2">
        <EditTitle registry={registry} title={purchase} />
        {!installmentPlanId && <ChangeAmount companyId={companyId} title={purchase} />}
        <CancelTitle companyId={companyId} title={purchase} />
        {installmentPlanId && (
          <CancelInstallments companyId={companyId} title={purchase} planId={installmentPlanId} />
        )}
      </div>
    </li>
  );
}
