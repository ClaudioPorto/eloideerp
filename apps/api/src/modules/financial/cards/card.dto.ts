import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { anyDateSchema, fields, ReasonResponse } from '../entries/entry.dto.ts';
import { nameSchema, NEW_ID, newIdSchema } from '../registry.ts';
import type { CardChange, CardCreation } from './cards.service.ts';
import type { NewInvoicePayment } from './invoices.service.ts';

const daySchema = (message: string) => z.int(message).min(1, message).max(31, message);
const closingDay = daySchema('Informe o dia do fechamento da fatura, de 1 a 31.');
const dueDay = daySchema('Informe o dia do vencimento da fatura, de 1 a 31.');

export const newCardSchema: z.ZodType<CardCreation> = z.object(
  { id: newIdSchema, name: nameSchema, closingDay, dueDay },
  'Dados inválidos.',
);

export const cardChangeSchema: z.ZodType<CardChange> = z
  .object(
    {
      name: nameSchema.optional(),
      closingDay: closingDay.optional(),
      dueDay: dueDay.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

export const newInvoicePaymentSchema: z.ZodType<NewInvoicePayment> = z.object(
  {
    id: fields.id,
    dueDate: anyDateSchema('Informe o vencimento da fatura.'),
    accountId: fields.accountId,
    amount: fields.amount,
    paymentDate: fields.paymentDate,
  },
  'Dados inválidos.',
);

export const invoicePaymentEditSchema: z.ZodType<{ accountId: string }> = z.object(
  { accountId: fields.accountId },
  'Dados inválidos.',
);

const DAY = { type: 'integer', minimum: 1, maximum: 31 } as const;

export class NewCardRequest {
  @ApiProperty(NEW_ID)
  id?: string;

  @ApiProperty({ maxLength: 60 })
  name!: string;

  @ApiProperty({ ...DAY, description: 'Em mês mais curto, vale o último dia' })
  closingDay!: number;

  @ApiProperty({ ...DAY, description: 'Em mês mais curto, vale o último dia' })
  dueDay!: number;
}

/** Só muda o que vier. Dias novos valem para as próximas compras. */
export class CardChangeRequest {
  @ApiProperty({ maxLength: 60, required: false })
  name?: string;

  @ApiProperty({ ...DAY, required: false })
  closingDay?: number;

  @ApiProperty({ ...DAY, required: false })
  dueDay?: number;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

export class CardResponse extends NewCardRequest {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty()
  archived!: boolean;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não paga de novo. */
export class NewInvoicePaymentRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date', description: 'Vencimento da fatura' })
  dueDate!: string;

  @ApiProperty({ format: 'uuid', description: 'De onde o dinheiro saiu' })
  accountId!: string;

  @ApiProperty({
    example: '1234.56',
    description: 'Total da fatura em aberto. Se ela mudou desde a leitura, o pedido é recusado',
  })
  amount!: string;

  @ApiProperty({ format: 'date' })
  paymentDate!: string;
}

export class InvoicePaymentEditRequest {
  @ApiProperty({ format: 'uuid', description: 'De onde o dinheiro saiu' })
  accountId!: string;
}

export class InvoicePaymentResponse extends NewInvoicePaymentRequest {
  @ApiProperty({ type: ReasonResponse, nullable: true })
  reversal!: ReasonResponse | null;
}
