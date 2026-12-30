import { CircleCheck, Clock, HandCoins, MessageCircle, Truck, Users } from 'lucide-react';
import Link from 'next/link';
import { Area } from '../../../../../components/area';
import { DataTable } from '../../../../../components/data-table';
import { periodFilter, STATUS_FILTER, statusOf } from '../../../../../components/filters';
import { ActiveChip, Chip } from '../../../../../components/icon-tile';
import { PageHeader } from '../../../../../components/page-header';
import { Stats } from '../../../../../components/stats';
import { linkClass } from '../../../../../components/ui';
import { formatDate, todayInBrazil } from '../../../../../lib/dates';
import { formatDocument, formatPhone } from '../../../../../lib/document';
import { formatReais, sumAmounts } from '../../../../../lib/money';
import { openAmounts } from '../../../../../lib/open-amounts';
import { type Company, type Contact, getContacts, getTitles } from '../../../../../lib/session';
import { codesOf, periodsOf, shareOf } from '../../../../../lib/table';
import { requireWorkspace } from '../../../../../lib/workspace';
import { AddContact, ContactActions } from './contact-forms';

type TradeRole = 'customer' | 'supplier';

const TEXTS = {
  customer: {
    title: 'Clientes',
    icon: Users,
    about: 'Quem compra de você. Escolha o nome ao fazer um orçamento ou registrar uma entrada.',
    total: 'Total de clientes',
    empty: 'Nenhum cliente cadastrado ainda. Só o nome é obrigatório.',
  },
  supplier: {
    title: 'Fornecedores',
    icon: Truck,
    about: 'De quem você compra. Escolha o nome ao pedir uma compra ou registrar uma saída.',
    total: 'Total de fornecedores',
    empty: 'Nenhum fornecedor cadastrado ainda. Só o nome é obrigatório.',
  },
} as const;

/** CPF é de pessoa, e CNPJ, de empresa. */
const KINDS = { pessoa: 'Pessoa física', empresa: 'Empresa', nenhum: 'Sem documento' };
const kindOf = ({ document }: Contact) =>
  !document ? 'nenhum' : document.length === 11 ? 'pessoa' : 'empresa';

/** Clientes e fornecedores são o mesmo cadastro, em duas listas. Colaboradores têm outra tela. */
export async function ContactsScreen({ role }: { role: TradeRole }) {
  await requireWorkspace();
  const { title, icon, about } = TEXTS[role];
  return (
    <>
      <PageHeader icon={icon} title={title} parent={{ label: 'Cadastros' }}>
        {about}
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Contacts key={company.id} company={company} role={role} />}
      </Area>
    </>
  );
}

async function Contacts({ company, role }: { company: Company; role: TradeRole }) {
  const [all, open] = await Promise.all([getContacts(company.id), getTitles(company.id)]);
  const texts = TEXTS[role];
  const amounts = openAmounts(open?.titles ?? []);
  const codes = codesOf(all);
  const today = todayInBrazil();
  const isCustomer = role === 'customer';
  const contacts = all.filter((contact) => (isCustomer ? contact.isCustomer : contact.isSupplier));
  const active = contacts.filter(({ archived }) => !archived).length;
  const owedBy = ({ id }: Contact) => {
    const amount = amounts.get(id)?.[isCustomer ? 'receivable' : 'payable'] ?? '0.00';
    return Number(amount) > 0 ? amount : null;
  };
  const owed = isCustomer ? 'Falta receber' : 'Falta pagar';
  return (
    <>
      <Stats
        items={[
          {
            label: texts.total,
            value: String(contacts.length),
            icon: texts.icon,
            tone: 'neutral',
          },
          {
            label: 'Ativos',
            value: String(active),
            share: shareOf(active, contacts.length),
            icon: CircleCheck,
            tone: 'success',
          },
          {
            label: 'Inativos',
            value: String(contacts.length - active),
            share: shareOf(contacts.length - active, contacts.length),
            icon: Clock,
            tone: 'warning',
          },
          {
            label: owed,
            value: formatReais(sumAmounts(contacts.flatMap((contact) => owedBy(contact) ?? []))),
            icon: HandCoins,
            tone: 'action',
          },
        ]}
      />
      <DataTable
        label={texts.title}
        searchLabel="Buscar por nome, CPF, CNPJ, e-mail ou telefone"
        title="name"
        columns={[
          { key: 'code', label: 'Código', sorts: true },
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'document', label: 'CPF ou CNPJ' },
          { key: 'phone', label: 'Telefone' },
          { key: 'email', label: 'E-mail', wide: true },
          { key: 'kind', label: 'Categoria', wide: true },
          { key: 'owed', label: owed, sorts: true, numeric: true },
          { key: 'status', label: 'Status' },
          { key: 'createdAt', label: 'Cadastro', sorts: true, wide: true },
        ]}
        filters={[
          STATUS_FILTER,
          { key: 'kind', label: 'Categoria', all: 'Todas', options: KINDS },
          periodFilter('Cadastro'),
        ]}
        action={<AddContact companyId={company.id} role={role} />}
        empty={texts.empty}
        rows={contacts.map((contact) => {
          const { id, name, document, email, phone, archived } = contact;
          const code = codes.get(id)!;
          const createdOn = todayInBrazil(new Date(contact.createdAt));
          const amount = owedBy(contact);
          return {
            id,
            search: [
              code,
              name,
              email,
              ...(document ? [document, formatDocument(document)] : []),
              ...(phone ? [phone, formatPhone(phone)] : []),
            ].join(' '),
            sort: { code, name, owed: Number(amount ?? 0), createdAt: contact.createdAt },
            filters: {
              status: statusOf(contact),
              kind: [kindOf(contact)],
              periodo: periodsOf(createdOn, today),
            },
            cells: {
              code: <Chip tone="neutral">{code}</Chip>,
              name,
              document: document && (
                <span className="whitespace-nowrap">{formatDocument(document)}</span>
              ),
              phone: phone && <Phone name={name} phone={phone} />,
              email: email && (
                <span className="wrap-anywhere @6xl:inline-block @6xl:min-w-40">{email}</span>
              ),
              kind: <Chip tone="neutral">{KINDS[kindOf(contact)]}</Chip>,
              owed: amount && (
                <Link
                  href={`/financeiro/titulos?cadastro=${id}`}
                  aria-label={`${formatReais(amount)}, ver em aberto de ${name}`}
                  className={`${linkClass} inline-block py-1.5`}
                >
                  {formatReais(amount)}
                </Link>
              ),
              status: <ActiveChip archived={archived} />,
              createdAt: formatDate(createdOn),
            },
            actions: <ContactActions companyId={company.id} contact={contact} />,
          };
        })}
      />
    </>
  );
}

/** O celular abre uma conversa no WhatsApp. O fixo é só texto. */
export function Phone({ name, phone }: { name: string; phone: string }) {
  const text = <span className="whitespace-nowrap">{formatPhone(phone)}</span>;
  if (phone.length !== 11) return text;
  return (
    <a
      href={`https://wa.me/55${phone}`}
      target="_blank"
      rel="noreferrer"
      aria-label={`${formatPhone(phone)}, conversar com ${name} no WhatsApp`}
      title="Conversar no WhatsApp"
      className="inline-flex items-center gap-1.5 py-1.5 hover:underline"
    >
      <MessageCircle aria-hidden="true" className="size-4 shrink-0 text-sucesso" />
      {text}
    </a>
  );
}
