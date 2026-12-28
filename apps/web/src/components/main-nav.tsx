'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type Access, areasFor } from '../lib/screens';

function useItems(access: Access) {
  const pathname = usePathname();
  const items = areasFor(access);
  // Uma tela interna, como a de um orçamento, mantém marcada a que a contém: a de endereço mais longo.
  const [screen] = items
    .flatMap(({ screens }) => screens)
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length);
  const area = items.find(({ screens }) => screens.some((item) => item === screen));
  return { screen, items, area };
}

/** Menu lateral no computador e barra no rodapé no celular. */
export function MainNav(props: Access) {
  const { screen, items, area } = useItems(props);
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-areia bg-white lg:static lg:border-0 lg:bg-transparent"
    >
      <ul className="flex lg:flex-col lg:gap-1">
        {items.map(({ label, icon: Icon, screens, sideOnly }) => {
          const isOpen = area?.label === label;
          const Chevron = isOpen ? ChevronDown : ChevronRight;
          return (
            <li key={label} className={`min-w-0 flex-1 ${sideOnly ? 'hidden lg:block' : ''}`}>
              <Link
                href={screens[0].href}
                aria-current={isOpen ? 'page' : undefined}
                title={label}
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium hover:bg-primaria-claro aria-[current]:font-bold aria-[current]:text-acao sm:text-xs lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-4 lg:text-base lg:group-data-collapsed/frame:justify-center lg:group-data-collapsed/frame:px-0 lg:hover:bg-white/10 lg:aria-[current]:bg-acao lg:aria-[current]:font-semibold lg:aria-[current]:text-white"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                <span className="lg:group-data-collapsed/frame:sr-only">{label}</span>
                {screens.length > 1 && (
                  <Chevron
                    aria-hidden="true"
                    className="ml-auto hidden size-4 lg:block lg:group-data-collapsed/frame:hidden"
                  />
                )}
              </Link>
              {isOpen && screens.length > 1 && (
                <ul className="mt-1 hidden flex-col rounded-xl bg-white/5 p-1.5 lg:flex lg:group-data-collapsed/frame:hidden">
                  {screens.map(({ href, label, icon: ScreenIcon }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={screen?.href === href ? 'page' : undefined}
                        className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm hover:bg-white/10 aria-[current]:bg-white/20 aria-[current]:font-semibold"
                      >
                        <ScreenIcon
                          aria-hidden="true"
                          className="size-4 shrink-0"
                          strokeWidth={1.75}
                        />
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Telas da área atual onde o menu lateral não as mostra: no celular, no tablet e com ele recolhido. */
export function AreaNav(props: Access) {
  const { screen, area } = useItems(props);
  if (!area || area.screens.length === 1) return null;
  return (
    <nav
      aria-label={`Telas de ${area.label}`}
      className="px-4 pt-4 sm:px-6 lg:hidden lg:px-8 lg:group-data-collapsed/frame:block print:hidden"
    >
      <ul className="flex flex-wrap gap-2">
        {area.screens.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={screen?.href === href ? 'page' : undefined}
              className="flex min-h-10 items-center rounded-full border border-primaria/40 bg-white px-4 text-sm font-medium aria-[current]:border-primaria aria-[current]:bg-primaria aria-[current]:text-white"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
