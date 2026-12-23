'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Só entram aqui telas que existem. */
const ITEMS = [
  { href: '/painel', label: 'Início' },
  { href: '/empresa', label: 'Empresa' },
  { href: '/conta', label: 'Conta' },
];

export function MainNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal">
      <ul className="flex gap-1 lg:flex-col">
        {ITEMS.map(({ href, label }) => (
          <li key={href} className="flex-1">
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className="flex min-h-11 items-center justify-center rounded-lg px-4 font-medium hover:bg-areia aria-[current]:bg-primaria aria-[current]:text-white lg:justify-start"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
