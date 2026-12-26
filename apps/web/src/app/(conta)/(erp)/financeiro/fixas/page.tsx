import { ArrowDownRight, ArrowUpRight, Repeat } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { IconTile } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, linkClass } from '../../../../../components/ui';
import { formatReais } from '../../../../../lib/money';
import { type Company, getRecurringTitles, type RecurringTitle } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { RecurringActions } from './recurring-actions';

export const metadata: Metadata = { title: 'Contas fixas' };

export default async function RecurringPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader
        icon={Repeat}
        title="Contas fixas"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      />
      <Area capability="FINANCIAL">
        {(company) => <Recurring key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Recurring({ company }: { company: Company }) {
  const items = await getRecurringTitles(company.id);
  return (
    <>
      <p>
        O que você paga ou recebe todo mês. Cada mês aparece sozinho em{' '}
        <Link href="/financeiro/titulos" className={linkClass}>
          A pagar e a receber
        </Link>
        , 30 dias antes, e você confirma o pagamento lá.
      </p>
      {items.length > 0 ? (
        <ul className={`${cardClass} flex flex-col divide-y divide-areia py-1`}>
          {items.map((item) => (
            <RecurringItem key={item.id} companyId={company.id} recurring={item} />
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl bg-areia p-6">
          <p>
            Nenhuma conta fixa ainda. Para criar, use “Registrar entrada ou saída”, escolha “Ainda
            não paguei”, “Ainda não recebi” ou o cartão, e marque “Repete todo mês”.
          </p>
        </div>
      )}
    </>
  );
}

function RecurringItem({ companyId, recurring }: { companyId: string; recurring: RecurringTitle }) {
  const { kind, amount, description, startDate, category, contact, card } = recurring;
  const isExpense = kind === 'EXPENSE';
  const day = Number(startDate.slice(8));
  return (
    <li className="flex gap-4 py-4 wrap-anywhere">
      <IconTile
        icon={isExpense ? ArrowDownRight : ArrowUpRight}
        tone={isExpense ? 'action' : 'success'}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <h2>{description}</h2>
          <p>{formatReais(amount)}</p>
        </div>
        <p>
          {isExpense ? 'A pagar' : 'A receber'}: {category.name}
          {contact && `, ${contact.name}`}
        </p>
        <p>{card ? `Todo dia ${day}, pago com ${card.name}` : `Vence todo dia ${day}`}</p>
        <RecurringActions companyId={companyId} recurring={recurring} />
      </div>
    </li>
  );
}
