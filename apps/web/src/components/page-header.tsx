import { House, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconTile } from './icon-tile';
import { linkClass } from './ui';

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  /** Área que contém esta tela. Sem `href`, é só um grupo do menu. */
  parent?: { href?: string; label: string };
  /** Uma frase sobre a tela. */
  children?: ReactNode;
  /** Botões da tela, à direita quando cabem. */
  actions?: ReactNode;
}

export function PageHeader({ icon, title, parent, children, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4">
      {parent && (
        <nav aria-label="Você está em" className="text-sm">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link
                href="/painel"
                aria-label="Dashboard"
                className="-ml-1 flex size-6 items-center justify-center"
              >
                <House aria-hidden="true" className="size-4 text-primaria" />
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              {parent.href ? (
                <Link href={parent.href} className={linkClass}>
                  {parent.label}
                </Link>
              ) : (
                parent.label
              )}
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-80 items-start gap-4 sm:items-center">
          <IconTile icon={icon} tone="action" large />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-3xl font-bold wrap-anywhere">{title}</h1>
            {children && <p className="max-w-3xl wrap-anywhere">{children}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
    </div>
  );
}
