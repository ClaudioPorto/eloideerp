import { CircleHelp, FileText, Landmark, ListChecks, SearchX, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { Columns } from '../../../../../components/columns';
import { DataTable, type Row } from '../../../../../components/data-table';
import { Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { SideList } from '../../../../../components/side-list';
import { Stats } from '../../../../../components/stats';
import { Tip } from '../../../../../components/tip';
import { Toolbar } from '../../../../../components/toolbar';
import { optionClass, secondaryButtonClass } from '../../../../../components/ui';
import { formatDate, formatMonth, isMonth, todayInBrazil } from '../../../../../lib/dates';
import { formatReais, toCents } from '../../../../../lib/money';
import {
  type Account,
  type BankLine,
  type BankReview,
  type Company,
  getAccounts,
  getBankReview,
  getCards,
  getCategories,
  getContacts,
} from '../../../../../lib/session';
import { requireWorkspace } from '../../../../../lib/workspace';
import { Note } from '../labels';
import { MonthNav } from '../month-nav';
import { ImportStatement } from './import-statement';
import { ConfirmSuggestions, DeleteStatement, LineActions, type LineOptions } from './line-actions';

export const metadata: Metadata = { title: 'Conferir com o banco' };

const PATH = '/financeiro/extrato';

export default async function StatementPage({ searchParams }: PageProps<'/financeiro/extrato'>) {
  await requireWorkspace();
  const { conta, mes } = await searchParams;
  return (
    <>
      <PageHeader
        icon={ListChecks}
        title="Conferir com o banco"
        parent={{ href: '/financeiro', label: 'Financeiro' }}
      >
        Importe o extrato e veja se tudo o que passou pelo banco está registrado aqui. O que faltar,
        você registra na hora.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => (
          <Statement
            key={company.id}
            company={company}
            wanted={conta}
            month={isMonth(mes) ? mes : undefined}
          />
        )}
      </Area>
    </>
  );
}

interface StatementProps {
  company: Company;
  /** Conta pedida no endereço. */
  wanted: string | string[] | undefined;
  month: string | undefined;
}

async function Statement({ company, wanted, month }: StatementProps) {
  const active = (await getAccounts(company.id)).filter(({ archived }) => !archived);
  // O dinheiro do caixa não tem extrato.
  const banks = active.filter(({ kind }) => kind !== 'CASH');
  const account = banks.find(({ id }) => id === wanted) ?? banks[0];
  if (!account) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl bg-areia p-6">
        <p>Primeiro, cadastre a conta do banco, com o saldo do dia em que quer começar.</p>
        <Link href="/financeiro/cadastros" className={secondaryButtonClass}>
          Cadastrar banco
        </Link>
      </div>
    );
  }
  const [review, categories, contacts, cards] = await Promise.all([
    getBankReview(company.id, account.id, month),
    getCategories(company.id),
    getContacts(company.id),
    getCards(company.id),
  ]);
  if (!review) return null;
  const { lines, statements, pendingCount } = review;
  const options: LineOptions = {
    companyId: company.id,
    otherAccounts: active.filter(({ id }) => id !== account.id),
    categories: categories.filter(({ archived }) => !archived),
    contacts: contacts.filter(({ archived }) => !archived),
    hasCards: cards.some(({ archived }) => !archived),
  };
  const suggested = lines.filter(({ suggestedId }) => suggestedId);
  const query = { conta: account.id };
  const byMonth = new URLSearchParams({ ...query, mes: todayInBrazil().slice(0, 7) });
  return (
    <Columns layout="list" aside={<Side companyId={company.id} review={review} />}>
      {banks.length > 1 && <AccountNav accounts={banks} current={account.id} />}
      <Toolbar title={month ? `${account.name}, ${formatMonth(month)}` : account.name}>
        {month && <MonthNav path={PATH} month={month} query={query} />}
        {statements.length > 0 && (
          <Link
            href={`${PATH}?${month ? new URLSearchParams(query) : byMonth}`}
            className={secondaryButtonClass}
          >
            {month ? 'Ver só o que falta' : 'Ver por mês'}
          </Link>
        )}
        {suggested.length > 1 && <ConfirmSuggestions companyId={company.id} lines={suggested} />}
        <ImportStatement companyId={company.id} accounts={banks} accountId={account.id} />
      </Toolbar>
      {statements.length > 0 && <Summary review={review} />}
      <DataTable
        key={`${account.id} ${month}`}
        label="Movimentos do banco"
        searchLabel="Buscar por descrição ou valor"
        title="description"
        columns={[
          { key: 'date', label: 'Data', sorts: true },
          { key: 'description', label: 'No banco', sorts: true },
          { key: 'amount', label: 'Valor', sorts: true, numeric: true },
          { key: 'record', label: 'No EloideERP' },
        ]}
        filters={[
          {
            key: 'direction',
            label: 'Tipo',
            all: 'Todos',
            options: { in: 'Entrou', out: 'Saiu' },
          },
          month
            ? { key: 'status', label: 'Situação', all: 'Todas', options: SITUATIONS }
            : { key: 'found', label: 'No EloideERP', all: 'Todos', options: FOUND },
        ]}
        empty={
          statements.length === 0
            ? 'Nenhum extrato importado nesta conta. Baixe o do seu banco, em OFX ou CSV, e importe aqui.'
            : month
              ? 'Nenhum movimento do banco neste mês.'
              : pendingCount === 0 && 'Tudo conferido. Importe o próximo extrato quando quiser.'
        }
        rows={lines.map((line) => lineRow(options, line))}
      />
    </Columns>
  );
}

const AccountNav = ({ accounts, current }: { accounts: Account[]; current: string }) => (
  <nav aria-label="Contas" className="flex flex-wrap gap-2">
    {accounts.map(({ id, name }) => (
      <Link
        key={id}
        href={`${PATH}?conta=${id}`}
        aria-current={id === current ? 'page' : undefined}
        className={optionClass}
      >
        {name}
      </Link>
    ))}
  </nav>
);

function Summary({ review: { pendingCount, missing, balance } }: { review: BankReview }) {
  const isEqual = balance && toCents(balance.difference) === 0n;
  return (
    <Stats
      items={[
        {
          label: 'Falta conferir',
          value: String(pendingCount),
          note: pendingCount === 0 ? 'Tudo conferido' : 'Movimentos do banco',
          icon: ListChecks,
          tone: pendingCount === 0 ? 'success' : 'warning',
        },
        {
          label: 'Só no EloideERP',
          value: String(missing.length),
          note: missing.length === 0 ? 'Nada sobrando' : 'Não apareceram no banco',
          icon: SearchX,
          tone: missing.length === 0 ? 'success' : 'warning',
        },
        ...(balance
          ? [
              {
                label: 'Saldo no banco',
                value: formatReais(balance.bank),
                note: `Em ${formatDate(balance.date)}`,
                icon: Landmark,
                tone: 'neutral' as const,
              },
              {
                label: 'Saldo no EloideERP',
                value: formatReais(balance.recorded),
                note: isEqual
                  ? 'Igual ao do banco'
                  : `Diferença de ${formatReais(balance.difference.replace('-', ''))}`,
                icon: Wallet,
                tone: isEqual ? ('success' as const) : ('warning' as const),
              },
            ]
          : []),
      ]}
    />
  );
}

const MAX_MISSING = 8;

function Side({ companyId, review }: { companyId: string; review: BankReview }) {
  const { statements, missing, pendingCount, balance } = review;
  const differs = balance && toCents(balance.difference) !== 0n;
  return (
    <>
      {missing.length > 0 && (
        <SideList
          icon={CircleHelp}
          title="Está aqui, mas não no banco"
          empty=""
          items={[
            ...missing.slice(0, MAX_MISSING).map(({ id, date, amount, description }) => ({
              id,
              content: (
                <div className="wrap-anywhere">
                  <p className="text-sm">
                    {formatDate(date)}: {description}
                  </p>
                  <p className="font-semibold">{formatReais(amount)}</p>
                </div>
              ),
            })),
            ...(missing.length > MAX_MISSING
              ? [{ id: 'mais', content: `E mais ${missing.length - MAX_MISSING}.` }]
              : []),
          ]}
        />
      )}
      <SideList
        icon={FileText}
        title="Extratos importados"
        empty="Nenhum ainda."
        items={statements.map(({ id, startDate, endDate, lineCount }) => {
          const period = `de ${formatDate(startDate)} a ${formatDate(endDate)}`;
          return {
            id,
            content: (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="first-letter:uppercase">{period}</p>
                  <p className="text-sm">
                    {lineCount === 0
                      ? 'Nenhum movimento novo'
                      : `${lineCount} ${lineCount === 1 ? 'movimento' : 'movimentos'}`}
                  </p>
                </div>
                <DeleteStatement companyId={companyId} id={id} period={period} />
              </div>
            ),
          };
        })}
      />
      <Tip>
        {differs && pendingCount === 0
          ? 'O saldo ainda está diferente? Veja o que está aqui e não no banco: pode ter sido registrado duas vezes ou na conta errada. Confira também o saldo inicial da conta.'
          : 'Pode importar o mesmo mês mais de uma vez: o que já está aqui não se repete.'}
      </Tip>
    </>
  );
}

const SITUATIONS = { PENDING: 'Falta conferir', MATCHED: 'Conferido', IGNORED: 'Não registrado' };
const FOUND = { found: 'Já parece registrado', title: 'Conta em aberto', none: 'Não encontrado' };

function lineRow(options: LineOptions, line: BankLine): Row {
  const { id, date, amount, description, status, records, titles, suggestedId } = line;
  const record = line.record ?? records.find((item) => item.id === suggestedId);
  const title = titles[0];
  const found = record ? 'found' : title ? 'title' : 'none';
  return {
    id,
    search: `${description} ${formatReais(amount)} ${record?.description ?? ''}`,
    sort: { date, description, amount: Number(amount) },
    filters: {
      direction: [amount.startsWith('-') ? 'out' : 'in'],
      status: [status],
      found: [found],
    },
    cells: {
      date: formatDate(date),
      description,
      amount: <span className="font-semibold">{formatReais(amount)}</span>,
      record:
        status === 'IGNORED' ? (
          <Chip dot tone="neutral">
            {SITUATIONS.IGNORED}
          </Chip>
        ) : record ? (
          <>
            <Chip dot tone={status === 'MATCHED' ? 'success' : 'warning'}>
              {status === 'MATCHED' ? SITUATIONS.MATCHED : 'Parece ser'}
            </Chip>
            <Note>{`${record.description}, ${formatDate(record.date)}`}</Note>
          </>
        ) : title ? (
          <>
            <Chip dot tone="warning">
              {FOUND.title}
            </Chip>
            <Note>{`${title.description}, vence em ${formatDate(title.date)}`}</Note>
          </>
        ) : (
          <Chip dot tone="action">
            {FOUND.none}
          </Chip>
        ),
    },
    actions: <LineActions options={options} line={line} />,
  };
}
