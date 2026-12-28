import { cache } from 'react';
import { AGENDA_DAYS, appointmentNotices } from './agenda';
import { agreementNotices } from './agreements';
import { addDays, todayInBrazil } from './dates';
import { noticesOf } from './notices';
import {
  getAgreements,
  getAppointments,
  getContacts,
  getProducts,
  getPurchaseOrders,
  getVehicles,
} from './session';

/** O sino e a tela de avisos leem uma vez só. Só para componentes de servidor. */
export const getNotices = cache(async (companyId: string) => {
  const today = todayInBrazil();
  const [products, contacts, orders, vehicles, appointments, agreements] = await Promise.all([
    getProducts(companyId),
    getContacts(companyId),
    getPurchaseOrders(companyId),
    getVehicles(companyId),
    getAppointments(companyId, addDays(today, -AGENDA_DAYS), addDays(today, 1)),
    getAgreements(companyId),
  ]);
  return [
    ...appointmentNotices(appointments, today),
    ...agreementNotices(agreements, today),
    ...noticesOf(products, contacts, orders, vehicles, today),
  ];
});
