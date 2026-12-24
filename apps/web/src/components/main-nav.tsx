'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Só entram aqui telas que existem. */
const ITEMS = [
  { href: '/painel', label: 'Início' },
  { href: '/empresa', label: 'Empresa' },
  { href: '/financeiro', label: 'Financeiro', ownerOnly: true },
  { href: '/fiscal', label: 'Fiscal', ownerOnly: true },
  { href: '/conta', label: 'Conta' },
];

/** Uma tela interna, como `/financeiro/cadastros`, mantém o item da área marcado. */
const isWithin = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export function MainNav({ isOwner }: { isOwner: boolean }) {
  const pathname = usePathname();
  const items = ITEMS.filter(({ ownerOnly }) => isOwner || !ownerOnly);
  return (
    <nav aria-label="Principal">
      <ul className="flex flex-wrap text-sm sm:gap-1 sm:text-base lg:flex-col">
        {items.map(({ href, label }) => (
          <li key={href} className="flex-1">
            <Link
              href={href}
              aria-current={isWithin(pathname, href) ? 'page' : undefined}
              className="flex min-h-11 items-center justify-center rounded-lg px-1 font-medium sm:px-2 lg:px-4 hover:bg-areia aria-[current]:bg-primaria aria-[current]:text-white lg:justify-start"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
