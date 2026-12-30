import { cache } from 'react';
import { AGENDA_DAYS, appointmentNotices } from './agenda';
import { agreementNotices } from './agreements';
import { addDays, todayInBrazil } from './dates';
import { isEnabled } from './features';
import { noticesOf } from './notices';
import {
  type Company,
  getAgreements,
  getAppointments,
  getContacts,
  getProducts,
  getPurchaseOrders,
  getVehicles,
} from './session';

/**
 * O sino e a tela de avisos leem uma vez só. O que está desligado para a empresa não avisa. Só para
 * componentes de servidor.
 */
export const getNotices = cache(async (company: Company) => {
  const companyId = company.id;
  const hasStock = isEnabled(company, 'STOCK');
  const today = todayInBrazil();
  const [products, contacts, orders, vehicles, appointments, agreements] = await Promise.all([
    hasStock ? getProducts(companyId) : [],
    getContacts(companyId),
    hasStock ? getPurchaseOrders(companyId) : [],
    isEnabled(company, 'VEHICLES') ? getVehicles(companyId) : [],
    isEnabled(company, 'APPOINTMENTS')
      ? getAppointments(companyId, addDays(today, -AGENDA_DAYS), addDays(today, 1))
      : [],
    getAgreements(companyId),
  ]);
  return [
    ...appointmentNotices(appointments, today),
    ...agreementNotices(agreements, today),
    ...noticesOf(products, contacts, orders, vehicles, today),
  ];
});
