import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { BillingInterval, SubscriptionStatus } from '../../../generated/prisma/enums.ts';
import { moneyToJson } from '../../../shared/money/money.ts';
import { PlanOffer } from '../plans/plan.dto.ts';
import type { SubscriptionWithPlan } from './subscription.ts';

export const checkoutSchema = z.object(
  { planId: z.uuid('Escolha um plano.').toLowerCase() },
  'Dados inválidos.',
);

export class CheckoutRequest {
  @ApiProperty({ format: 'uuid' })
  planId!: string;
}

export class RedirectResponse {
  @ApiProperty({ format: 'uri', description: 'Página do Stripe a abrir' })
  url!: string;
}

export class SubscriptionResponse {
  @ApiProperty({ description: 'Nome do plano' })
  plan!: string;

  @ApiProperty({ enum: SubscriptionStatus })
  status!: SubscriptionStatus;

  @ApiProperty({ example: '49.90', description: 'O que este cliente paga' })
  price!: string;

  @ApiProperty({ enum: BillingInterval })
  interval!: BillingInterval;

  @ApiProperty({ type: String, format: 'date-time', description: 'Próxima cobrança' })
  currentPeriodEnd!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Quando acaba, se o cancelamento já foi pedido',
  })
  cancelAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: Date;
}

export class SubscriptionPageResponse {
  @ApiProperty({ type: SubscriptionResponse, nullable: true, description: 'Nulo se nunca assinou' })
  subscription!: SubscriptionResponse | null;

  @ApiProperty({ type: [PlanOffer], description: 'À venda. Vazio enquanto não há cobrança' })
  plans!: PlanOffer[];
}

export const toSubscriptionResponse = ({
  plan,
  status,
  price,
  interval,
  currentPeriodEnd,
  cancelAt,
  startedAt,
}: SubscriptionWithPlan): SubscriptionResponse => ({
  plan: plan.name,
  status,
  price: moneyToJson(price),
  interval,
  currentPeriodEnd,
  cancelAt,
  startedAt,
});
