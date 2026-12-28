import { Building2, Scale } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { formatCnpj } from '../../../../lib/document';
import { describeFramework, describePeriod, describeTaxRegime } from '../../../../lib/profile';
import { type Company, getProfiles } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Empresa' };

export default async function CompanyPage() {
  const { companies } = await requireWorkspace();
  return (
    <>
      <PageHeader icon={Building2} title="Empresa" parent={{ label: 'Configurações' }}>
        Os dados do cadastro e o enquadramento da empresa em cada período.
      </PageHeader>
      {companies.map((company) => (
        <CompanyDetails key={company.id} company={company} />
      ))}
    </>
  );
}

async function CompanyDetails({ company }: { company: Company }) {
  const profiles = await getProfiles(company.id);
  return (
    <>
      {company.establishments.map(({ id, cnpj, tradeName }) => (
        <Panel key={id} icon={Building2} title="Dados da empresa">
          <dl className="grid gap-4 wrap-anywhere sm:grid-cols-3">
            <Detail term="Nome empresarial">{company.legalName}</Detail>
            <Detail term="Nome fantasia">{tradeName ?? 'Não informado'}</Detail>
            <Detail term="CNPJ">{formatCnpj(cnpj)}</Detail>
          </dl>
        </Panel>
      ))}
      <Panel icon={Scale} title="Enquadramento">
        <ol className="flex flex-col gap-4">
          {profiles.map((profile) => (
            <li
              key={profile.validFrom}
              className="flex flex-col gap-1 border-l-4 border-destaque pl-4"
            >
              <p className="font-semibold">{describeFramework(profile.framework)}</p>
              <p>{describePeriod(profile)}</p>
              <p>{describeTaxRegime(profile)}</p>
              <p>{profile.legalNature.name}</p>
            </li>
          ))}
        </ol>
      </Panel>
    </>
  );
}

function Detail({ term, children }: { term: string; children: string }) {
  return (
    <div>
      <dt className="text-sm">{term}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}
