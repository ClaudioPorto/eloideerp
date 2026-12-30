import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.ts';
import type { AppointmentStatus, AuditAction } from '../../../generated/prisma/enums.ts';
import {
  DatabaseService,
  type TenantTransaction,
} from '../../../shared/database/database.service.ts';
import { retryOnDuplicate } from '../../../shared/database/errors.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { fromDbDate, toDbDate } from '../../../shared/time/civil-date.ts';
import { CompaniesService } from '../../enterprise/index.ts';
import { type CompanyTarget, ContactsService } from '../../financial/index.ts';
import { AuditService } from '../../platform/index.ts';
import { type ChangeOf, changesOf } from '../fields.ts';
import { fromMinutes, toMinutes } from './clock.ts';

export interface AppointmentData {
  /** Nulo se o compromisso não é com alguém cadastrado. */
  contactId: string | null;
  /** De quem é o horário. */
  collaboratorId: string | null;
  /** O que vai ser feito. */
  title: string;
  /** Dia e horário no relógio de quem marca: AAAA-MM-DD e HH:MM. */
  date: string;
  start: string;
  end: string;
  /** Quem vai atender, se não está no cadastro. Com `collaboratorId`, é nulo. */
  assignee: string | null;
  place: string | null;
  notes: string | null;
  status: AppointmentStatus;
  /** Valor do serviço, base da comissão. Não registra receita. */
  amount: Prisma.Decimal | null;
}

export type NewAppointment = AppointmentData & { id: string };

export type AppointmentChange = ChangeOf<AppointmentData>;

export interface Period {
  from: string;
  to: string;
}

const RELATED = {
  contact: { select: { id: true, name: true } },
  collaborator: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentInclude;

type WithRelated = Prisma.AppointmentGetPayload<{ include: typeof RELATED }>;

@Injectable()
export class AppointmentsService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CompaniesService) private readonly companies: CompaniesService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Do primeiro ao último dia, os dois incluídos, na ordem do relógio. Inclui os cancelados. */
  list(tenantId: string, companyId: string, { from, to }: Period) {
    return this.database.withTenant(tenantId, async (tx) => {
      await this.companies.requireCompany(tx, tenantId, companyId);
      const appointments = await tx.appointment.findMany({
        where: { tenantId, companyId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
        include: RELATED,
        orderBy: [{ date: 'asc' }, { startMinute: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      return appointments.map(toView);
    });
  }

  /**
   * Repetir o pedido com o mesmo `id` devolve o compromisso já gravado, mesmo com outros dados: ele
   * pode ter sido mudado entre um envio e outro.
   */
  create(target: CompanyTarget, { id, ...data }: NewAppointment) {
    const { tenantId, companyId, userId } = target;
    return retryOnDuplicate('Appointment', () =>
      this.database.withTenant(tenantId, async (tx) => {
        await this.companies.requireCompany(tx, tenantId, companyId);
        const existing = await tx.appointment.findUnique({
          where: { tenantId_id: { tenantId, id } },
          include: RELATED,
        });
        if (existing?.companyId === companyId) return toView(existing);
        if (existing) throw new ConflictException('Este identificador já foi usado.');
        requireOrder(data);
        await this.#requirePeople(tx, target, data);
        await tx.appointment.create({
          data: {
            ...toRow(data),
            ...{ tenantId, id, companyId, createdBy: userId },
            commissionRate: await this.#commissionRate(tx, tenantId, data),
          },
        });
        return this.#finish(tx, target, id, 'APPOINTMENT_CREATED');
      }),
    );
  }

  /**
   * Muda qualquer campo, inclusive a situação, em qualquer sentido: um toque errado se desfaz. Com a
   * comissão paga, a conta dela não muda.
   */
  change(target: CompanyTarget, id: string, change: AppointmentChange) {
    const { tenantId } = target;
    return this.database.withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM appointment
        WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid FOR UPDATE`;
      const appointment = await requireAppointment(tx, target, id);
      const current = toData(appointment);
      const changes = changesOf(current, change);
      if (Object.keys(changes).length === 0) return toView(appointment);
      const next = { ...current, ...changes };
      requireOrder(next);
      const affectsCommission = ['status', 'collaboratorId', 'amount'].some(
        (field) => field in changes,
      );
      if (affectsCommission && appointment.commissionPaymentId) {
        throw new ConflictException(
          'A comissão deste serviço já foi paga. Desfaça o pagamento em Colaboradores antes.',
        );
      }
      // Só quem foi trocado: o que já estava marcado aceita quem foi arquivado depois.
      await this.#requirePeople(tx, target, changes);
      await tx.appointment.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...toRow(next),
          ...(affectsCommission && {
            commissionRate: await this.#commissionRate(tx, tenantId, next, appointment),
          }),
        },
      });
      return this.#finish(tx, target, id, 'APPOINTMENT_CHANGED');
    });
  }

  /** Marcar um horário não diz se a pessoa compra ou vende: ela continua só nas listas em que está. */
  async #requirePeople(
    tx: TenantTransaction,
    { tenantId, companyId }: CompanyTarget,
    { contactId, collaboratorId }: Partial<AppointmentData>,
  ) {
    if (contactId) await this.contacts.requireActive(tx, tenantId, companyId, contactId);
    if (collaboratorId) {
      await this.contacts.requireActiveCollaborator(tx, tenantId, companyId, collaboratorId);
    }
  }

  /**
   * O percentual fica guardado no serviço quando ele é concluído: mudar o do colaborador depois não
   * muda o que ele já ganhou.
   */
  async #commissionRate(
    tx: TenantTransaction,
    tenantId: string,
    { status, collaboratorId }: AppointmentData,
    current?: WithRelated,
  ) {
    if (status !== 'DONE' || !collaboratorId) return null;
    const kept = current?.collaboratorId === collaboratorId ? current.commissionRate : null;
    return kept ?? this.contacts.commissionRate(tx, tenantId, collaboratorId);
  }

  async #finish(tx: TenantTransaction, target: CompanyTarget, id: string, action: AuditAction) {
    const { tenantId, userId } = target;
    await this.audit.record(tx, { tenantId, userId, action, subjectId: id });
    return toView(await requireAppointment(tx, target, id));
  }
}

function requireOrder({ start, end }: Pick<AppointmentData, 'start' | 'end'>) {
  if (toMinutes(end) <= toMinutes(start)) {
    throw new BadRequestException('O horário de término precisa ser depois do início.');
  }
}

async function requireAppointment(
  tx: TenantTransaction,
  { tenantId, companyId }: CompanyTarget,
  id: string,
) {
  const appointment = await tx.appointment.findFirst({
    where: { tenantId, companyId, id },
    include: RELATED,
  });
  if (!appointment) throw new NotFoundException('Agendamento não encontrado.');
  return appointment;
}

const toRow = ({ date, start, end, assignee, ...data }: AppointmentData) => ({
  ...data,
  assignee: data.collaboratorId ? null : assignee,
  date: toDbDate(date),
  startMinute: toMinutes(start),
  endMinute: toMinutes(end),
});

const toData = (appointment: WithRelated): AppointmentData => ({
  contactId: appointment.contactId,
  collaboratorId: appointment.collaboratorId,
  ...detailsOf(appointment),
});

function detailsOf(appointment: WithRelated) {
  const { title, date, startMinute, endMinute, assignee, place, notes, status, amount } =
    appointment;
  return {
    title,
    date: fromDbDate(date),
    start: fromMinutes(startMinute),
    end: fromMinutes(endMinute),
    ...{ assignee, place, notes, status, amount },
  };
}

const toView = (appointment: WithRelated) => ({
  id: appointment.id,
  contact: appointment.contact,
  collaborator: appointment.collaborator,
  ...detailsOf(appointment),
  amount: appointment.amount && moneyToJson(appointment.amount),
  commissionPaid: appointment.commissionPaymentId !== null,
});
