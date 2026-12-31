import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import type { Prisma } from '../../../generated/prisma/client.ts';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { fields, MAX_TEXT, NamedReference } from '../entries/entry.dto.ts';
import { dueDateAfter } from '../titles/installments.ts';
import type { NewRecurringTitle } from './recurring-titles.service.ts';

// Uma data muito antiga criaria, de uma vez, um título para cada mês desde então.
export const startDateSchema = (message: string) =>
  z.iso.date(message).refine((date) => {
    const today = todayInBrazil();
    return date >= dueDateAfter(today, -12) && date <= dueDateAfter(today, 12);
  }, message);

const START_MESSAGE = 'Informe a primeira data, de um ano atrás até daqui a um ano.';

export const newRecurringTitleSchema: z.ZodType<NewRecurringTitle> = z.object(
  {
    id: fields.id,
    categoryId: fields.categoryId,
    amount: fields.amount,
    description: fields.description,
    startDate: startDateSchema(START_MESSAGE),
    contactId: fields.contactId,
    cardId: z.uuid('Escolha o cartão.').nullable().default(null),
  },
  'Dados inválidos.',
);

export const recurringAmountSchema: z.ZodType<{ amount: Prisma.Decimal }> = z.object(
  { amount: fields.amount },
  'Dados inválidos.',
);

export class RecurringAmountRequest {
  @ApiProperty({ example: '1234.56', description: 'Vale para os meses ainda não criados' })
  amount!: string;
}

class RecurringTitleData {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '1234.56', description: 'Texto, com ponto e até duas casas decimais' })
  amount!: string;

  @ApiProperty({ maxLength: MAX_TEXT })
  description!: string;

  @ApiProperty({
    format: 'date',
    description:
      'Primeiro vencimento ou, no cartão, primeira compra. O dia se repete todo mês; em mês mais curto, vale o último',
  })
  startDate!: string;
}

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não duplica. */
export class NewRecurringTitleRequest extends RecurringTitleData {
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
    description: 'Compra no cartão. Cada uma entra na fatura calculada pelo fechamento',
  })
  cardId?: string | null;
}

export class InstallmentProgress {
  @ApiProperty({ example: 48, description: 'Todas, com as já pagas' })
  total!: number;

  @ApiProperty({ example: 12, description: 'Até a primeira sem pagamento' })
  paid!: number;

  @ApiProperty({ format: 'date', description: 'Vencimento da última' })
  lastDueDate!: string;
}

export class RecurringTitleResponse extends RecurringTitleData {
  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;

  @ApiProperty({ format: 'date', description: 'Próximo mês que ainda será criado' })
  nextDate!: string;

  @ApiProperty()
  ended!: boolean;

  @ApiProperty({
    type: InstallmentProgress,
    nullable: true,
    description: 'Nulo se repete sem limite',
  })
  installments!: InstallmentProgress | null;

  @ApiProperty({
    type: NamedReference,
    nullable: true,
    description: 'Veículo de onde veio a conta',
  })
  vehicle!: NamedReference | null;

  @ApiProperty({ type: NamedReference })
  category!: NamedReference;

  @ApiProperty({ type: NamedReference, nullable: true })
  contact!: NamedReference | null;

  @ApiProperty({ type: NamedReference, nullable: true })
  card!: NamedReference | null;
}
