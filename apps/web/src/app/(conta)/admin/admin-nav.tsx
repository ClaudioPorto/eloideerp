'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/admin', label: 'Clientes', also: '/admin/clientes' },
  { href: '/admin/planos', label: 'Planos e teste grátis' },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Administração">
      <ul className="flex flex-wrap gap-1">
        {ITEMS.map(({ href, label, also }) => {
          const isCurrent = pathname === href || (also && pathname.startsWith(also));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className="flex min-h-11 items-center rounded-xl px-3 font-medium hover:bg-white/10 focus-visible:outline-white aria-[current]:bg-white aria-[current]:text-primaria sm:px-4"
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
