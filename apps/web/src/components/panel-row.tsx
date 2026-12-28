import type { ReactNode } from 'react';

/** Quanto da largura cada painel ocupa quando três cabem lado a lado. */
const LAYOUTS = {
  charts: '@5xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1fr)]',
  list: '@5xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)]',
  pair: '',
};

interface PanelRowProps {
  layout: keyof typeof LAYOUTS;
  children: ReactNode;
}

/** Painéis da mesma altura, lado a lado. Com menos largura, ficam dois por linha e depois um. */
export const PanelRow = ({ layout, children }: PanelRowProps) => (
  <div data-columns className="@container">
    <div
      className={`grid grid-cols-[minmax(0,1fr)] gap-4 @3xl:grid-cols-2 ${LAYOUTS[layout]} @3xl:@max-5xl:*:last:odd:col-span-2`}
    >
      {children}
    </div>
  </div>
);
