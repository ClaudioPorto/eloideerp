import { ArrowDownRight, ArrowUpRight, CreditCard, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { IconTile } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { Totals } from '../../../../components/totals';
import { cardClass, secondaryButtonClass } from '../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../lib/dates';
import { foldPayments, type InvoicePayment, isInvoicePayment } from '../../../../lib/invoices';
import { formatReais } from '../../../../lib/money';
import {
  type Company,
  type Entry,
  getAccounts,
  getCards,
  getCategories,
  getContacts,
  getEntries,
} from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddMovement } from './add-movement';
import { MonthNav } from './month-nav';
import { ReverseMovement } from './reverse-movement';

export const metadata: Metadata = { title: 'Financeiro' };

export default async function FinancialPage({ searchParams }: PageProps<'/financeiro'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader icon={Wallet} title="Financeiro" />
      <Area capability="FINANCIAL">
        {(company) => <Month key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function Month({ company, month }: { company: Company; month: string }) {
  const [accounts, cards, categories, contacts, data] = await Promise.all([
    getAccounts(company.id),
    getCards(company.id),
    getCategories(company.id),
    getContacts(company.id),
    getEntries(company.id, month),
  ]);
  const activeAccounts = accounts.filter(({ archived }) => !archived);
  const activeCards = cards.filter(({ archived }) => !archived);
  const activeCategories = categories.filter(({ archived }) => !archived);
  const ready = activeAccounts.length + activeCards.length > 0 && activeCategories.length > 0;
  const { income = '0.00', expense = '0.00', entries = [] } = data ?? {};

  return (
    <>
      {ready ? (
        <AddMovement
          companyId={company.id}
          accounts={activeAccounts}
          cards={activeCards}
          categories={activeCategories}
          contacts={contacts.filter(({ archived }) => !archived)}
          today={todayInBrazil()}
        />
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
          <p>
            Para registrar entradas e saídas, cadastre onde o dinheiro fica (caixa, banco ou cartão)
            e pelo menos uma categoria.
          </p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Contas e categorias
          </Link>
        </div>
      )}
      <section aria-labelledby="mes" className="flex flex-col gap-4">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <MonthNav path="/financeiro" month={month} />
        <Totals
          items={[
            { label: 'Recebido', value: income, look: 'in' },
            { label: 'Pago', value: expense, look: 'out' },
          ]}
        />
        {entries.length > 0 ? (
          <ul className={`${cardClass} flex flex-col divide-y divide-areia py-1`}>
            {foldPayments(entries).map((item) =>
              isInvoicePayment(item) ? (
                <InvoicePaymentItem key={item.id} companyId={company.id} payment={item} />
              ) : (
                <EntryItem key={item.id} companyId={company.id} entry={item} />
              ),
            )}
          </ul>
        ) : (
          <p>Nenhuma entrada ou saída neste mês.</p>
        )}
      </section>
    </>
  );
}

/** A fatura é uma saída só. As compras ficam dentro, porque já contaram no dia de cada uma. */
function InvoicePaymentItem({
  companyId,
  payment,
}: {
  companyId: string;
  payment: InvoicePayment;
}) {
  const { id, card, amount, description, paymentDate, account, reversal, purchases } = payment;
  return (
    <li className="flex gap-4 py-4 wrap-anywhere">
      <IconTile icon={CreditCard} tone={reversal ? 'neutral' : 'action'} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <h3>{description}</h3>
          <p className={reversal ? 'line-through' : ''}>{formatReais(`-${amount}`)}</p>
        </div>
        <p>
          Paga em {formatDate(paymentDate)}, na conta {account.name}
        </p>
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-medium">
            Ver as compras ({purchases.length})
          </summary>
          <ul className="flex flex-col gap-1 pl-4">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="flex justify-between gap-4">
                <span>
                  {purchase.description}, em {formatDate(purchase.competenceDate)}
                </span>
                <span className="shrink-0">{formatReais(purchase.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
        {reversal ? (
          <p className="font-medium">Estornado, fora dos totais. Motivo: {reversal.reason}</p>
        ) : (
          <ReverseMovement
            companyId={companyId}
            movement={`credit-cards/${card.id}/invoice-payments`}
            id={id}
            item={description}
            hint="O pagamento sai dos totais, e a fatura volta a ficar em aberto."
          />
        )}
      </div>
    </li>
  );
}

function EntryItem({ companyId, entry }: { companyId: string; entry: Entry }) {
  const { id, kind, amount, description, contact, competenceDate, paymentDate } = entry;
  const { titleId, reversal } = entry;
  const isExpense = kind === 'EXPENSE';
  const paid = isExpense ? 'Pago' : 'Recebido';
  return (
    <li className="flex gap-4 py-4 wrap-anywhere">
      <IconTile
        icon={isExpense ? ArrowDownRight : ArrowUpRight}
        tone={reversal ? 'neutral' : isExpense ? 'action' : 'success'}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <h3>{description}</h3>
          <p className={reversal ? 'line-through' : ''}>
            {formatReais(isExpense ? `-${amount}` : amount)}
          </p>
        </div>
        <p>
          {isExpense ? 'Despesa' : 'Receita'}: {entry.category.name}
        </p>
        {contact && (
          <p>
            {isExpense ? 'Para' : 'De'} {contact.name}
          </p>
        )}
        <p>
          {paid} em {formatDate(paymentDate)}, na conta {entry.account.name}
        </p>
        {titleId && <p>Estava em “A {isExpense ? 'pagar' : 'receber'}”</p>}
        {competenceDate !== paymentDate && (
          <p>
            {isExpense ? 'Compra' : 'Venda'} em {formatDate(competenceDate)}
          </p>
        )}
        {reversal ? (
          <p className="font-medium">Estornado, fora dos totais. Motivo: {reversal.reason}</p>
        ) : (
          <ReverseMovement
            companyId={companyId}
            movement="financial-entries"
            id={id}
            item={description}
            hint={
              titleId
                ? 'O registro sai dos totais, e o valor volta a ficar em aberto.'
                : 'O registro sai dos totais e continua na lista.'
            }
          />
        )}
      </div>
    </li>
  );
}
