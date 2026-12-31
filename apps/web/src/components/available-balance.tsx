import { ArrowRight, Lock, Wallet } from 'lucide-react';
import Link from 'next/link';
import { formatDate } from '../lib/dates';
import { formatReais } from '../lib/money';
import { availableOf, nextSalary } from '../lib/owner-pay';
import type { OwnerRecord, Title } from '../lib/session';
import { Stats } from './stats';
import { linkClass } from './ui';

interface AvailableBalanceProps {
  /** De todas as contas, hoje. */
  balance: string;
  record: OwnerRecord | null;
  open: Title[];
  today: string;
}

/**
 * O saldo das contas sem o que está reservado para os encargos do dono, e o dia do próximo salário.
 * Não aparece antes do cadastro do dono.
 */
export function AvailableBalance({ balance, record, open, today }: AvailableBalanceProps) {
  if (!record?.owner) return null;
  const available = availableOf(balance, record);
  const isShort = available.startsWith('-');
  return (
    <section aria-label="Dinheiro disponível" className="flex flex-col gap-3">
      <Stats
        items={[
          {
            ...{ label: 'Saldo nas contas', value: formatReais(balance) },
            ...{ icon: Wallet, tone: 'neutral' },
          },
          {
            ...{ label: 'Reservado para os encargos', value: formatReais(record.reserved) },
            ...{ icon: Lock, tone: 'action' },
          },
          {
            ...{ label: 'Disponível para usar', value: formatReais(available) },
            ...{ icon: Wallet, tone: isShort ? 'action' : 'success' },
          },
        ]}
      />
      {isShort && Number(record.reserved) > 0 && (
        <p className="rounded-xl bg-alerta-claro px-4 py-3">
          Você usou dinheiro que estava reservado. Faltam{' '}
          <strong>{formatReais(available.slice(1))}</strong> nas contas para pagar os encargos.
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-2">
        <NextPayment record={record} open={open} today={today} />
        <Link
          href={`/colaboradores/${record.owner.id}`}
          className={`${linkClass} inline-flex min-h-11 items-center gap-1`}
        >
          Ver salário e encargos
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </p>
    </section>
  );
}

/** "No dia 05/01/2027, pague o seu salário…". */
export function NextPayment({
  record,
  open,
  today,
}: Pick<AvailableBalanceProps, 'open' | 'today'> & { record: OwnerRecord }) {
  const salary = nextSalary(record, open);
  const { nextReserve } = record;
  return (
    <span>
      {salary && (
        <>
          {salary.date < today ? (
            <>
              O seu salário, de <strong>{formatReais(salary.amount)}</strong>, venceu em{' '}
              <strong>{formatDate(salary.date)}</strong> e ainda não foi pago.
            </>
          ) : (
            <>
              {salary.date === today ? 'Hoje' : 'No dia'}
              {salary.date !== today && <strong> {formatDate(salary.date)}</strong>}, pague o seu
              salário, de <strong>{formatReais(salary.amount)}</strong>.
            </>
          )}{' '}
        </>
      )}
      {nextReserve && Number(nextReserve.amount) > 0 && (
        <>
          Em <strong>{formatDate(nextReserve.date)}</strong>, o sistema reserva{' '}
          <strong>{formatReais(nextReserve.amount)}</strong> para os encargos.
        </>
      )}
    </span>
  );
}
