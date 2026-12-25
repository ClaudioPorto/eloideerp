import type { AccountKind, CategoryKind } from '../../../../../lib/session';

export const ACCOUNT_KINDS: Record<AccountKind, string> = {
  CASH: 'Caixa (dinheiro)',
  CHECKING: 'Banco (conta-corrente)',
  SAVINGS: 'Banco (poupança)',
  OTHER: 'Outra, como carteira digital',
};

export const CATEGORY_KINDS: Record<CategoryKind, string> = {
  INCOME: 'Receita',
  EXPENSE: 'Despesa',
};
