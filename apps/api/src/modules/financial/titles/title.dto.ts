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
import type { NewSettlement, NewTitle, TitleStatus } from './titles.service.ts';

export const newTitleSchema: z.ZodType<NewTitle> = z.object(
  {
    id: fields.id,
    categoryId: fields.categoryId,
    amount: fields.amount,
    description: fields.description,
    competenceDate: fields.competenceDate,
    dueDate: anyDateSchema('Informe a data de vencimento, entre 2000 e 2099.'),
  },
  'Dados inválidos.',
);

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
