import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { getNotices } from '../lib/notices-of-company';
import type { Company } from '../lib/session';

interface NoticeBellProps {
  companies: Company[];
  className?: string;
}

/** Leva aos avisos e mostra quantos há. O número chega depois, sem atrasar a tela. */
export function NoticeBell({ companies, className = '' }: NoticeBellProps) {
  return (
    <Link
      href="/avisos"
      className={`relative flex size-11 shrink-0 items-center justify-center rounded-xl ${className}`}
    >
      <Bell aria-hidden="true" className="size-6" strokeWidth={1.75} />
      <span className="sr-only">Avisos</span>
      <Suspense>
        <Count companies={companies} />
      </Suspense>
    </Link>
  );
}

async function Count({ companies }: { companies: Company[] }) {
  // Se a leitura falhar, a tela continua: quem mostra o erro é a página de avisos.
  const notices = await Promise.all(companies.map(({ id }) => getNotices(id))).catch(() => []);
  const count = notices.flat().length;
  if (count === 0) return null;
  return (
    <span className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-acao px-1 text-center text-xs leading-5 font-bold text-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}
