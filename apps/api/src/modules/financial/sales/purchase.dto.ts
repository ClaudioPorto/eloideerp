import { ApiExtraModels, ApiProperty, getSchemaPath, OmitType } from '@nestjs/swagger';
import { z } from 'zod';
import { fields } from '../entries/entry.dto.ts';
import { MAX_INSTALLMENTS } from '../titles/installments.ts';
import { titleDueDateSchema } from '../titles/title.dto.ts';
import { byPayment, installmentsPayment } from './sale.dto.ts';
import type { NewPurchase } from './sales.service.ts';

const common = { id: fields.id, categoryId: fields.categoryId, amount: fields.amount };

const WHEN_MESSAGE = 'Diga se já pagou ou se vai pagar depois.';

const purchaseSchemas = {
  NOW: z.object({
    ...common,
    purchaseDate: fields.paymentDate,
    payment: z.object({ when: z.literal('NOW'), accountId: fields.accountId }),
  }),
  LATER: z.object({
    ...common,
    purchaseDate: fields.competenceDate,
    payment: installmentsPayment({
      cardId: z.uuid('Escolha o cartão.').nullable().default(null),
    }),
  }),
};

export const newPurchaseSchema: z.ZodType<NewPurchase> = byPayment(WHEN_MESSAGE, purchaseSchemas);

const COUNT_MESSAGE = `Informe de 1 a ${MAX_INSTALLMENTS} parcelas.`;

/** Além das formas de `newPurchaseSchema`, aceita `SCHEDULE`: cada parcela com valor e vencimento. */
export const scheduledPurchaseSchema: z.ZodType<NewPurchase> = byPayment(WHEN_MESSAGE, {
  ...purchaseSchemas,
  SCHEDULE: z
    .object({
      ...common,
      purchaseDate: fields.competenceDate,
      payment: z.object({
        when: z.literal('SCHEDULE'),
        installments: z
          .array(
            z.object(
              { dueDate: titleDueDateSchema, amount: fields.amount },
              'Informe o vencimento e o valor de cada parcela.',
            ),
            COUNT_MESSAGE,
          )
          .min(1, COUNT_MESSAGE)
          .max(MAX_INSTALLMENTS, COUNT_MESSAGE)
          .transform((list) => list.sort((a, b) => a.dueDate.localeCompare(b.dueDate))),
      }),
    })
    .refine(
      ({ amount, payment }) =>
        payment.installments.reduce((left, part) => left.minus(part.amount), amount).isZero(),
      {
        message: 'A soma das parcelas precisa ser igual ao valor da compra.',
        when: ({ issues }) => issues.length === 0,
      },
    ),
});

class PurchasePaymentRequest {
  @ApiProperty({ enum: ['NOW', 'LATER'], description: 'Já paga, ou a pagar e no cartão' })
  when!: 'NOW' | 'LATER';

  @ApiProperty({ format: 'uuid', required: false, description: 'De onde saiu, se já paga' })
  accountId?: string;

  @ApiProperty({ format: 'date', required: false, description: 'Primeiro vencimento' })
  dueDate?: string;

  @ApiProperty({ required: false, minimum: 1, maximum: MAX_INSTALLMENTS })
  installments?: number;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Cartão de crédito; o vencimento é o da fatura',
  })
  cardId?: string | null;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica a despesa. */
export class PurchaseRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'Categoria de despesa' })
  categoryId!: string;

  @ApiProperty({ example: '120.50', description: 'Texto, com ponto e até duas casas decimais' })
  amount!: string;

  @ApiProperty({ format: 'date' })
  purchaseDate!: string;

  @ApiProperty({ type: PurchasePaymentRequest })
  payment!: PurchasePaymentRequest;
}

class ScheduledInstallment {
  @ApiProperty({ format: 'date' })
  dueDate!: string;

  @ApiProperty({ example: '40.17' })
  amount!: string;
}

class ScheduledPaymentRequest {
  @ApiProperty({
    enum: ['NOW', 'LATER', 'SCHEDULE'],
    description: 'Já paga; a pagar em parcelas mensais iguais ou no cartão; ou parcela por parcela',
  })
  when!: 'NOW' | 'LATER' | 'SCHEDULE';

  @ApiProperty({ format: 'uuid', required: false, description: 'De onde saiu, em `NOW`' })
  accountId?: string;

  @ApiProperty({ format: 'date', required: false, description: 'Primeiro vencimento, em `LATER`' })
  dueDate?: string;

  @ApiProperty({
    required: false,
    oneOf: [
      { type: 'integer', minimum: 1, maximum: MAX_INSTALLMENTS },
      { type: 'array', items: { $ref: getSchemaPath(ScheduledInstallment) } },
    ],
    description: 'Quantas, em `LATER`; a lista delas, em `SCHEDULE`',
  })
  installments?: number | ScheduledInstallment[];

  @ApiProperty({ type: String, format: 'uuid', nullable: true, required: false })
  cardId?: string | null;
}

@ApiExtraModels(ScheduledInstallment)
export class ScheduledPurchaseRequest extends OmitType(PurchaseRequest, ['payment']) {
  @ApiProperty({ type: ScheduledPaymentRequest })
  payment!: ScheduledPaymentRequest;
}
