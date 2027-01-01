'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Só entram aqui páginas que existem. */
const ITEMS = [
  { href: '/', label: 'Início' },
  { href: '/#recursos', label: 'Recursos' },
  { href: '/planos', label: 'Planos' },
  { href: '/app', label: 'App' },
  { href: '/sobre', label: 'Sobre' },
];

export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal">
      <ul className="flex justify-between gap-1">
        {ITEMS.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className="flex min-h-11 items-center rounded-xl px-2 font-medium hover:bg-primaria-claro aria-[current]:bg-primaria aria-[current]:text-white sm:px-4"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
