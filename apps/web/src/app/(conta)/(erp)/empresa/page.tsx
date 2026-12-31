import { BriefcaseBusiness, Building2, ListChecks, Scale, SlidersHorizontal } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { secondaryButtonClass } from '../../../../components/ui';
import { formatCnpj } from '../../../../lib/document';
import { describeFramework, describePeriod, describeTaxRegime } from '../../../../lib/profile';
import { type Company, getProfiles } from '../../../../lib/session';
import { SETUP_END, stepPath } from '../../../../lib/setup';
import { requireWorkspace } from '../../../../lib/workspace';

import { Activities } from './activities';
import { FeatureList } from './feature-list';

export const metadata: Metadata = { title: 'Empresa' };

export default async function CompanyPage() {
  const { companies, isOwner } = await requireWorkspace();
  return (
    <>
      <PageHeader icon={Building2} title="Empresa" parent={{ label: 'Configurações' }}>
        Os dados do cadastro, o que a empresa faz e o que aparece no sistema para ela.
      </PageHeader>
      {companies.map((company) => (
        <CompanyDetails key={company.id} company={company} isOwner={isOwner} />
      ))}
    </>
  );
}

async function CompanyDetails({ company, isOwner }: { company: Company; isOwner: boolean }) {
  const profiles = await getProfiles(company.id);
  return (
    <>
      {isOwner && (
        <Link href={stepPath(SETUP_END)} className={`${secondaryButtonClass} self-start`}>
          <ListChecks aria-hidden="true" className="size-5" />
          Conferir o cadastro inicial
        </Link>
      )}
      {company.establishments.map(({ id, cnpj, tradeName }) => (
        <Panel key={id} icon={Building2} title="Dados da empresa">
          <dl className="grid gap-4 wrap-anywhere sm:grid-cols-3">
            <Detail term="Nome empresarial">{company.legalName}</Detail>
            <Detail term="Nome fantasia">{tradeName ?? 'Não informado'}</Detail>
            <Detail term="CNPJ">{formatCnpj(cnpj)}</Detail>
          </dl>
        </Panel>
      ))}
      <Panel icon={BriefcaseBusiness} title="Ramo de atuação">
        <p>
          O menu mostra o que cada atividade usa: a principal e as outras somadas. O financeiro, as
          vendas e os cadastros são iguais para todos.
        </p>
        <Activities companyId={company.id} activities={company.activities} canChange={isOwner} />
      </Panel>
      <Panel icon={SlidersHorizontal} title="O que aparece no sistema">
        <p>
          Ligue ou desligue como preferir. Desligar só tira do menu, dos avisos e da busca: nada é
          apagado.
        </p>
        <FeatureList
          companyId={company.id}
          features={company.features}
          hasActivity={company.activities.length > 0}
          canChange={isOwner}
        />
      </Panel>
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
