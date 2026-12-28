'use client';

import { Menu } from 'lucide-react';
import { createContext, type ReactNode, use, useState } from 'react';
import { MENU_COOKIE } from '../lib/menu';

const MenuContext = createContext({ collapsed: false, toggle: () => {} });

const YEAR = 60 * 60 * 24 * 365;

/**
 * Moldura das telas internas. Com `data-collapsed`, o menu lateral mostra só os ícones. A escolha
 * fica em um cookie para o servidor já montar a tela do jeito certo.
 */
export function MenuFrame({
  initiallyCollapsed,
  children,
}: {
  initiallyCollapsed: boolean;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  function toggle() {
    setCollapsed(!collapsed);
    document.cookie = `${MENU_COOKIE}=${collapsed ? 'aberto' : 'recolhido'}; path=/; max-age=${YEAR}; samesite=lax`;
  }
  return (
    <MenuContext value={{ collapsed, toggle }}>
      <div
        data-collapsed={collapsed || undefined}
        className="group/frame min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] lg:data-collapsed:grid-cols-[5rem_1fr] print:block"
      >
        {children}
      </div>
    </MenuContext>
  );
}

export function MenuToggle() {
  const { collapsed, toggle } = use(MenuContext);
  const label = collapsed ? 'Abrir o menu lateral' : 'Recolher o menu lateral';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
      className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-primaria-claro"
    >
      <Menu aria-hidden="true" className="size-6" strokeWidth={1.75} />
    </button>
  );
}
