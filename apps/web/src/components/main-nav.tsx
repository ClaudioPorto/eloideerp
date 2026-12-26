'use client';

import {
  Building2,
  CircleUserRound,
  FileText,
  House,
  Landmark,
  type LucideIcon,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Capability } from '../lib/session';

interface Item {
  href: string;
  label: string;
}

/** Só entram aqui telas que existem. `sideOnly` não aparece na barra do celular. */
const ITEMS: (Item & {
  icon: LucideIcon;
  ownerNeeds?: Capability;
  screens?: Item[];
  sideOnly?: boolean;
})[] = [
  { href: '/painel', label: 'Início', icon: House },
  {
    href: '/vendas',
    label: 'Vendas',
    icon: FileText,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/vendas', label: 'Orçamentos' },
      { href: '/vendas/produtos', label: 'Produtos e estoque' },
      { href: '/vendas/compras', label: 'Compras' },
    ],
  },
  {
    href: '/financeiro',
    label: 'Financeiro',
    icon: Wallet,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro', label: 'Entradas e saídas' },
      { href: '/financeiro/titulos', label: 'A pagar e a receber' },
      { href: '/financeiro/fixas', label: 'Contas fixas' },
      { href: '/financeiro/cartoes', label: 'Cartões' },
      { href: '/financeiro/clientes', label: 'Clientes e fornecedores' },
      { href: '/financeiro/transferencias', label: 'Transferências' },
      { href: '/financeiro/fluxo', label: 'Fluxo de caixa' },
      { href: '/financeiro/resultado', label: 'Resultado' },
      { href: '/financeiro/cadastros', label: 'Contas e categorias' },
    ],
  },
  {
    href: '/fiscal',
    label: 'Fiscal',
    icon: Landmark,
    ownerNeeds: 'FISCAL',
    screens: [
      { href: '/fiscal', label: 'Receita bruta' },
      { href: '/fiscal/obrigacoes', label: 'Obrigações do MEI' },
    ],
  },
  { href: '/empresa', label: 'Empresa', icon: Building2 },
  { href: '/conta', label: 'Conta', icon: CircleUserRound, sideOnly: true },
];

interface NavProps {
  isOwner: boolean;
  capabilities: Capability[];
}

function useItems({ isOwner, capabilities }: NavProps) {
  const pathname = usePathname();
  const items = ITEMS.filter(
    ({ ownerNeeds }) => !ownerNeeds || (isOwner && capabilities.includes(ownerNeeds)),
  );
  // Uma tela interna, como `/financeiro/cadastros`, mantém o item da área marcado.
  const area = items.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  return { pathname, items, area };
}

/** Menu lateral no computador e barra no rodapé no celular. */
export function MainNav(props: NavProps) {
  const { pathname, items, area } = useItems(props);
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-areia bg-white lg:static lg:border-0 lg:bg-transparent"
    >
      <ul className="flex lg:flex-col lg:gap-1">
        {items.map(({ href, label, icon: Icon, screens, sideOnly }) => (
          <li key={href} className={`flex-1 ${sideOnly ? 'hidden lg:block' : ''}`}>
            <Link
              href={href}
              aria-current={area?.href === href ? 'page' : undefined}
              className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium hover:bg-primaria-claro aria-[current]:font-bold aria-[current]:text-acao lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-4 lg:text-base lg:hover:bg-white/10 lg:aria-[current]:bg-acao lg:aria-[current]:font-semibold lg:aria-[current]:text-white"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
              {label}
            </Link>
            {screens && area?.href === href && (
              <ul className="mt-1 ml-6 hidden flex-col border-l border-white/25 pl-3 lg:flex">
                {screens.map((screen) => (
                  <li key={screen.href}>
                    <Link
                      href={screen.href}
                      aria-current={pathname === screen.href ? 'page' : undefined}
                      className="flex min-h-10 items-center rounded-lg px-3 text-sm hover:bg-white/10 aria-[current]:bg-white/15 aria-[current]:font-semibold"
                    >
                      {screen.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Telas da área atual no celular e no tablet, onde o menu lateral não aparece. */
export function AreaNav(props: NavProps) {
  const { pathname, area } = useItems(props);
  if (!area?.screens) return null;
  return (
    <nav aria-label={`Telas de ${area.label}`} className="px-4 pt-4 sm:px-6 lg:hidden print:hidden">
      <ul className="flex flex-wrap gap-2">
        {area.screens.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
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
