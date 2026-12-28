import { type ReactNode, useId } from 'react';

interface ToolbarProps {
  /** O que a tela mostra agora, como o mês. */
  title: string;
  /** Botões e atalhos, à direita quando cabem. */
  children?: ReactNode;
}

/** Título de uma parte da tela, com o que muda ou acrescenta o que ela mostra. */
export function Toolbar({ title, children }: ToolbarProps) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
    >
      <h2 id={id} className="text-xl font-semibold wrap-anywhere first-letter:uppercase">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
