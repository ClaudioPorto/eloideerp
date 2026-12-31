import {
  Car,
  ArrowDownUp,
  ArrowRightLeft,
  BadgeDollarSign,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  CircleUserRound,
  Coins,
  CreditCard,
  FileText,
  Gauge,
  HandCoins,
  IdCard,
  House,
  Landmark,
  Layers,
  ListChecks,
  type LucideIcon,
  Package,
  PackageSearch,
  ReceiptText,
  Repeat,
  Scale,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import type { Capability, Feature } from './session';

export interface Screen {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Só aparece para os ramos que usam ou para quem ligou. */
  feature?: Feature;
}

export interface Area {
  label: string;
  icon: LucideIcon;
  ownerNeeds?: Capability;
  feature?: Feature;
  /** O item abre a primeira. */
  screens: [Screen, ...Screen[]];
  /** Não aparece na barra do celular: lá, abre pelo alto da tela. */
  sideOnly?: boolean;
}

/** Só entram aqui telas que existem. */
const AREAS: Area[] = [
  {
    label: 'Dashboard',
    icon: House,
    screens: [{ href: '/painel', label: 'Dashboard', icon: House }],
  },
  {
    label: 'Cadastros',
    icon: Layers,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro/clientes', label: 'Clientes', icon: Users },
      { href: '/financeiro/fornecedores', label: 'Fornecedores', icon: Truck },
      { href: '/colaboradores', label: 'Colaboradores', icon: IdCard },
      { href: '/vendas/produtos', label: 'Produtos e serviços', icon: Package },
      { href: '/vendas/veiculos', label: 'Veículos', icon: Car, feature: 'VEHICLES' },
      { href: '/financeiro/categorias', label: 'Categorias', icon: Tags },
      { href: '/contratos', label: 'Contratos e garantias', icon: FileText },
    ],
  },
  {
    label: 'Vendas',
    icon: ShoppingCart,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/vendas', label: 'Orçamentos', icon: ShoppingCart },
      { href: '/vendas/turnos', label: 'Turnos', icon: Gauge, feature: 'DRIVER_SHIFTS' },
    ],
  },
  {
    label: 'Financeiro',
    icon: Wallet,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro', label: 'Entradas e saídas', icon: ArrowDownUp },
      { href: '/financeiro/titulos', label: 'A pagar e a receber', icon: HandCoins },
      { href: '/financeiro/notas', label: 'Notas de compra', icon: ReceiptText },
      { href: '/financeiro/fixas', label: 'Contas fixas', icon: Repeat },
      { href: '/financeiro/cartoes', label: 'Faturas dos cartões', icon: CreditCard },
      { href: '/financeiro/transferencias', label: 'Transferências', icon: ArrowRightLeft },
      { href: '/financeiro/extrato', label: 'Conferir com o banco', icon: ListChecks },
      { href: '/financeiro/fluxo', label: 'Fluxo de caixa', icon: ChartNoAxesColumn },
      { href: '/financeiro/resultado', label: 'Resultado', icon: Scale },
      { href: '/financeiro/cadastros', label: 'Caixa, bancos e cartões', icon: Landmark },
    ],
  },
  {
    label: 'Estoque',
    icon: Package,
    ownerNeeds: 'FINANCIAL',
    feature: 'STOCK',
    screens: [
      { href: '/vendas/estoque', label: 'Estoque atual', icon: PackageSearch },
      { href: '/vendas/estoque/previsao', label: 'Previsão', icon: CalendarClock },
      { href: '/vendas/compras', label: 'Compras', icon: Truck },
      { href: '/vendas/compras/comparar', label: 'Comparar fornecedores', icon: BadgeDollarSign },
    ],
  },
  {
    label: 'Agenda',
    icon: CalendarDays,
    ownerNeeds: 'FINANCIAL',
    feature: 'APPOINTMENTS',
    sideOnly: true,
    screens: [{ href: '/agenda', label: 'Agenda', icon: CalendarDays }],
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

export interface Access {
  isOwner: boolean;
  capabilities: Capability[];
  features: Feature[];
}

/** As que a pessoa pode abrir. Só decide o que mostrar: quem autoriza é a API. */
export function areasFor({ isOwner, capabilities, features }: Access): Area[] {
  const isShown = ({ feature }: { feature?: Feature }) => !feature || features.includes(feature);
  return AREAS.flatMap((area) => {
    const { ownerNeeds } = area;
    if (ownerNeeds && !(isOwner && capabilities.includes(ownerNeeds))) return [];
    const [first, ...others] = area.screens.filter(isShown);
    return first && isShown(area) ? [{ ...area, screens: [first, ...others] }] : [];
  });
}
