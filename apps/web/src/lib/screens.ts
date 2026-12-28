import {
  Car,
  ArrowDownUp,
  ArrowRightLeft,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  CircleUserRound,
  Coins,
  CreditCard,
  FileText,
  HandCoins,
  House,
  Landmark,
  Layers,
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
import type { Capability } from './session';

export interface Screen {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Recurso que esta tela usa além do da área. */
  needs?: Capability;
}

export interface Area {
  label: string;
  icon: LucideIcon;
  ownerNeeds?: Capability;
  /** O item abre a primeira. */
  screens: [Screen, ...Screen[]];
  /** Não aparece na barra do celular: lá, abre pelo alto da tela. */
  sideOnly?: boolean;
}

/** Só entram aqui telas que existem. */
const AREAS: Area[] = [
  { label: 'Início', icon: House, screens: [{ href: '/painel', label: 'Início', icon: House }] },
  {
    label: 'Cadastros',
    icon: Layers,
    ownerNeeds: 'FINANCIAL',
    screens: [
      { href: '/financeiro/clientes', label: 'Clientes', icon: Users },
      { href: '/financeiro/fornecedores', label: 'Fornecedores', icon: Truck },
      { href: '/vendas/produtos', label: 'Produtos e serviços', icon: Package },
      { href: '/vendas/veiculos', label: 'Veículos', icon: Car },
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
      { href: '/vendas/notas', label: 'Notas fiscais', icon: ReceiptText, needs: 'FISCAL' },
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
      { href: '/vendas/estoque/previsao', label: 'Previsão', icon: CalendarClock },
      { href: '/vendas/compras', label: 'Compras', icon: Truck },
    ],
  },
  {
    label: 'Agenda',
    icon: CalendarDays,
    ownerNeeds: 'FINANCIAL',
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
}

/** As que a pessoa pode abrir. Só decide o que mostrar: quem autoriza é a API. */
export const areasFor = ({ isOwner, capabilities }: Access): Area[] =>
  AREAS.filter(
    ({ ownerNeeds }) => !ownerNeeds || (isOwner && capabilities.includes(ownerNeeds)),
  ).map((area) => {
    // A primeira tela de cada área só depende do recurso da própria área.
    const [first, ...others] = area.screens;
    const allowed = others.filter(({ needs }) => !needs || capabilities.includes(needs));
    return { ...area, screens: [first, ...allowed] };
  });
