import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import type { Plan } from '../../../generated/prisma/client.ts';
import { BillingInterval, Capability } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema, moneyToJson } from '../../../shared/money/money.ts';
import type { NewPlan, PlanChange } from './plans.service.ts';

const MAX_NAME = 60;
/** Teto só para pegar um zero a mais. O Stripe aceita bem mais. */
const MAX_PRICE = 99_999;

const CHOOSE = 'Escolha os recursos.';
export const capabilitiesSchema = z.array(z.enum(Capability, CHOOSE), CHOOSE);

const fields = {
  name: lineSchema(MAX_NAME, `Dê um nome ao plano, com até ${MAX_NAME} caracteres.`),
  price: moneySchema('Informe o preço do plano, com até duas casas decimais.').refine(
    // O Stripe não cobra menos de R$ 0,50.
    (price) => price.gte('0.50') && price.lte(MAX_PRICE),
    'O preço precisa ficar entre R$ 0,50 e R$ 99.999,00.',
  ),
};

export const newPlanSchema: z.ZodType<NewPlan> = z.object(
  {
    ...fields,
    id: z.uuid('Identificador inválido.').toLowerCase(),
    capabilities: capabilitiesSchema,
    interval: z.enum(BillingInterval, 'Diga se o plano é mensal ou anual.'),
  },
  'Dados inválidos.',
);

export const planChangeSchema: z.ZodType<PlanChange> = z
  .object(
    { ...fields, archived: z.boolean('Informe se o plano saiu de venda.') },
    'Dados inválidos.',
  )
  .partial();

export class PlanChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ example: '49.90', required: false, description: 'Só para assinaturas novas' })
  price?: string;

  @ApiProperty({ required: false, description: 'Não aparece mais para quem vai assinar' })
  archived?: boolean;
}

export class NewPlanRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ enum: Capability, isArray: true })
  capabilities!: Capability[];

  @ApiProperty({ example: '49.90' })
  price!: string;

  @ApiProperty({ enum: BillingInterval })
  interval!: BillingInterval;
}

export const trialOfferSchema = z.object(
  {
    days: z
      .int('Informe os dias em número inteiro, ou deixe em branco.')
      .min(1, 'O teste precisa ter de 1 a 365 dias.')
      .max(365, 'O teste precisa ter de 1 a 365 dias.')
      .nullable(),
  },
  'Dados inválidos.',
);

export class TrialOfferBody {
  @ApiProperty({ type: Number, nullable: true, description: 'Dias grátis. Nulo não tem prazo' })
  days!: number | null;
}

/** O que o cliente vê de um plano. */
export class PlanOffer {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: Capability, isArray: true })
  capabilities!: Capability[];

  @ApiProperty({ example: '49.90' })
  price!: string;

  @ApiProperty({ enum: BillingInterval })
  interval!: BillingInterval;
}

/** O que o site mostra a quem ainda não tem conta. */
export class OffersResponse {
  @ApiProperty({ type: [PlanOffer], description: 'À venda. Vazio enquanto não há cobrança' })
  plans!: PlanOffer[];

  @ApiProperty({ type: Number, nullable: true, description: 'Dias grátis. Nulo não tem prazo' })
  trialDays!: number | null;
}

export class PlanResponse extends PlanOffer {
  @ApiProperty()
  archived!: boolean;
}

export const toOffer = ({ id, name, capabilities, price, interval }: Plan): PlanOffer => ({
  id,
  name,
  capabilities,
  price: moneyToJson(price),
  interval,
});

export const toPlanResponse = (plan: Plan): PlanResponse => ({
  ...toOffer(plan),
  archived: plan.archivedAt !== null,
});
