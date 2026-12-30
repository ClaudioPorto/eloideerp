import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '../../../../components/page-header';
import { SearchForm } from '../../../../components/search-form';
import { cardClass, cardTitleClass, linkClass } from '../../../../components/ui';
import { addDays, todayInBrazil } from '../../../../lib/dates';
import { isEnabled } from '../../../../lib/features';
import { MIN_QUERY, type ResultGroup, searchData, searchScreens } from '../../../../lib/search';
import {
  type Company,
  getAgreements,
  getAppointments,
  getCollaborators,
  getContacts,
  getProducts,
  getPurchaseOrders,
  getQuotes,
  getVehicles,
  searchMovements,
} from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';

export const metadata: Metadata = { title: 'Busca' };

/** Quantos aparecem de cada tipo. */
const MAX_RESULTS = 8;

const MAX_QUERY = 100;

/** Quantos dias da agenda a busca olha, para trás e para a frente. */
const AGENDA_REACH = 180;

export default async function SearchPage({ searchParams }: PageProps<'/busca'>) {
  const { companies, isOwner, capabilities, features } = await requireWorkspace();
  const { q } = await searchParams;
  const query = (typeof q === 'string' ? q : '').trim().slice(0, MAX_QUERY);
  const canSearch = query.length >= MIN_QUERY;
  const found =
    canSearch && isOwner && capabilities.includes('FINANCIAL')
      ? await Promise.all(companies.map((company) => searchCompany(company, query)))
      : [];
  const groups = canSearch
    ? [searchScreens({ isOwner, capabilities, features }, query), ...found.flat()].filter(
        ({ results }) => results.length > 0,
      )
    : [];
  return (
    <>
      <PageHeader icon={Search} title="Busca">
        Procure por nome, documento, telefone, produto, número de orçamento, descrição ou valor.
      </PageHeader>
      <SearchForm query={query} className="w-full max-w-xl" />
      <p role="status">
        {!canSearch
          ? 'Digite pelo menos duas letras.'
          : groups.length === 0
            ? `Nada encontrado para “${query}”.`
            : `Resultados para “${query}”:`}
      </p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {groups.map((group) => (
          <Results key={group.title} group={group} />
        ))}
      </div>
    </>
  );
}

async function searchCompany(company: Company, query: string): Promise<ResultGroup[]> {
  const { id } = company;
  const today = todayInBrazil();
  const [
    contacts,
    collaborators,
    products,
    vehicles,
    orders,
    movements,
    appointments,
    agreements,
    ...quotes
  ] = await Promise.all([
    getContacts(id),
    getCollaborators(id),
    getProducts(id),
    isEnabled(company, 'VEHICLES') ? getVehicles(id) : [],
    isEnabled(company, 'STOCK') ? getPurchaseOrders(id) : [],
    searchMovements(id, query),
    isEnabled(company, 'APPOINTMENTS')
      ? getAppointments(id, addDays(today, -AGENDA_REACH), addDays(today, AGENDA_REACH))
      : [],
    getAgreements(id),
    getQuotes(id, 'OPEN'),
    getQuotes(id, 'APPROVED'),
    getQuotes(id, 'DECLINED'),
  ]);
  return searchData(
    {
      contacts,
      collaborators,
      products,
      vehicles,
      orders,
      movements,
      appointments,
      agreements,
      quotes: quotes.flat().sort((a, b) => b.number - a.number),
    },
    query,
  );
}

function Results({ group: { title, results, list } }: { group: ResultGroup }) {
  const more = results.length - MAX_RESULTS;
  return (
    <section aria-label={title} className={`${cardClass} flex flex-col gap-2 wrap-anywhere`}>
      <h2 className={cardTitleClass}>{title}</h2>
      <ul className="flex flex-col divide-y divide-areia">
        {results.slice(0, MAX_RESULTS).map(({ id, title, detail, href }) => (
          <li key={id} className="py-2">
            <Link href={href} className={`${linkClass} inline-flex min-h-8 items-center`}>
              {title}
            </Link>
            {detail && <p className="text-sm">{detail}</p>}
          </li>
        ))}
      </ul>
      {more > 0 &&
        (list ? (
          <Link href={list} className={`${linkClass} inline-flex min-h-11 items-center self-start`}>
            Ver todos os {results.length}
          </Link>
        ) : (
          <p className="text-sm">Há outros. Digite mais palavras para achar o que procura.</p>
        ))}
    </section>
  );
}
