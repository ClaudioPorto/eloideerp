import type { AccountKind, CategoryKind } from '../../../../../lib/session';

export const ACCOUNT_KINDS: Record<AccountKind, string> = {
  CASH: 'Dinheiro em caixa',
  CHECKING: 'Conta-corrente',
  SAVINGS: 'Poupança',
  OTHER: 'Outra',
};

export const CATEGORY_KINDS: Record<CategoryKind, string> = {
  INCOME: 'Receita',
  EXPENSE: 'Despesa',
};
