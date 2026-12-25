import { ArrowRightLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { IconTile } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { cardClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getAccounts, getTransfers, type Transfer } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { MonthNav } from '../month-nav';
import { ReverseMovement } from '../reverse-movement';
import { AddTransfer } from './add-transfer';

export const metadata: Metadata = { title: 'Transferências' };

const PATH = '/financeiro/transferencias';

export default async function TransfersPage({
  searchParams,
}: PageProps<'/financeiro/transferencias'>) {
  await requireWorkspace();
  const { mes } = await searchParams;
  const month = isMonth(mes) ? mes : todayInBrazil().slice(0, 7);
  return (
    <>
      <PageHeader
        icon={ArrowRightLeft}
        title="Transferências"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Registre aqui o dinheiro que passou de uma conta sua para outra, como um depósito do caixa
        no banco. Não conta como receita, despesa nem faturamento. O EloideERP só registra: não
        movimenta o seu banco.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Transfers key={company.id} company={company} month={month} />}
      </Area>
    </>
  );
}

async function Transfers({ company, month }: { company: Company; month: string }) {
  const [accounts, data] = await Promise.all([
    getAccounts(company.id),
    getTransfers(company.id, month),
  ]);
  const transfers = data ?? [];
  const active = accounts.filter(({ archived }) => !archived);
  return (
    <>
      {active.length > 1 ? (
        <AddTransfer companyId={company.id} accounts={active} today={todayInBrazil()} />
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
          <p>Para transferir, tenha pelo menos duas contas ativas.</p>
          <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
            Contas e categorias
          </Link>
        </div>
      )}
      <section aria-labelledby="mes" className="flex flex-col gap-4">
        <h2 id="mes" className="text-xl font-semibold first-letter:uppercase">
          {formatMonth(month)}
        </h2>
        <MonthNav path={PATH} month={month} />
        {transfers.length > 0 ? (
          <ul className={`${cardClass} flex flex-col divide-y divide-areia py-1`}>
            {transfers.map((transfer) => (
              <TransferItem key={transfer.id} companyId={company.id} transfer={transfer} />
            ))}
          </ul>
        ) : (
          <p>Nenhuma transferência neste mês.</p>
        )}
      </section>
    </>
  );
}

function TransferItem({ companyId, transfer }: { companyId: string; transfer: Transfer }) {
  const { id, from, to, amount, transferDate, reversal } = transfer;
  return (
    <li className="flex gap-4 py-4 wrap-anywhere">
      <IconTile icon={ArrowRightLeft} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap justify-between gap-x-4 font-semibold">
          <h3>
            De {from.name} para {to.name}
          </h3>
          <p className={reversal ? 'line-through' : ''}>{formatReais(amount)}</p>
        </div>
        <p>Em {formatDate(transferDate)}</p>
        {reversal ? (
          <p className="font-medium">Estornada, fora dos saldos. Motivo: {reversal.reason}</p>
        ) : (
          <ReverseMovement
            companyId={companyId}
            movement="financial-transfers"
            id={id}
            item={`${formatReais(amount)}, de ${from.name} para ${to.name}`}
            hint="O valor volta para a conta de origem, e a transferência continua na lista."
          />
        )}
      </div>
    </li>
  );
}
