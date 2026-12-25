import { ArrowDownRight, ArrowUpRight, HandCoins } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Chip, IconTile } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Totals } from '../../../../../components/totals';
import { cardClass, linkClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import {
  type Account,
  type Company,
  getAccounts,
  getCategories,
  getContacts,
  getTitles,
  type Settlement,
  type Title,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';
import { ReverseMovement } from '../reverse-movement';
import { AddTitle, CancelInstallments, CancelTitle, SettleTitle } from './title-forms';

export const metadata: Metadata = { title: 'A pagar e a receber' };

const PATH = '/financeiro/titulos';

export default async function TitlesPage({ searchParams }: PageProps<'/financeiro/titulos'>) {
  await requireWorkspace();
  const { mes, cadastro } = await searchParams;
  const month = isMonth(mes) ? mes : undefined;
  return (
    <>
      <PageHeader
        icon={HandCoins}
        title="A pagar e a receber"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      />
      <Area capability="FINANCIAL">
        {(company) => (
          <Titles key={company.id} company={company} month={month} contactId={cadastro} />
        )}
      </Area>
    </>
  );
}

interface TitlesProps {
  company: Company;
  month: string | undefined;
  contactId: string | string[] | undefined;
}

async function Titles({ company, month: requestedMonth, contactId }: TitlesProps) {
  const contacts = await getContacts(company.id);
  const contact = contacts.find(({ id }) => id === contactId);
  // Os de um cliente ou fornecedor aparecem só em aberto, de todos os meses.
  const month = contact ? undefined : requestedMonth;
  const [accounts, categories, data] = await Promise.all([
    getAccounts(company.id),
    getCategories(company.id),
    getTitles(company.id, { ...(month && { month }), ...(contact && { contactId: contact.id }) }),
  ]);
  const activeAccounts = accounts.filter(({ archived }) => !archived);
  const activeCategories = categories.filter(({ archived }) => !archived);
  const { receivable = '0.00', payable = '0.00', titles = [] } = data ?? {};
  const today = todayInBrazil();

  return (
    <>
      {activeCategories.length > 0 ? (
        <AddTitle
          key={contact?.id}
          companyId={company.id}
          categories={activeCategories}
          contacts={contacts.filter(({ archived }) => !archived)}
          contactId={contact?.id}
          today={today}
        />
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
          <p>Para registrar valores a pagar e a receber, tenha pelo menos uma categoria ativa.</p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Contas e categorias
          </Link>
        </div>
      )}
      <section aria-labelledby="lista" className="flex flex-col gap-4">
        <h2 id="lista" className="text-xl font-semibold">
          {month && `Vencimentos de ${formatMonth(month)}`}
          {contact && `Em aberto com ${contact.name}`}
          {!month && !contact && 'Em aberto'}
        </h2>
        {contact && (
          <Link href={PATH} className={`${linkClass} self-start`}>
            Ver de todos
          </Link>
        )}
        {contact ? null : month ? (
          <>
            <MonthNav path={PATH} month={month} />
            <Link href={PATH} className={`${linkClass} self-start`}>
              Ver só os em aberto
            </Link>
          </>
        ) : (
          <Link href={`${PATH}?mes=${today.slice(0, 7)}`} className={`${linkClass} self-start`}>
            Ver todos por mês de vencimento
          </Link>
        )}
        <Totals
          items={[
            { label: 'Falta receber', value: receivable, look: 'in' },
            { label: 'Falta pagar', value: payable, look: 'out' },
          ]}
        />
        {titles.length > 0 ? (
          <ul className={`${cardClass} flex flex-col divide-y divide-areia py-1`}>
            {titles.map((title) => (
              <TitleItem
                key={title.id}
                companyId={company.id}
                title={title}
                accounts={activeAccounts}
                today={today}
              />
            ))}
          </ul>
        ) : (
          <p>{month ? 'Nenhum vencimento neste mês.' : 'Nada em aberto.'}</p>
        )}
      </section>
    </>
  );
}

interface TitleItemProps {
  companyId: string;
  title: Title;
  accounts: Account[];
  today: string;
}

function TitleItem({ companyId, title, accounts, today }: TitleItemProps) {
  const { kind, status, amount, openAmount, description, category, contact } = title;
  const { dueDate, installmentPlanId } = title;
  const isExpense = kind === 'EXPENSE';
  const isOpen = status === 'OPEN';
  const hasPayments = title.settlements.some(({ reversal }) => !reversal);
  return (
    <li className="flex gap-4 py-4 wrap-anywhere">
      <IconTile
        icon={isExpense ? ArrowDownRight : ArrowUpRight}
        tone={isExpense ? 'action' : 'success'}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <div className="flex flex-wrap items-center gap-2">
            <h3>{description}</h3>
            {isOpen && dueDate < today && <Chip tone="action">Vencido</Chip>}
            {status === 'SETTLED' && <Chip tone="success">Quitado</Chip>}
            {status === 'CANCELLED' && <Chip tone="neutral">Cancelado</Chip>}
          </div>
          <p className={status === 'CANCELLED' ? 'line-through' : ''}>{formatReais(amount)}</p>
        </div>
        <p>
          {isExpense ? 'A pagar' : 'A receber'}: {category.name}
        </p>
        {contact && (
          <p>
            {isExpense ? 'Para' : 'De'} {contact.name}
          </p>
        )}
        <p className={isOpen && dueDate < today ? 'font-medium' : ''}>
          {isOpen && dueDate < today ? 'Venceu' : 'Vencimento'} em {formatDate(dueDate)}
        </p>
        {isOpen && hasPayments && (
          <p className="font-medium">Ainda em aberto: {formatReais(openAmount)}</p>
        )}
        {status === 'SETTLED' && (
          <p className="font-medium">{isExpense ? 'Pago' : 'Recebido'} por inteiro</p>
        )}
        {title.cancellation && (
          <p className="font-medium">Cancelado. Motivo: {title.cancellation.reason}</p>
        )}
        {title.settlements.length > 0 && (
          <ul className="ml-4 flex list-disc flex-col gap-1">
            {title.settlements.map((settlement) => (
              <SettlementItem
                key={settlement.id}
                companyId={companyId}
                title={title}
                settlement={settlement}
              />
            ))}
          </ul>
        )}
        {isOpen && (
          <div className="flex flex-col">
            {accounts.length > 0 ? (
              <SettleTitle companyId={companyId} title={title} accounts={accounts} today={today} />
            ) : (
              <p>
                Para registrar o pagamento,{' '}
                <Link href="/financeiro/cadastros" className={linkClass}>
                  tenha uma conta ativa
                </Link>
                .
              </p>
            )}
            {!hasPayments && <CancelTitle companyId={companyId} title={title} />}
            {!hasPayments && installmentPlanId && (
              <CancelInstallments companyId={companyId} title={title} planId={installmentPlanId} />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

interface SettlementItemProps {
  companyId: string;
  title: Title;
  settlement: Settlement;
}

function SettlementItem({ companyId, title, settlement }: SettlementItemProps) {
  const { id, amount, lateFee, discount, paymentDate, account, reversal } = settlement;
  const paid = title.kind === 'EXPENSE' ? 'pagos' : 'recebidos';
  const summary = `${formatReais(amount)} ${paid} em ${formatDate(paymentDate)}`;
  return (
    <li>
      <p>
        {summary}, na conta {account.name}
      </p>
      {Number(lateFee) > 0 && <p>Inclui {formatReais(lateFee)} de juros e multa</p>}
      {Number(discount) > 0 && <p>Desconto de {formatReais(discount)}</p>}
      {reversal ? (
        <p className="font-medium">Estornado. Motivo: {reversal.reason}</p>
      ) : (
        <ReverseMovement
          companyId={companyId}
          movement="financial-entries"
          id={id}
          item={`${summary}, de ${title.description}`}
          hint="O valor sai dos lançamentos e volta a ficar em aberto."
        />
      )}
    </li>
  );
}
