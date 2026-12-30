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
import { addDays, timeInBrazil, todayInBrazil } from '../../../../lib/dates';
import { type Company, getAppointments, getProfessionals } from '../../../../lib/session';
import { requireWorkspace } from '../../../../lib/workspace';
import { AddProfessional, ProfessionalActions } from './professional-forms';

export const metadata: Metadata = { title: 'Profissionais' };

export default async function ProfessionalsPage() {
  await requireWorkspace();
  return (
    <>
      <PageHeader icon={IdCard} title="Profissionais" parent={{ label: 'Cadastros' }}>
        Quem atende na sua empresa. Cada pessoa tem a sua própria agenda.
      </PageHeader>
      <Area capability="FINANCIAL" feature="APPOINTMENTS">
        {(company) => <Professionals key={company.id} company={company} />}
      </Area>
    </>
  );
}

async function Professionals({ company }: { company: Company }) {
  const today = todayInBrazil();
  const [professionals, around] = await Promise.all([
    getProfessionals(company.id),
    getAppointments(company.id, addDays(today, -AGENDA_DAYS), addDays(today, AGENDA_DAYS)),
  ]);
  const next = upcoming(around, today, timeInBrazil());
  return (
    <>
      <p>
        <Link href={dayPath(today)} className={linkClass}>
          Ver o dia de hoje por profissional
        </Link>
      </p>
      <DataTable
        label="Profissionais"
        searchLabel="Buscar por nome ou pelo que faz"
        title="name"
        columns={[
          { key: 'name', label: 'Nome', sorts: true },
          { key: 'specialty', label: 'O que faz', sorts: true },
          { key: 'next', label: 'Próximos 30 dias', sorts: true, numeric: true },
          { key: 'done', label: 'Atendidos em 30 dias', sorts: true, numeric: true },
          { key: 'agenda', label: 'Agenda' },
          { key: 'status', label: 'Status' },
        ]}
        filters={[STATUS_FILTER]}
        action={<AddProfessional companyId={company.id} />}
        empty="Nenhum profissional cadastrado ainda. Só o nome é obrigatório."
        rows={professionals.map((professional) => {
          const { id, name, specialty, archived } = professional;
          const isTheirs = (item: (typeof around)[number]) => item.professional?.id === id;
          const marked = next.filter(isTheirs).length;
          const done = around.filter((item) => isTheirs(item) && item.status === 'DONE').length;
          return {
            id,
            search: [name, specialty].join(' '),
            sort: { name, specialty, next: marked, done },
            filters: { status: statusOf(professional) },
            cells: {
              name,
              specialty,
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
            actions: <ProfessionalActions companyId={company.id} professional={professional} />,
          };
        })}
      />
    </>
  );
}
