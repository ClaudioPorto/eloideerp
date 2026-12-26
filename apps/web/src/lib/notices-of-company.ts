import { cache } from 'react';
import { todayInBrazil } from './dates';
import { noticesOf } from './notices';
import { getContacts, getProducts, getPurchaseOrders, getVehicles } from './session';

/** O sino e a tela de avisos leem uma vez só. Só para componentes de servidor. */
export const getNotices = cache(async (companyId: string) => {
  const [products, contacts, orders, vehicles] = await Promise.all([
    getProducts(companyId),
    getContacts(companyId),
    getPurchaseOrders(companyId),
    getVehicles(companyId),
  ]);
  return noticesOf(products, contacts, orders, vehicles, todayInBrazil());
});
