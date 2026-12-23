import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ACCOUNTS_AVAILABLE } from '../../lib/api-url';

export default function AccountLayout({ children }: { children: ReactNode }) {
  if (!ACCOUNTS_AVAILABLE) notFound();
  return children;
}
