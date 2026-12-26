import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { fields } from '../entries/entry.dto.ts';
import { MAX_INSTALLMENTS } from '../titles/installments.ts';
import { byPayment, installmentsPayment } from './sale.dto.ts';
import type { NewPurchase } from './sales.service.ts';

const common = { id: fields.id, categoryId: fields.categoryId, amount: fields.amount };

export const newPurchaseSchema: z.ZodType<NewPurchase> = byPayment(
  'Diga se já pagou ou se vai pagar depois.',
  z.object({
    ...common,
    purchaseDate: fields.paymentDate,
    payment: z.object({ when: z.literal('NOW'), accountId: fields.accountId }),
  }),
  z.object({
    ...common,
    purchaseDate: fields.competenceDate,
    payment: installmentsPayment({
      cardId: z.uuid('Escolha o cartão.').nullable().default(null),
    }),
  }),
);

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
