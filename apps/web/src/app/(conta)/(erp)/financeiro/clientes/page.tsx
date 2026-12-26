import type { Metadata } from 'next';
import { ContactsScreen } from './contacts-screen';

export const metadata: Metadata = { title: 'Clientes' };

export default function CustomersPage() {
  return <ContactsScreen role="customer" />;
}
