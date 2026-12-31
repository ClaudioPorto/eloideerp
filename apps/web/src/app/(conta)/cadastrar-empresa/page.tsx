import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { todayInBrazil } from '../../../lib/dates';
import { getMe } from '../../../lib/session';
import { NewCompanyGuide } from './new-company-guide';

export const metadata: Metadata = { title: 'Cadastrar empresa' };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  return (
    <Suspense>
      <NewCompanyGuide
        owner={me.email}
        hasCompany={me.memberships.length > 0}
        today={todayInBrazil()}
      />
    </Suspense>
  );
}
