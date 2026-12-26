import { Bell } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { NOTICE_GROUPS, type Notice, type NoticeGroup } from '../lib/notices';
import { getNotices } from '../lib/notices-of-company';
import type { Company } from '../lib/session';
import { Dropdown } from './dropdown';
import { NOTICE_LOOKS } from './notice-looks';

interface NoticeBellProps {
  companies: Company[];
  className?: string;
}

/** Mostra quantos avisos há e abre a lista. Os avisos chegam depois, sem atrasar a tela. */
export function NoticeBell({ companies, className = '' }: NoticeBellProps) {
  return (
    <Dropdown
      label="Avisos"
      className={`relative flex size-11 shrink-0 items-center justify-center rounded-xl ${className}`}
      button={
        <>
          <Bell aria-hidden="true" className="size-6" strokeWidth={1.75} />
          <span className="sr-only">Avisos</span>
          <Suspense>
            <Count companies={companies} />
          </Suspense>
        </>
      }
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <Suspense fallback={<p className="p-4">Carregando os avisos…</p>}>
          <Notices companies={companies} />
        </Suspense>
      </div>
      <Link
        href="/avisos"
        className="flex min-h-12 shrink-0 items-center justify-center border-t border-areia px-4 font-semibold text-acao -outline-offset-4 hover:bg-primaria-claro"
      >
        Ver a página de avisos
      </Link>
    </Dropdown>
  );
}

/** Se a leitura falhar, a tela continua, e o painel diz que falhou. */
const readNotices = async (companies: Company[]) =>
  (await Promise.all(companies.map(({ id }) => getNotices(id))).catch(() => null))?.flat() ?? null;

async function Count({ companies }: { companies: Company[] }) {
  const count = (await readNotices(companies))?.length;
  if (!count) return null;
  return (
    <span className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-acao px-1 text-center text-xs leading-5 font-bold text-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

async function Notices({ companies }: { companies: Company[] }) {
  const notices = await readNotices(companies);
  if (!notices) return <p className="p-4">Não foi possível carregar os avisos agora.</p>;
  if (notices.length === 0) return <p className="p-4">Tudo em dia. Nenhum aviso agora.</p>;
  return (Object.keys(NOTICE_GROUPS) as NoticeGroup[]).map((group) => {
    const items = notices.filter((notice) => notice.group === group);
    return items.length > 0 && <Group key={group} group={group} items={items} />;
  });
}

function Group({ group, items }: { group: NoticeGroup; items: Notice[] }) {
  const { icon: Icon } = NOTICE_LOOKS[group];
  return (
    <section>
      <h2 className="sticky top-0 flex items-center gap-2 bg-primaria-claro px-4 py-2 text-sm font-semibold">
        <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
        {NOTICE_GROUPS[group]} ({items.length})
      </h2>
      <ul className="divide-y divide-areia">
        {items.map(({ id, title, text, href }) => (
          <li key={id}>
            <Link
              href={href}
              className="block px-4 py-3 -outline-offset-4 wrap-anywhere hover:bg-primaria-claro"
            >
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
