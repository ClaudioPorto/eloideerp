import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { fields } from '../entries/entry.dto.ts';
import { dueDateAfter, MAX_INSTALLMENTS } from '../titles/installments.ts';
import { titleDueDateSchema } from '../titles/title.dto.ts';
import type { NewSale } from './sales.service.ts';

const COUNT_MESSAGE = `Informe de 1 a ${MAX_INSTALLMENTS} parcelas.`;

const common = { id: fields.id, categoryId: fields.categoryId };

const receivedSchema = z.object({
  ...common,
  saleDate: fields.paymentDate,
  payment: z.object({ when: z.literal('NOW'), accountId: fields.accountId }),
});

/** Vencimento e parcelas do que é pago depois. */
export const installmentsPayment = <Extra extends z.ZodRawShape>(extra: Extra) =>
  z
    .object({
      when: z.literal('LATER'),
      dueDate: titleDueDateSchema,
      installments: z.int(COUNT_MESSAGE).min(1, COUNT_MESSAGE).max(MAX_INSTALLMENTS, COUNT_MESSAGE),
    })
    .refine(({ dueDate, installments }) => dueDateAfter(dueDate, installments - 1) < '2100', {
      message: 'A última parcela precisa vencer até 2099.',
      when: ({ issues }) => issues.length === 0,
    })
    .and(z.object(extra));

const toReceiveSchema = z.object({
  ...common,
  saleDate: fields.competenceDate,
  payment: installmentsPayment({}),
});

/** O momento do pagamento decide o que mais é pedido. */
export function byPayment<T>(message: string, now: z.ZodType, later: z.ZodType): z.ZodType<T> {
  const paymentSchema = z.object(
    { payment: z.object({ when: z.enum(['NOW', 'LATER'], message) }, message) },
    'Dados inválidos.',
  );
  return z.unknown().transform((data, context) => {
    const kind = paymentSchema.safeParse(data);
    const result = kind.success
      ? (kind.data.payment.when === 'NOW' ? now : later).safeParse(data)
      : kind;
    if (result.success) return result.data as T;
    for (const { message, path } of result.error.issues) {
      context.addIssue({ code: 'custom', message, path });
    }
    return z.NEVER;
  });
}

export const newSaleSchema: z.ZodType<NewSale> = byPayment(
  'Diga se já recebeu ou se vai receber depois.',
  receivedSchema,
  toReceiveSchema,
);

class SalePaymentRequest {
  @ApiProperty({ enum: ['NOW', 'LATER'], description: 'Já recebida ou a receber' })
  when!: 'NOW' | 'LATER';

  @ApiProperty({ format: 'uuid', required: false, description: 'Onde entrou, se já recebida' })
  accountId?: string;

  @ApiProperty({ format: 'date', required: false, description: 'Primeiro vencimento' })
  dueDate?: string;

  @ApiProperty({ required: false, minimum: 1, maximum: MAX_INSTALLMENTS })
  installments?: number;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica a venda. */
export class SaleRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'Categoria de receita' })
  categoryId!: string;

  @ApiProperty({ format: 'date' })
  saleDate!: string;

  @ApiProperty({ type: SalePaymentRequest })
  payment!: SalePaymentRequest;
}
