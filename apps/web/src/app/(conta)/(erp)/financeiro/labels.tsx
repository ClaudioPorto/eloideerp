import { Chip } from '../../../../components/icon-tile';
import type { CategoryKind } from '../../../../lib/session';

export const TITLE_KINDS: Record<CategoryKind, string> = {
  INCOME: 'A receber',
  EXPENSE: 'A pagar',
};

export const ENTRY_KINDS: Record<CategoryKind, string> = { INCOME: 'Entrada', EXPENSE: 'Saída' };

export const KindChip = ({ kind, children }: { kind: CategoryKind; children: string }) => (
  <Chip tone={kind === 'INCOME' ? 'success' : 'action'}>{children}</Chip>
);

/** Linha menor embaixo do texto de uma coluna. */
export const Note = ({ children }: { children: string }) => (
  <span className="block text-sm font-normal">{children}</span>
);
