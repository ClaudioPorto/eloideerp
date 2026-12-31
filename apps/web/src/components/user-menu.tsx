'use client';

import { Building2, ChevronDown, CircleUserRound, LogOut, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Dropdown } from './dropdown';
import { useSignOut } from './sign-out-buttons';
import { signOut } from '../lib/auth-client';

const itemClass =
  'flex min-h-12 w-full items-center gap-3 px-4 -outline-offset-4 hover:bg-primaria-claro';

interface UserMenuProps {
  name: string;
  avatar: ReactNode;
  isPlatformAdmin: boolean;
}

/** Atalhos da pessoa no alto da tela, no computador. */
export function UserMenu({ name, avatar, isPlatformAdmin }: UserMenuProps) {
  const { run, pending, error } = useSignOut();
  return (
    <Dropdown
      label="Sua conta"
      width={240}
      className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl text-left font-medium hover:bg-primaria-claro"
      button={
        <>
          {avatar}
          <span className="min-w-0 wrap-anywhere max-xl:sr-only">{name}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </>
      }
    >
      <Link href="/empresa" className={itemClass}>
        <Building2 aria-hidden="true" className="size-5 text-primaria" strokeWidth={1.75} />
        Empresa
      </Link>
      <Link href="/conta" className={itemClass}>
        <CircleUserRound aria-hidden="true" className="size-5 text-primaria" strokeWidth={1.75} />
        Conta
      </Link>
      {isPlatformAdmin && (
        <Link href="/admin" className={itemClass}>
          <ShieldCheck aria-hidden="true" className="size-5 text-primaria" strokeWidth={1.75} />
          Administração
        </Link>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(signOut)}
        className={`${itemClass} border-t border-areia disabled:opacity-60`}
      >
        <LogOut aria-hidden="true" className="size-5 text-primaria" strokeWidth={1.75} />
        Sair
      </button>
      <p role="alert" className="px-4 pb-3 font-medium text-acao empty:hidden">
        {error}
      </p>
    </Dropdown>
  );
}
