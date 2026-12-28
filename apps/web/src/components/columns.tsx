import type { ReactNode } from 'react';

/** Larguras em que a lateral cabe sem espremer o conteúdo: uma tabela precisa de mais. */
const LAYOUTS = {
  list: {
    grid: '@7xl:grid-cols-[minmax(0,1fr)_20rem]',
    aside: '@7xl:grid-cols-1',
  },
  form: {
    grid: '@5xl:grid-cols-[minmax(0,1fr)_20rem]',
    aside: '@5xl:sticky @5xl:top-6 @5xl:grid-cols-1',
  },
};

interface ColumnsProps {
  layout: keyof typeof LAYOUTS;
  /** Painéis da lateral. Sem largura para ela, ficam embaixo. */
  aside: ReactNode;
  children: ReactNode;
}

/** Conteúdo principal com painéis ao lado. */
export function Columns({ layout, aside, children }: ColumnsProps) {
  const { grid, aside: asideClass } = LAYOUTS[layout];
  return (
    <div data-columns className="@container">
      <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-6 ${grid}`}>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
        <div
          className={`grid min-w-0 items-start gap-4 @3xl:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] ${asideClass}`}
        >
          {aside}
        </div>
      </div>
    </div>
  );
}
