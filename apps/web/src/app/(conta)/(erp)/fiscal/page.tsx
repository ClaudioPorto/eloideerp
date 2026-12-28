import { ChartColumn, ChartPie, Landmark } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { AmountDonut } from '../../../../components/donut-chart';
import { MonthChart } from '../../../../components/month-chart';
import { PageHeader } from '../../../../components/page-header';
import { Panel } from '../../../../components/panel';
import { PanelRow } from '../../../../components/panel-row';
import { Toolbar } from '../../../../components/toolbar';
import { Totals } from '../../../../components/totals';
import { cardClass, linkClass } from '../../../../components/ui';
import { isYear, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import { type Company, getGrossRevenue, type GrossRevenue } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { ACTIVITIES } from './activities';
import { ClassifyCategory } from './classify-category';
import { LimitUse } from './limit-use';
import { YearNav } from './year-nav';

export const metadata: Metadata = { title: 'Receita bruta' };

export default async function GrossRevenuePage({ searchParams }: PageProps<'/fiscal'>) {
  await requireWorkspace();
  const { ano } = await searchParams;
  const year = Number(isYear(ano) ? ano : todayInBrazil().slice(0, 4));
  return (
    <>
      <PageHeader icon={Landmark} title="Receita bruta" parent={{ label: 'Fiscal' }}>
        Tudo o que a empresa vendeu, pela data da venda, mesmo que ainda não tenha recebido. Vendas
        canceladas e estornadas ficam de fora.
      </PageHeader>
      <p>
        Use para conferir seus números. Não é uma declaração, e as regras ainda não passaram pela
        revisão de um contador.
      </p>
      <Area capability="FISCAL">
        {(company) => <YearRevenue key={company.id} company={company} year={year} />}
      </Area>
    </>
  );
}

async function YearRevenue({ company, year }: { company: Company; year: number }) {
  const revenue = await getGrossRevenue(company.id, year);
  if (!revenue) return null;
  const { commerce, industry, service, total, pending, meiLimit, categories } = revenue;
  return (
    <>
      <div className="flex flex-col gap-6">
        <Toolbar title={String(year)}>
          <YearNav path="/fiscal" year={year} />
        </Toolbar>
        {pending !== '0.00' && (
          <p className="rounded-2xl bg-alerta-claro p-4">
            <strong>{formatReais(pending)} ainda não entraram na conta.</strong> Classifique abaixo
            as categorias dessas receitas.
          </p>
        )}
        <Totals
          items={[
            { label: 'Receita bruta do ano', value: total, look: 'revenue' },
            { label: 'Comércio', value: commerce, look: 'commerce' },
            { label: 'Indústria', value: industry, look: 'industry' },
            { label: 'Serviços', value: service, look: 'service' },
          ]}
        />
        <Charts revenue={revenue} />
      </div>
      <LimitUse limit={meiLimit} revenue={total} year={year} />
      <section aria-labelledby="categorias" className="flex flex-col gap-4">
        <h2 id="categorias" className="text-xl font-semibold">
          Categorias de receita
        </h2>
        <p>
          Diga a que atividade cada categoria pertence. Empréstimos e dinheiro que você mesmo pôs na
          empresa não são receita bruta. {lateFees(year)} Desconto dado na hora de receber não
          diminui a receita bruta.
        </p>
        {categories.length === 0 ? (
          <p>
            Nenhuma categoria de receita.{' '}
            <Link href="/financeiro/categorias" className={linkClass}>
              Cadastrar categorias
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {categories.map((category) => (
              <li key={category.id} className={`${cardClass} flex flex-col gap-1 wrap-anywhere`}>
                <h3 className="font-semibold">
                  {category.name}
                  {category.archived && <span className="font-normal"> (arquivada)</span>}
                </h3>
                <p>
                  {category.activity ? ACTIVITIES[category.activity] : 'Sem classificação'} ·{' '}
                  {formatReais(category.amount)} em {year}
                </p>
                <ClassifyCategory companyId={company.id} category={category} year={year} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Resolução CGSN 140/2018, art. 2º, na redação original e na da Resolução CGSN 190/2026. */
const lateFees = (year: number) =>
  year < 2027
    ? 'Até 2026, juros e multas por atraso do cliente também não são.'
    : 'A partir de 2027, juros e multas por atraso do cliente passam a contar.';

function Charts({ revenue }: { revenue: GrossRevenue }) {
  const { commerce, industry, service, total, pending, months } = revenue;
  if (total === '0.00' && pending === '0.00') return <p>Nenhuma receita neste ano.</p>;
  return (
    <PanelRow layout="pair">
      <Panel icon={ChartColumn} title="Receita bruta por mês">
        <MonthChart
          months={months.map(({ month }) => month)}
          series={[
            { label: 'Receita bruta', values: months.map((item) => item.total) },
            ...(pending === '0.00'
              ? []
              : [{ label: 'Sem classificação', values: months.map((item) => item.pending) }]),
          ]}
        />
      </Panel>
      {total !== '0.00' && (
        <Panel icon={ChartPie} title="De onde vem a receita">
          <AmountDonut
            items={[
              { id: 'comercio', name: 'Comércio', amount: commerce },
              { id: 'industria', name: 'Indústria', amount: industry },
              { id: 'servicos', name: 'Serviços', amount: service },
            ]}
            total={total}
          />
        </Panel>
      )}
    </PanelRow>
  );
}
