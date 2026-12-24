import type { Metadata } from 'next';
import Link from 'next/link';
import { Totals } from '../../../../components/totals';
import { linkClass } from '../../../../components/ui';
import { formatMonth, isYear, todayInBrazil } from '../../../../lib/dates';
import { formatReais } from '../../../../lib/money';
import { type Company, getGrossRevenue, type GrossRevenue } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { OwnerOnly } from '../financeiro/owner-only';
import { ACTIVITIES } from './activities';
import { ClassifyCategory } from './classify-category';
import { LimitUse } from './limit-use';

export const metadata: Metadata = { title: 'Receita bruta' };

export default async function GrossRevenuePage({ searchParams }: PageProps<'/fiscal'>) {
  const { companies, isOwner } = await requireWorkspace();
  const { ano } = await searchParams;
  const year = Number(isYear(ano) ? ano : todayInBrazil().slice(0, 4));
  return (
    <>
      <h1 className="text-3xl font-bold">Receita bruta</h1>
      <p>
        Tudo o que a empresa vendeu, pela data da venda, mesmo que ainda não tenha recebido. Vendas
        canceladas e estornadas ficam de fora.
      </p>
      <p>
        Use para conferir seus números. Não é uma declaração, e as regras ainda não passaram pela
        revisão de um contador.
      </p>
      {isOwner ? (
        companies.map((company) => <YearRevenue key={company.id} company={company} year={year} />)
      ) : (
        <OwnerOnly />
      )}
    </>
  );
}

async function YearRevenue({ company, year }: { company: Company; year: number }) {
  const revenue = await getGrossRevenue(company.id, year);
  if (!revenue) return null;
  const { commerce, industry, service, total, pending, meiLimit, months, categories } = revenue;
  return (
    <>
      <section aria-labelledby="ano" className="flex flex-col gap-6">
        <h2 id="ano" className="text-xl font-semibold">
          {year}
        </h2>
        <nav aria-label="Anos" className="flex flex-wrap gap-x-6 gap-y-2">
          {[year - 1, year + 1]
            .filter((target) => isYear(String(target)))
            .map((target) => (
              <Link key={target} href={`/fiscal?ano=${target}`} className={linkClass}>
                {target}
              </Link>
            ))}
        </nav>
        {pending !== '0.00' && (
          <p className="rounded-lg border border-primaria p-4">
            <strong>{formatReais(pending)} ainda não entraram na conta.</strong> Classifique abaixo
            as categorias dessas receitas.
          </p>
        )}
        <Totals
          items={{
            'Receita bruta do ano': total,
            Comércio: commerce,
            Indústria: industry,
            Serviços: service,
          }}
        />
        <Months months={months} />
      </section>
      <LimitUse limit={meiLimit} revenue={total} year={year} />
      <section aria-labelledby="categorias" className="flex flex-col gap-4">
        <h2 id="categorias" className="text-xl font-semibold">
          Categorias de receita
        </h2>
        <p>
          Diga a que atividade cada categoria pertence. Empréstimos e dinheiro que você mesmo pôs na
          empresa não são receita bruta. {lateFees(year)}
        </p>
        {categories.length === 0 ? (
          <p>
            Nenhuma categoria de receita.{' '}
            <Link href="/financeiro/cadastros" className={linkClass}>
              Cadastrar categorias
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {categories.map((category) => (
              <li
                key={category.id}
                className="flex flex-col gap-1 rounded-lg border border-areia p-4 wrap-anywhere"
              >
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

function Months({ months }: { months: GrossRevenue['months'] }) {
  const filled = months.filter(({ total, pending }) => total !== '0.00' || pending !== '0.00');
  if (filled.length === 0) return <p>Nenhuma receita neste ano.</p>;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">Por mês</h3>
      <dl className="flex flex-col divide-y divide-areia">
        {filled.map(({ month, total, pending }) => (
          <div key={month} className="flex flex-wrap justify-between gap-x-4 py-2">
            <dt className="first-letter:uppercase">{formatMonth(month)}</dt>
            <dd>
              {formatReais(total)}
              {pending !== '0.00' && ` (mais ${formatReais(pending)} sem classificação)`}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
