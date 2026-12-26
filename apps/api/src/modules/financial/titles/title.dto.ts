import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import {
  anyDateSchema,
  fields,
  MAX_TEXT,
  NamedReference,
  ReasonResponse,
} from '../entries/entry.dto.ts';
import {
  dueDateAfter,
  fitsInstallments,
  MAX_INSTALLMENTS,
  TOO_MANY_INSTALLMENTS,
} from './installments.ts';
import {
  type AmountChange,
  type NewInstallments,
  type NewSettlement,
  type NewTitle,
  settledAmount,
  type TitleStatus,
} from './titles.service.ts';

/** Só confere um campo contra o outro quando cada um já é válido sozinho. */
const when = ({ issues }: { issues: unknown[] }) => issues.length === 0;

export const titleDueDateSchema = anyDateSchema('Informe a data de vencimento, entre 2000 e 2099.');

const titleFields = {
  id: fields.id,
  categoryId: fields.categoryId,
  amount: fields.amount,
  description: fields.description,
  competenceDate: fields.competenceDate,
  dueDate: titleDueDateSchema,
  contactId: fields.contactId,
  cardId: z.uuid('Escolha o cartão.').nullable().default(null),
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
  .refine(({ amount, installments }) => fitsInstallments(amount, installments), {
    message: TOO_MANY_INSTALLMENTS,
    when,
  })
  .refine(({ dueDate, installments }) => dueDateAfter(dueDate, installments - 1) < '2100', {
    message: 'A última parcela precisa vencer até 2099.',
    when,
  });

export const amountChangeSchema: z.ZodType<AmountChange> = z.object(
  { id: fields.id, amount: fields.amount },
  'Dados inválidos.',
);

/** Ajuste do pagamento, zero quando não vem. */
const adjustmentSchema = (message: string) =>
  moneySchema(message)
    .refine((amount) => amount.gte(0), message)
    .default(new Prisma.Decimal(0));

export const newSettlementSchema: z.ZodType<NewSettlement> = z
  .object(
    {
      id: fields.id,
      accountId: fields.accountId,
      amount: fields.amount,
      lateFee: adjustmentSchema('Informe os juros e a multa em reais, ou deixe em branco.'),
      discount: adjustmentSchema('Informe o desconto em reais, ou deixe em branco.'),
      paymentDate: fields.paymentDate,
    },
    'Dados inválidos.',
  )
  .refine(({ amount, lateFee }) => lateFee.lte(amount), {
    message: 'Os juros e a multa fazem parte do valor pago e não podem ser maiores que ele.',
    when,
  })
  .refine((settlement) => settledAmount(settlement).gt(0), {
    message:
      'O pagamento precisa abater alguma parte do valor em aberto, além dos juros e da multa.',
    when,
  });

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

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Cliente ou fornecedor',
  })
  contactId?: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    required: false,
    description: 'Compra no cartão de crédito. O vencimento é o da fatura em que ela entra',
  })
  cardId?: string | null;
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

export class AmountChangeRequest {
  @ApiProperty({ format: 'uuid', description: 'Identificador do título que fica no lugar' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Valor certo' })
  amount!: string;
}

const LATE_FEE_DESCRIPTION = 'Parte de `amount` que é juros e multa; não abate o valor em aberto';
const DISCOUNT_DESCRIPTION = 'Abate o valor em aberto sem fazer parte de `amount`';

class SettlementData {
  @ApiProperty({ format: 'uuid', description: 'Identificador do lançamento que a baixa cria' })
  id!: string;

  @ApiProperty({
    example: '1234.56',
    description: 'O que entrou ou saiu da conta, já com juros e multa e sem o desconto',
  })
  amount!: string;

  @ApiProperty({ format: 'date', description: 'Dia em que o dinheiro entrou ou saiu' })
  paymentDate!: string;
}

export class NewSettlementRequest extends SettlementData {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ default: '0', required: false, description: LATE_FEE_DESCRIPTION })
  lateFee?: string;

  @ApiProperty({ default: '0', required: false, description: DISCOUNT_DESCRIPTION })
  discount?: string;
}

export class SettlementResponse extends SettlementData {
  @ApiProperty({ example: '0.00', description: LATE_FEE_DESCRIPTION })
  lateFee!: string;

  @ApiProperty({ example: '0.00', description: DISCOUNT_DESCRIPTION })
  discount!: string;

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

  @ApiProperty({
    example: '1234.56',
    description: 'Valor menos o que as baixas não estornadas abateram',
  })
  openAmount!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Igual em todas as parcelas do mesmo parcelamento',
  })
  installmentPlanId!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Conta fixa que criou este título',
  })
  recurringTitleId!: string | null;

  @ApiProperty({ type: NamedReference, nullable: true, description: 'Cliente ou fornecedor' })
  contact!: NamedReference | null;

  @ApiProperty({
    type: NamedReference,
    nullable: true,
    description: 'Cartão de crédito. A compra é paga com a fatura',
  })
  card!: NamedReference | null;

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
