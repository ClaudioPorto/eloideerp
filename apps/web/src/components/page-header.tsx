import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconTile } from './icon-tile';
import { linkClass } from './ui';

interface PageHeaderProps {
  icon: LucideIcon;
  title: string;
  /** Área que contém esta tela. */
  parent?: { href: string; label: string };
  /** Uma frase sobre a tela. */
  children?: ReactNode;
}

export function PageHeader({ icon, title, parent, children }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4">
      {parent && (
        <nav aria-label="Você está em" className="text-sm">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href={parent.href} className={linkClass}>
                {parent.label}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}
      <div className="flex items-start gap-4">
        <IconTile icon={icon} tone="action" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-3xl font-bold wrap-anywhere">{title}</h1>
          {children && <p className="max-w-3xl wrap-anywhere">{children}</p>}
        </div>
      </div>
    </div>
  );
}
