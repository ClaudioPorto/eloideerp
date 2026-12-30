import { IdCard } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Area } from '../../../../components/area';
import { DataTable } from '../../../../components/data-table';
import { STATUS_FILTER, statusOf } from '../../../../components/filters';
import { ActiveChip } from '../../../../components/icon-tile';
import { PageHeader } from '../../../../components/page-header';
import { linkClass } from '../../../../components/ui';
import { AGENDA_DAYS, agendaPath, dayPath, upcoming } from '../../../../lib/agenda';
import { describeBond } from '../../../../lib/collaborators';
import { addDays, timeInBrazil, todayInBrazil } from '../../../../lib/dates';
import { formatDocument, formatPhone } from '../../../../lib/document';
import { isEnabled } from '../../../../lib/features';
import { type Company, getAppointments, getCollaborators } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddContact, ContactActions } from '../financeiro/clientes/contact-forms';
import { Phone } from '../financeiro/clientes/contacts-screen';

export const metadata: Metadata = { title: 'Colaboradores' };

export default async function CollaboratorsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={IdCard} title="Colaboradores" parent={{ label: 'Cadastros' }}>
        Quem trabalha na sua empresa. Não precisa de senha nem ganha acesso ao sistema.
      </PageHeader>
      <Area capability="FINANCIAL">
        {(company) => <Collaborators key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Collaborators({ company }: { company: Company }) {
  const today = todayInBrazil();
  const hasAgenda = isEnabled(company, 'APPOINTMENTS');
  const [collaborators, around] = await Promise.all([
    getCollaborators(company.id),
    hasAgenda
      ? getAppointments(company.id, addDays(today, -AGENDA_DAYS), addDays(today, AGENDA_DAYS))
      : [],
  ]);
  const next = upcoming(around, today, timeInBrazil());
  return (
    <>
      {hasAgenda && (
        <p>
          <Link href={dayPath(today)} className={linkClass}>
            Ver o dia de hoje por colaborador
          </Link>
        </p>
      )}
      <DataTable
        label="Colaboradores"
        searchLabel="Buscar por nome, pelo que faz, CPF, CNPJ, e-mail ou telefone"
        title="name"
        columns={[
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'specialty', label: 'O que faz', sorts: true },
          { key: 'bond', label: 'Vínculo', sorts: true },
          { key: 'phone', label: 'Telefone' },
          ...(hasAgenda
            ? [
                { key: 'next', label: 'Próximos 30 dias', sorts: true, numeric: true },
                { key: 'done', label: 'Atendidos em 30 dias', sorts: true, numeric: true },
                { key: 'agenda', label: 'Agenda' },
              ]
            : [
                { key: 'document', label: 'CPF ou CNPJ' },
                { key: 'email', label: 'E-mail', wide: true },
              ]),
          { key: 'status', label: 'Status' },
        ]}
        filters={[STATUS_FILTER]}
        action={<AddContact companyId={company.id} role="collaborator" />}
        empty="Nenhum colaborador cadastrado ainda. Só o nome é obrigatório."
        rows={collaborators.map((collaborator) => {
          const { id, name, specialty, document, email, phone, archived } = collaborator;
          const bond = describeBond(collaborator);
          const isTheirs = (item: (typeof around)[number]) => item.collaborator?.id === id;
          const marked = next.filter(isTheirs).length;
          const done = around.filter((item) => isTheirs(item) && item.status === 'DONE').length;
          return {
            id,
            search: [
              ...[name, specialty, bond, email],
              ...(document ? [document, formatDocument(document)] : []),
              ...(phone ? [phone, formatPhone(phone)] : []),
            ].join(' '),
            sort: { name, specialty, bond, next: marked, done },
            filters: { status: statusOf(collaborator) },
            cells: {
              name: (
                <Link href={`/colaboradores/${id}`} className={`${linkClass} inline-block py-1.5`}>
                  {name}
                </Link>
              ),
              specialty,
              bond,
              phone: phone && <Phone name={name} phone={phone} />,
              document: document && (
                <span className="whitespace-nowrap">{formatDocument(document)}</span>
              ),
              email: email && <span className="wrap-anywhere">{email}</span>,
              next: String(marked),
              done: String(done),
              agenda: (
                <Link
                  href={agendaPath(today, id)}
                  aria-label={`Ver agenda de ${name}`}
                  className={`${linkClass} inline-block py-1.5`}
                >
                  Ver agenda
                </Link>
              ),
              status: <ActiveChip archived={archived} />,
            },
            actions: <ContactActions companyId={company.id} contact={collaborator} />,
          };
        })}
      />
    </>
  );
}
