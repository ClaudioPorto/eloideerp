import { getAccounts, getCards, getCategories } from '../../../../../lib/session';
import type { PurchaseOptions } from '../../financeiro/purchase-fields';

const active = <Item extends { archived: boolean }>(items: Item[]) =>
  items.filter(({ archived }) => !archived);

/** O que o formulário precisa para já registrar a despesa. */
export async function loadPurchaseOptions(companyId: string): Promise<PurchaseOptions> {
  const [accounts, cards, categories] = await Promise.all([
    getAccounts(companyId),
    getCards(companyId),
    getCategories(companyId),
  ]);
  return { accounts: active(accounts), cards: active(cards), categories: active(categories) };
}
