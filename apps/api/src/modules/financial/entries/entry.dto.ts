import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import { monthsOf, type Period, todayInBrazil } from '../../../shared/time/civil-date.ts';
import type { Classification } from '../titles/title-edits.service.ts';
import type { EntryEdit, NewEntry } from './entries.service.ts';

export const MAX_TEXT = 140;
const AMOUNT_MESSAGE = 'Informe o valor em reais, maior que zero e com até duas casas decimais.';
const PAYMENT_MESSAGE = 'Informe a data do pagamento, até hoje.';

export function anyDateSchema(message: string) {
  return z.iso
    .date(message)
    .refine((date) => date >= '2000-01-01' && date <= '2099-12-31', message);
}

/** Campos que lançamentos, títulos e baixas validam do mesmo jeito. */
export const fields = {
  id: z.uuid('Identificador inválido.'),
  accountId: z.uuid('Escolha a conta.'),
  categoryId: z.uuid('Escolha a categoria.'),
  amount: moneySchema(AMOUNT_MESSAGE).refine((amount) => amount.gt(0), AMOUNT_MESSAGE),
  contactId: z.uuid('Escolha o cliente ou fornecedor.').nullable().default(null),
  description: lineSchema(MAX_TEXT, `Informe a descrição, com até ${MAX_TEXT} caracteres.`),
  competenceDate: anyDateSchema('Informe a data da venda ou da compra, entre 2000 e 2099.'),
  paymentDate: z.iso
    .date(PAYMENT_MESSAGE)
    .refine((date) => date <= todayInBrazil(), PAYMENT_MESSAGE),
};

export const newEntrySchema: z.ZodType<NewEntry> = z.object(fields, 'Dados inválidos.');

const classification = {
  categoryId: fields.categoryId,
  // Sem valor padrão: esquecer o campo não pode tirar o cliente.
  contactId: z.uuid('Escolha o cliente ou fornecedor.').nullable(),
};

export const classificationSchema: z.ZodType<Classification> = z.object(
  classification,
  'Dados inválidos.',
);

export const entryEditSchema: z.ZodType<EntryEdit> = z.object(
  { accountId: fields.accountId, ...classification },
  'Dados inválidos.',
);

/** Motivo de um estorno ou de um cancelamento. */
export const reasonSchema: z.ZodType<{ reason: string }> = z.object(
  { reason: lineSchema(MAX_TEXT, `Informe o motivo, com até ${MAX_TEXT} caracteres.`) },
  'Dados inválidos.',
);

export const monthSchema: z.ZodType<string> = z
  .string('Informe o mês no formato AAAA-MM.')
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Informe o mês no formato AAAA-MM.');

/** Quantos meses cabem em uma consulta. */
const MAX_MONTHS = 24;

export const periodSchema: z.ZodType<Period> = z
  .object({ from: monthSchema, to: monthSchema }, 'Informe o período.')
  .refine(({ from, to }) => from <= to, 'O período termina antes de começar.')
  .refine(
    (period) => monthsOf(period).length <= MAX_MONTHS,
    `Informe um período de até ${MAX_MONTHS} meses.`,
  );

export class ClassificationRequest {
  @ApiProperty({ format: 'uuid', description: 'Do mesmo tipo da atual: receita ou despesa' })
  categoryId!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Nulo tira o cliente' })
  contactId!: string | null;
}

export class EntryEditRequest extends ClassificationRequest {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;
}

class EntryData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Texto, com ponto e até duas casas decimais' })
  amount!: string;

  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;

  @ApiProperty({ format: 'date', description: 'Dia da venda ou da compra' })
  competenceDate!: string;

  @ApiProperty({ format: 'date', description: 'Dia em que o dinheiro entrou ou saiu' })
  paymentDate!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewEntryRequest extends EntryData {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ format: 'uuid', description: 'Define se é receita ou despesa' })
  categoryId!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Cliente ou fornecedor',
  })
  contactId?: string | null;
}

export class ReasonRequest {
  @ApiProperty({ maxLength: MAX_TEXT })
  reason!: string;
}

export class NamedReference {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class InvoicePaymentReference {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date' })
  dueDate!: string;

  @ApiProperty({ type: NamedReference })
  card!: NamedReference;
}

export class ReasonResponse extends ReasonRequest {
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class EntryResponse extends EntryData {
  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;

  @ApiProperty({ type: NamedReference })
  account!: NamedReference;

  @ApiProperty({ type: NamedReference })
  category!: NamedReference;

  @ApiProperty({
    type: NamedReference,
    nullable: true,
    description: 'Cliente ou fornecedor. Na baixa de um título, é o do título',
  })
  contact!: NamedReference | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Título de que este lançamento é a baixa',
  })
  titleId!: string | null;

  @ApiProperty({
    type: InvoicePaymentReference,
    nullable: true,
    description: 'Pagamento da fatura do cartão de que este lançamento faz parte',
  })
  invoicePayment!: InvoicePaymentReference | null;

  @ApiProperty({ type: ReasonResponse, nullable: true })
  reversal!: ReasonResponse | null;
}

export class EntriesMonthResponse {
  @ApiProperty({ example: '1234.56', description: 'Recebido no mês, sem os estornados' })
  income!: string;

  @ApiProperty({ example: '234.56', description: 'Pago no mês, sem os estornados' })
  expense!: string;

  @ApiProperty({ type: [EntryResponse] })
  entries!: EntryResponse[];
}
