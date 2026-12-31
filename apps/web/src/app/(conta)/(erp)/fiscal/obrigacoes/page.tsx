import { CalendarCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { PageHeader } from '../../../../../components/page-header';
import { Toolbar } from '../../../../../components/toolbar';
import { Totals } from '../../../../../components/totals';
import { linkClass } from '../../../../../components/ui';
import { isYear, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { type Company, getGrossRevenue, getObligations } from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { YearNav } from '../year-nav';
import { ObligationsTable } from './obligations-table';

export const metadata: Metadata = { title: 'Obrigações do MEI' };

const PATH = '/fiscal/obrigacoes';
const DECLARATION = 'https://www.gov.br/pt-br/servicos/declarar-receita-bruta-anual-para-o-mei';

export default async function ObligationsPage({ searchParams }: PageProps<'/fiscal/obrigacoes'>) {
  await requireWorkspace();
  const { ano } = await searchParams;
  // A declaração que se faz neste ano é a do ano passado.
  const year = isYear(ano) ? Number(ano) : Number(todayInBrazil().slice(0, 4)) - 1;
  return (
    <>
      <PageHeader
        icon={CalendarCheck}
        title="Obrigações do MEI"
        parent={{ href: '/fiscal', label: 'Fiscal' }}
      >
        Marque aqui o que você já pagou e entregou. O sistema não consulta a Receita Federal: tudo
        aparece em aberto até você registrar. O EloideERP não emite a guia, não paga e não envia a
        declaração: isso é feito nos sites do governo.
      </PageHeader>
      <Area capability="FISCAL">
        {(company) => <Obligations key={company.id} company={company} year={year} />}
      </Area>
    </>
  );
}

async function Obligations({ company, year }: { company: Company; year: number }) {
  const items = await getObligations(company.id);
  const sources = new Map(items.map(({ sourceUrl, sourceName }) => [sourceUrl, sourceName]));
  return (
    <>
      <ObligationsTable companyId={company.id} items={items} today={todayInBrazil()} />
      {items.length > 0 && (
        <section className="flex flex-col gap-4">
          <Toolbar title={`Valores para a declaração de ${year}`}>
            <YearNav path={PATH} year={year} />
          </Toolbar>
          {items.some(({ period }) => period.startsWith(String(year))) ? (
            <DeclarationSupport company={company} year={year} />
          ) : (
            <p>Nenhuma declaração do MEI para mostrar neste ano.</p>
          )}
        </section>
      )}
      <section aria-labelledby="regras" className="flex flex-col gap-2 text-sm">
        <h2 id="regras" className="font-semibold">
          Sobre os prazos
        </h2>
        <p>
          O vencimento do DAS no fim de semana passa para segunda-feira. Feriados e prorrogações do
          governo não são considerados: confira a data na guia. Obrigações de quem tem empregado não
          aparecem aqui, nem as de antes de 2024. As regras ainda não passaram pela revisão de um
          contador.
        </p>
        {sources.size > 0 && (
          <p>
            Fontes:{' '}
            {[...sources].map(([url, name], index) => (
              <span key={url}>
                {index > 0 && '; '}
                <a href={url} className={linkClass}>
                  {name}
                </a>
              </span>
            ))}
            .
          </p>
        )}
      </section>
    </>
  );
}

/** Os valores dos campos da DASN-Simei, para copiar. Manual da Receita Federal, seção 4.4. */
async function DeclarationSupport({ company, year }: { company: Company; year: number }) {
  const revenue = await getGrossRevenue(company.id, year);
  if (!revenue) return null;
  const { goods, service, total, pending } = revenue;
  return (
    <>
      {year >= Number(todayInBrazil().slice(0, 4)) && (
        <p>O ano ainda não acabou, então estes valores são parciais.</p>
      )}
      {pending !== '0.00' && (
        <p className="rounded-2xl bg-alerta-claro p-4">
          <strong>Faltam {formatReais(pending)} sem classificação.</strong>{' '}
          <Link href={`/fiscal?ano=${year}`} className={linkClass}>
            Classificar receitas
          </Link>
        </p>
      )}
      <Totals
        items={[
          { label: 'Comércio e indústria', value: goods, look: 'commerce' },
          { label: 'Prestação de serviços', value: service, look: 'service' },
          { label: 'Receita bruta total', value: total, look: 'revenue' },
        ]}
      />
      <p>
        Na declaração, refeições e transporte entre cidades ou estados entram no campo de comércio e
        indústria. Ela também pergunta se você teve empregado. Confira tudo antes de enviar.
      </p>
      <a href={DECLARATION} className={`${linkClass} self-start`}>
        Abrir a declaração no gov.br
      </a>
    </>
  );
}
