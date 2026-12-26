import { cache } from 'react';
import { todayInBrazil } from './dates';
import { noticesOf } from './notices';
import { getContacts, getProducts, getPurchaseOrders } from './session';

/** O sino e a tela de avisos leem uma vez só. Só para componentes de servidor. */
export const getNotices = cache(async (companyId: string) => {
  const [products, contacts, orders] = await Promise.all([
    getProducts(companyId),
    getContacts(companyId),
    getPurchaseOrders(companyId),
  ]);
  return noticesOf(products, contacts, orders, todayInBrazil());
});
