import type { Metadata } from 'next';
import Link from 'next/link';
import { Totals } from '../../../../../components/totals';
import { linkClass } from '../../../../../components/ui';
import { formatDate, isYear, todayInBrazil } from '../../../../../lib/dates';
import { formatReais } from '../../../../../lib/money';
import { obligationName } from '../../../../../lib/obligations';
import {
  type Company,
  getGrossRevenue,
  getObligations,
  type Obligation,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { OwnerOnly } from '../../financeiro/owner-only';
import { YearNav } from '../year-nav';
import { MarkObligation } from './mark-obligation';

export const metadata: Metadata = { title: 'Obrigações do MEI' };

const PATH = '/fiscal/obrigacoes';
const DECLARATION = 'https://www.gov.br/pt-br/servicos/declarar-receita-bruta-anual-para-o-mei';

export default async function ObligationsPage({ searchParams }: PageProps<'/fiscal/obrigacoes'>) {
  const { companies, isOwner } = await requireWorkspace();
  const { ano } = await searchParams;
  const year = Number(isYear(ano) ? ano : todayInBrazil().slice(0, 4));
  return (
    <>
      <Link href="/fiscal" className={`${linkClass} self-start`}>
        Voltar à receita bruta
      </Link>
      <h1 className="text-3xl font-bold">Obrigações do MEI</h1>
      <p>
        Acompanhe aqui o que você já pagou e entregou. O EloideERP não emite a guia, não paga e não
        envia a declaração: isso é feito nos sites do governo.
      </p>
      {isOwner ? (
        companies.map((company) => <YearDue key={company.id} company={company} year={year} />)
      ) : (
        <OwnerOnly />
      )}
    </>
  );
}

async function YearDue({ company, year }: { company: Company; year: number }) {
  const items = await getObligations(company.id, year);
  const hasDeclaration = items.some(({ obligation }) => obligation === 'DASN_SIMEI');
  const sources = new Map(items.map(({ sourceUrl, sourceName }) => [sourceUrl, sourceName]));
  return (
    <>
      <section aria-labelledby="ano" className="flex flex-col gap-6">
        <h2 id="ano" className="text-xl font-semibold">
          Vencem em {year}
        </h2>
        <YearNav path={PATH} year={year} />
        {items.length === 0 ? (
          <p>Nenhuma obrigação do MEI para mostrar neste ano.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <Item key={`${item.obligation}-${item.period}`} companyId={company.id} item={item} />
            ))}
          </ul>
        )}
      </section>
      {hasDeclaration && <DeclarationSupport company={company} year={year - 1} />}
      <section aria-labelledby="regras" className="flex flex-col gap-2 text-sm">
        <h2 id="regras" className="font-semibold">
          Sobre os prazos
        </h2>
        <p>
          O vencimento do DAS no fim de semana passa para segunda-feira. Feriados e prorrogações do
          governo não são considerados: confira a data na guia. Obrigações de quem tem empregado não
          aparecem aqui. As regras ainda não passaram pela revisão de um contador.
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

function Item({ companyId, item }: { companyId: string; item: Obligation }) {
  const { status, dueDate, doneOn, obligation } = item;
  return (
    <li
      className={`flex flex-col gap-1 rounded-lg border border-areia p-4 ${status === 'DONE' ? 'bg-areia' : ''}`}
    >
      <h3 className="font-semibold">{obligationName(item)}</h3>
      <p>
        {status === 'PAST_DUE' ? 'Venceu' : 'Vence'} em {formatDate(dueDate)}
        {status === 'PAST_DUE' && ' e está sem registro'}
      </p>
      {doneOn && (
        <p className="font-medium">
          {obligation === 'DAS' ? 'Pago' : 'Entregue'} em {formatDate(doneOn)}
        </p>
      )}
      <MarkObligation companyId={companyId} item={item} today={todayInBrazil()} />
    </li>
  );
}

/** Os valores dos campos da DASN-Simei, para copiar. Manual da Receita Federal, seção 4.4. */
async function DeclarationSupport({ company, year }: { company: Company; year: number }) {
  const revenue = await getGrossRevenue(company.id, year);
  if (!revenue) return null;
  const { goods, service, total, pending } = revenue;
  return (
    <section aria-labelledby="declaracao" className="flex flex-col gap-4">
      <h2 id="declaracao" className="text-xl font-semibold">
        Valores para a declaração de {year}
      </h2>
      {year >= Number(todayInBrazil().slice(0, 4)) && (
        <p>O ano ainda não acabou, então estes valores são parciais.</p>
      )}
      {pending !== '0.00' && (
        <p className="rounded-lg border border-primaria p-4">
          <strong>Faltam {formatReais(pending)} sem classificação.</strong>{' '}
          <Link href={`/fiscal?ano=${year}`} className={linkClass}>
            Classificar receitas
          </Link>
        </p>
      )}
      <Totals
        items={{
          'Comércio e indústria': goods,
          'Prestação de serviços': service,
          'Receita bruta total': total,
        }}
      />
      <p>
        Na declaração, refeições e transporte entre cidades ou estados entram no campo de comércio e
        indústria. Ela também pergunta se você teve empregado. Confira tudo antes de enviar.
      </p>
      <a href={DECLARATION} className={`${linkClass} self-start`}>
        Abrir a declaração no gov.br
      </a>
    </section>
  );
}
