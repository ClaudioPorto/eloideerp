import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useId } from 'react';
import { cardClass, cardTitleClass, linkClass } from './ui';

interface PanelProps {
  icon: LucideIcon;
  title: string;
  /** Atalho para a tela com tudo, à direita do título. */
  link?: { href: string; label: string };
  /** Quantos itens pedem atenção, em destaque. */
  badge?: number;
  className?: string;
  children: ReactNode;
}

/** Bloco com ícone e título: painel lateral, parte de um formulário ou resumo. */
export function Panel({ icon: Icon, title, link, badge, className = '', children }: PanelProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`${cardClass} flex min-w-0 flex-col gap-4 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-areia pb-3">
        <h2 id={id} className={`${cardTitleClass} flex min-w-0 items-center gap-2.5`}>
          <Icon aria-hidden="true" className="size-6 shrink-0 text-acao" strokeWidth={1.75} />
          {title}
        </h2>
        {badge !== undefined && badge > 0 && (
          <span
            aria-hidden="true"
            className="flex min-h-7 min-w-7 items-center justify-center rounded-full bg-acao px-2 text-sm font-semibold text-white"
          >
            {badge}
          </span>
        )}
        {link && (
          <Link href={link.href} className={`${linkClass} text-sm`}>
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
