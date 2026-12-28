import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import {
  AgreementBilling,
  AgreementKind,
  AgreementParty,
} from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { dateSchema, MAX_NOTES, notesSchema } from '../fields.ts';
import type { AgreementChange, NewAgreement } from './agreements.service.ts';

const MAX_DESCRIPTION = 140;

const fields = {
  party: z.enum(AgreementParty, 'Diga se o contrato é com um cliente ou com um fornecedor.'),
  contactId: z.uuid('Escolha com quem é o contrato.').toLowerCase(),
  kind: z.enum(AgreementKind, 'Escolha o tipo.'),
  description: lineSchema(
    MAX_DESCRIPTION,
    `Diga o que foi combinado, com até ${MAX_DESCRIPTION} caracteres.`,
  ),
  startDate: dateSchema('Informe o dia em que começa.'),
  endDate: dateSchema('Informe o dia em que termina, ou deixe em branco.').nullable(),
  warrantyUntil: dateSchema('Informe até quando vai a garantia, ou deixe em branco.').nullable(),
  amount: positiveOrZeroMoneySchema(
    'Informe o valor em reais, com até duas casas decimais, ou deixe em branco.',
  ).nullable(),
  billing: z.enum(AgreementBilling, 'Diga se o valor é total ou por mês.').nullable(),
  notes: notesSchema,
};

export const newAgreementSchema: z.ZodType<NewAgreement> = z.object(
  {
    ...fields,
    id: z.uuid('Identificador inválido.'),
    endDate: fields.endDate.default(null),
    warrantyUntil: fields.warrantyUntil.default(null),
    amount: fields.amount.default(null),
    billing: fields.billing.default(null),
    notes: fields.notes.default(null),
  },
  'Dados inválidos.',
);

export const agreementChangeSchema: z.ZodType<AgreementChange> = z
  .object({ ...fields, ended: z.boolean('Informe se está encerrado.') }, 'Dados inválidos.')
  .partial();

export class AgreementChangeRequest {
  @ApiProperty({ enum: AgreementParty, required: false })
  party?: AgreementParty;

  @ApiProperty({ format: 'uuid', required: false, description: 'Cliente ou fornecedor' })
  contactId?: string;

  @ApiProperty({ enum: AgreementKind, required: false })
  kind?: AgreementKind;

  @ApiProperty({ maxLength: MAX_DESCRIPTION, required: false, description: 'O que foi combinado' })
  description?: string;

  @ApiProperty({ format: 'date', required: false })
  startDate?: string;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    required: false,
    description: 'Último dia. Nulo se não tem prazo, e sempre nulo na garantia',
  })
  endDate?: string | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    required: false,
    description: 'Último dia da garantia. Obrigatório no tipo WARRANTY',
  })
  warrantyUntil?: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    example: '250.00',
    description: 'Só informado: não cria nada no Financeiro',
  })
  amount?: string | null;

  @ApiProperty({
    enum: AgreementBilling,
    nullable: true,
    required: false,
    description: 'Se o valor é total ou por mês',
  })
  billing?: AgreementBilling | null;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;

  @ApiProperty({ required: false, description: 'Verdadeiro encerra, e falso reabre' })
  ended?: boolean;
}

class AgreementContact {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class AgreementTerms {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: AgreementParty })
  party!: AgreementParty;

  @ApiProperty({ enum: AgreementKind })
  kind!: AgreementKind;

  @ApiProperty({ maxLength: MAX_DESCRIPTION })
  description!: string;

  @ApiProperty({ format: 'date' })
  startDate!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewAgreementRequest extends AgreementTerms {
  @ApiProperty({ format: 'uuid', description: 'Cliente ou fornecedor' })
  contactId!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true, required: false })
  endDate?: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, required: false })
  warrantyUntil?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false, example: '250.00' })
  amount?: string | null;

  @ApiProperty({ enum: AgreementBilling, nullable: true, required: false })
  billing?: AgreementBilling | null;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: MAX_NOTES })
  notes?: string | null;
}

export class AgreementResponse extends AgreementTerms {
  @ApiProperty({ description: 'Sequencial em cada empresa' })
  number!: number;

  @ApiProperty({ type: AgreementContact })
  contact!: AgreementContact;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  endDate!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  warrantyUntil!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '250.00' })
  amount!: string | null;

  @ApiProperty({ enum: AgreementBilling, nullable: true })
  billing!: AgreementBilling | null;

  @ApiProperty({ type: String, nullable: true })
  notes!: string | null;

  @ApiProperty({ description: 'Encerrado pela pessoa. Vencer não encerra' })
  ended!: boolean;
}
