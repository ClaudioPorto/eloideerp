import type { Metadata } from 'next';
import { ContactsScreen } from '../clientes/contacts-screen';

export const metadata: Metadata = { title: 'Fornecedores' };

export default function SuppliersPage() {
  return <ContactsScreen role="supplier" />;
}
