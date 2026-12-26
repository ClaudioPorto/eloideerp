'use client';

import {
  ArrowDownUp,
  ArrowRightLeft,
  Building2,
  CalendarCheck,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Coins,
  CreditCard,
  HandCoins,
  House,
  Landmark,
  Layers,
  type LucideIcon,
  Package,
  PackageSearch,
  Repeat,
  Scale,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Capability } from '../lib/session';

interface Screen {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface Item {
  label: string;
  icon: LucideIcon;
  ownerNeeds?: Capability;
  /** O item abre a primeira. */
  screens: [Screen, ...Screen[]];
  /** Não aparece na barra do celular: lá, abre pelo alto da tela. */
  sideOnly?: boolean;
}

/** Só entram aqui telas que existem. */
const ITEMS: Item[] = [
  { label: 'Início', icon: House, screens: [{ href: '/painel', label: 'Início', icon: House }] },
  {
    label: 'Cadastros',
    icon: Layers,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro/clientes', label: 'Clientes', icon: Users },
      { href: '/financeiro/fornecedores', label: 'Fornecedores', icon: Truck },
      { href: '/vendas/produtos', label: 'Produtos e serviços', icon: Package },
      { href: '/financeiro/categorias', label: 'Categorias', icon: Tags },
    ],
  },
  {
    label: 'Vendas',
    icon: ShoppingCart,
    ownerNeeds: 'FINANCIAL',
    screens: [{ href: '/vendas', label: 'Orçamentos', icon: ShoppingCart }],
  },
  {
    label: 'Financeiro',
    icon: Wallet,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro', label: 'Entradas e saídas', icon: ArrowDownUp },
      { href: '/financeiro/titulos', label: 'A pagar e a receber', icon: HandCoins },
      { href: '/financeiro/fixas', label: 'Contas fixas', icon: Repeat },
      { href: '/financeiro/cartoes', label: 'Faturas dos cartões', icon: CreditCard },
      { href: '/financeiro/transferencias', label: 'Transferências', icon: ArrowRightLeft },
      { href: '/financeiro/fluxo', label: 'Fluxo de caixa', icon: ChartNoAxesColumn },
      { href: '/financeiro/resultado', label: 'Resultado', icon: Scale },
      { href: '/financeiro/cadastros', label: 'Caixa, bancos e cartões', icon: Landmark },
    ],
  },
  {
    label: 'Estoque',
    icon: Package,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/vendas/estoque', label: 'Estoque atual', icon: PackageSearch },
      { href: '/vendas/compras', label: 'Compras', icon: Truck },
    ],
  },
  {
    label: 'Fiscal',
    icon: Landmark,
    ownerNeeds: 'FISCAL',
    screens: [
      { href: '/fiscal', label: 'Receita bruta', icon: Coins },
      { href: '/fiscal/obrigacoes', label: 'Obrigações do MEI', icon: CalendarCheck },
    ],
  },
  {
    label: 'Configurações',
    icon: Settings,
    sideOnly: true,
    screens: [
      { href: '/empresa', label: 'Empresa', icon: Building2 },
      { href: '/conta', label: 'Conta', icon: CircleUserRound },
    ],
  },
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
  // Uma tela interna, como a de um orçamento, mantém marcada a que a contém: a de endereço mais longo.
  const [screen] = items
    .flatMap(({ screens }) => screens)
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length);
  const area = items.find(({ screens }) => screens.some((item) => item === screen));
  return { screen, items, area };
}

/** Menu lateral no computador e barra no rodapé no celular. */
export function MainNav(props: NavProps) {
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
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium hover:bg-primaria-claro aria-[current]:font-bold aria-[current]:text-acao sm:text-xs lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-4 lg:text-base lg:hover:bg-white/10 lg:aria-[current]:bg-acao lg:aria-[current]:font-semibold lg:aria-[current]:text-white"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                {label}
                {screens.length > 1 && (
                  <Chevron aria-hidden="true" className="ml-auto hidden size-4 lg:block" />
                )}
              </Link>
              {isOpen && screens.length > 1 && (
                <ul className="mt-1 hidden flex-col rounded-xl bg-white/5 p-1.5 lg:flex">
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

/** Telas da área atual no celular e no tablet, onde o menu lateral não aparece. */
export function AreaNav(props: NavProps) {
  const { screen, area } = useItems(props);
  if (!area || area.screens.length === 1) return null;
  return (
    <nav aria-label={`Telas de ${area.label}`} className="px-4 pt-4 sm:px-6 lg:hidden print:hidden">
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
