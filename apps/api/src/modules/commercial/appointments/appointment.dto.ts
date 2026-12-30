import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { AppointmentStatus } from '../../../generated/prisma/enums.ts';
import { lineSchema, optionalLineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { daysBetween } from '../../../shared/time/civil-date.ts';
import { dateSchema, MAX_NOTES, notesSchema } from '../fields.ts';
import type { AppointmentChange, NewAppointment, Period } from './appointments.service.ts';

const MAX_TITLE = 140;
const MAX_ASSIGNEE = 60;
const MAX_PLACE = 200;
const MAX_DAYS = 366;

const time = (message: string) => z.string(message).regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);

const AMOUNT_MESSAGE = 'Informe o valor do serviço em reais, maior que zero, ou deixe em branco.';

const fields = {
  contactId: z.uuid('Escolha o cliente.').toLowerCase().nullable(),
  collaboratorId: z.uuid('Escolha quem vai atender.').toLowerCase().nullable(),
  title: lineSchema(MAX_TITLE, `Diga o que vai ser feito, com até ${MAX_TITLE} caracteres.`),
  date: dateSchema('Informe o dia.'),
  start: time('Informe a que horas começa.'),
  end: time('Informe a que horas termina.'),
  assignee: optionalLineSchema(
    MAX_ASSIGNEE,
    `Informe quem vai atender, com até ${MAX_ASSIGNEE} caracteres.`,
  ),
  place: optionalLineSchema(MAX_PLACE, `Informe o local, com até ${MAX_PLACE} caracteres.`),
  notes: notesSchema,
  status: z.enum(AppointmentStatus, 'Situação inválida.'),
  amount: moneySchema(AMOUNT_MESSAGE)
    .refine((amount) => amount.gt(0), AMOUNT_MESSAGE)
    .nullable(),
};

export const newAppointmentSchema: z.ZodType<NewAppointment> = z.object(
  {
    ...fields,
    id: z.uuid('Identificador inválido.'),
    contactId: fields.contactId.default(null),
    collaboratorId: fields.collaboratorId.default(null),
    assignee: fields.assignee.default(null),
    place: fields.place.default(null),
    notes: fields.notes.default(null),
    status: fields.status.default('PENDING'),
    amount: fields.amount.default(null),
  },
  'Dados inválidos.',
);

export const appointmentChangeSchema: z.ZodType<AppointmentChange> = z
  .object(fields, 'Dados inválidos.')
  .partial();

const PERIOD_MESSAGE = `Informe o primeiro e o último dia, com até ${MAX_DAYS} dias entre eles.`;

export const periodSchema: z.ZodType<Period> = z
  .object({ from: dateSchema(PERIOD_MESSAGE), to: dateSchema(PERIOD_MESSAGE) }, PERIOD_MESSAGE)
  .refine(({ from, to }) => {
    const days = daysBetween(from, to);
    return days >= 0 && days <= MAX_DAYS;
  }, PERIOD_MESSAGE);

const AMOUNT = {
  type: String,
  nullable: true,
  example: '80.00',
  description: 'Valor do serviço, base da comissão. Não registra receita no Financeiro',
} as const;

const TIME = { example: '09:30', description: 'HH:MM, no relógio de quem marca' } as const;

export class AppointmentChangeRequest {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, required: false })
  contactId?: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Colaborador do cadastro. Apaga o nome escrito em `assignee`',
  })
  collaboratorId?: string | null;

  @ApiProperty({ maxLength: MAX_TITLE, required: false, description: 'O que vai ser feito' })
  title?: string;

  @ApiProperty({ format: 'date', required: false })
  date?: string;

  @ApiProperty({ ...TIME, required: false })
  start?: string;

  @ApiProperty({ ...TIME, required: false })
  end?: string;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    maxLength: MAX_ASSIGNEE,
    description: 'Quem vai atender, se não está no cadastro de colaboradores',
  })
  assignee?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_PLACE })
  place?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;

  @ApiProperty({ enum: AppointmentStatus, required: false })
  status?: AppointmentStatus;

  @ApiProperty({ ...AMOUNT, required: false })
  amount?: string | null;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewAppointmentRequest extends AppointmentChangeRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ maxLength: MAX_TITLE, description: 'O que vai ser feito' })
  declare title: string;

  @ApiProperty({ format: 'date' })
  declare date: string;

  @ApiProperty(TIME)
  declare start: string;

  @ApiProperty(TIME)
  declare end: string;
}

class AppointmentPerson {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class AppointmentResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: AppointmentPerson, nullable: true })
  contact!: AppointmentPerson | null;

  @ApiProperty({ type: AppointmentPerson, nullable: true })
  collaborator!: AppointmentPerson | null;

  @ApiProperty()
  title!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty(TIME)
  start!: string;

  @ApiProperty(TIME)
  end!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Nulo se há `collaborator`' })
  assignee!: string | null;

  @ApiProperty({ type: String, nullable: true })
  place!: string | null;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ enum: AppointmentStatus })
  status!: AppointmentStatus;

  @ApiProperty(AMOUNT)
  amount!: string | null;

  @ApiProperty({ description: 'A comissão já foi paga: situação, valor e colaborador não mudam' })
  commissionPaid!: boolean;
}
