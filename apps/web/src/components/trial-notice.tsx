import { CalendarClock } from 'lucide-react';
import Link from 'next/link';
import { trialNotice } from '../lib/contract';
import { todayInBrazil } from '../lib/dates';
import { linkClass } from './ui';

/** Aparece nos últimos dias do teste grátis, em todas as telas. */
export function TrialNotice({ endsAt }: { endsAt: string | null }) {
  const notice = trialNotice(endsAt, todayInBrazil());
  if (!notice) return null;
  return (
    <section
      aria-label="Teste grátis"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-alerta-claro px-4 py-3 print:hidden"
    >
      <CalendarClock
        aria-hidden="true"
        className="size-6 shrink-0 text-alerta"
        strokeWidth={1.75}
      />
      <p className="min-w-0 flex-1 basis-56 font-medium">{notice}</p>
      <Link href="/assinatura" className={`${linkClass} flex min-h-11 items-center`}>
        Ver planos
      </Link>
    </section>
  );
}
