import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '../../../components/brand';
import { formatCnpj } from '../../../lib/cnpj';
import { describeProfile } from '../../../lib/profile';
import { getCompanies, getMe } from '../../../lib/session';
import { SignOutButtons } from './sign-out-buttons';

export const metadata: Metadata = { title: 'Painel' };

export default async function PanelPage() {
  const me = await getMe();
  if (!me) redirect('/entrar');
  if (me.memberships.length === 0) redirect('/cadastrar-empresa');
  const companies = await getCompanies();

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 px-6 py-12">
      <Brand />
      <h1 className="text-3xl font-bold wrap-anywhere">Olá, {me.name}</h1>
      <p className="wrap-anywhere">Você entrou como {me.email}.</p>
      <section aria-labelledby="empresa" className="flex flex-col gap-2">
        <h2 id="empresa" className="text-xl font-semibold">
          Sua empresa
        </h2>
        {companies.map((company) =>
          company.establishments.map(({ id, cnpj, tradeName }) => (
            <div key={id} className="rounded-lg bg-areia p-4 wrap-anywhere">
              <p className="font-semibold">{tradeName ?? company.legalName}</p>
              {tradeName && <p>{company.legalName}</p>}
              <p>CNPJ {formatCnpj(cnpj)}</p>
              {company.currentProfile && <p>{describeProfile(company.currentProfile)}</p>}
            </div>
          )),
        )}
      </section>
      <p>As telas de gestão estão em desenvolvimento.</p>
      <SignOutButtons />
    </main>
  );
}
