import { Chip } from '../../../../../components/icon-tile';
import type { PurchaseInvoice } from '../../../../../lib/session';

export const InvoiceStatus = ({ cancelled }: Pick<PurchaseInvoice, 'cancelled'>) => (
  <Chip dot tone={cancelled ? 'neutral' : 'success'}>
    {cancelled ? 'Desfeita' : 'Importada'}
  </Chip>
);

/** "Nota 123" ou, sem número, "Nota sem número". */
export const invoiceName = ({ number }: Pick<PurchaseInvoice, 'number'>) =>
  number ? `Nota ${number}` : 'Nota sem número';
