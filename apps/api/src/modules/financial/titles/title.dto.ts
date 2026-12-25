import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import {
  anyDateSchema,
  fields,
  MAX_TEXT,
  NamedReference,
  ReasonResponse,
} from '../entries/entry.dto.ts';
import { dueDateAfter, MAX_INSTALLMENTS } from './installments.ts';
import type { NewInstallments, NewSettlement, NewTitle, TitleStatus } from './titles.service.ts';

const titleFields = {
  id: fields.id,
  categoryId: fields.categoryId,
  amount: fields.amount,
  description: fields.description,
  competenceDate: fields.competenceDate,
  dueDate: anyDateSchema('Informe a data de vencimento, entre 2000 e 2099.'),
};

export const newTitleSchema: z.ZodType<NewTitle> = z.object(titleFields, 'Dados inválidos.');

const COUNT_MESSAGE = `Informe de 2 a ${MAX_INSTALLMENTS} parcelas.`;

export const newInstallmentsSchema: z.ZodType<NewInstallments> = z
  .object(
    {
      ...titleFields,
      installments: z.int(COUNT_MESSAGE).min(2, COUNT_MESSAGE).max(MAX_INSTALLMENTS, COUNT_MESSAGE),
    },
    'Dados inválidos.',
  )
  .refine(({ amount, installments }) => amount.times(100).gte(installments), {
    message: 'Cada parcela precisa ter pelo menos um centavo.',
  })
  .refine(({ dueDate, installments }) => dueDateAfter(dueDate, installments - 1) < '2100', {
    message: 'A última parcela precisa vencer até 2099.',
  });

export const newSettlementSchema: z.ZodType<NewSettlement> = z.object(
  {
    id: fields.id,
    accountId: fields.accountId,
    amount: fields.amount,
    paymentDate: fields.paymentDate,
  },
  'Dados inválidos.',
);

class TitleData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Texto, com ponto e até duas casas decimais' })
  amount!: string;

  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;

  @ApiProperty({ format: 'date', description: 'Dia da venda ou da compra' })
  competenceDate!: string;

  @ApiProperty({ format: 'date', description: 'Dia do vencimento' })
  dueDate!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewTitleRequest extends TitleData {
  @ApiProperty({ format: 'uuid', description: 'Define se é a receber ou a pagar' })
  categoryId!: string;
}

/** O `id` é o da primeira parcela: repetir o pedido com o mesmo `id` não duplica. */
export class NewInstallmentsRequest extends NewTitleRequest {
  @ApiProperty({ example: '1234.56', description: 'Total, que será dividido entre as parcelas' })
  declare amount: string;

  @ApiProperty({
    format: 'date',
    description: 'Vencimento da primeira. As outras vencem no mesmo dia dos meses seguintes',
  })
  declare dueDate: string;

  @ApiProperty({ type: 'integer', minimum: 2, maximum: MAX_INSTALLMENTS })
  installments!: number;
}

class SettlementData {
  @ApiProperty({ format: 'uuid', description: 'Identificador do lançamento que a baixa cria' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Até o valor em aberto' })
  amount!: string;

  @ApiProperty({ format: 'date', description: 'Dia em que o dinheiro entrou ou saiu' })
  paymentDate!: string;
}

export class NewSettlementRequest extends SettlementData {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;
}

export class SettlementResponse extends SettlementData {
  @ApiProperty({ type: NamedReference })
  account!: NamedReference;

  @ApiProperty({ type: ReasonResponse, nullable: true })
  reversal!: ReasonResponse | null;
}

export class TitleResponse extends TitleData {
  @ApiProperty({
    enum: FinancialCategoryKind,
    description: 'Receita é a receber; despesa, a pagar',
  })
  kind!: FinancialCategoryKind;

  @ApiProperty({ enum: ['OPEN', 'SETTLED', 'CANCELLED'] })
  status!: TitleStatus;

  @ApiProperty({ example: '1234.56', description: 'Valor menos as baixas não estornadas' })
  openAmount!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Igual em todas as parcelas do mesmo parcelamento',
  })
  installmentPlanId!: string | null;

  @ApiProperty({ type: NamedReference })
  category!: NamedReference;

  @ApiProperty({ type: [SettlementResponse] })
  settlements!: SettlementResponse[];

  @ApiProperty({ type: ReasonResponse, nullable: true })
  cancellation!: ReasonResponse | null;
}

export class TitlesResponse {
  @ApiProperty({ example: '1234.56', description: 'Em aberto a receber, nos títulos listados' })
  receivable!: string;

  @ApiProperty({ example: '234.56', description: 'Em aberto a pagar, nos títulos listados' })
  payable!: string;

  @ApiProperty({ type: [TitleResponse] })
  titles!: TitleResponse[];
}
