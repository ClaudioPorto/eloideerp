import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { SelfEmployedKind } from '../../../generated/prisma/enums.ts';
import { moneySchema, positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import type { RatePlanData } from '../../financial/index.ts';

const PAY_MESSAGE = 'Informe quanto a pessoa quer ganhar por mês.';
const EXPENSES_MESSAGE = 'Informe os gastos do trabalho por mês, ou zero.';
const DAYS_MESSAGE = 'Informe de 1 a 31 dias trabalhados no mês.';
const HOURS_MESSAGE = 'Informe as horas por dia, até 24.';

export const ratePlanSchema: z.ZodType<RatePlanData> = z.object(
  {
    workAs: z.enum(SelfEmployedKind, 'Diga se a pessoa é MEI ou autônoma com CPF.'),
    desiredPay: moneySchema(PAY_MESSAGE).refine((amount) => amount.gt(0), PAY_MESSAGE),
    workExpenses: positiveOrZeroMoneySchema(EXPENSES_MESSAGE),
    daysPerMonth: z.int(DAYS_MESSAGE).min(1, DAYS_MESSAGE).max(31, DAYS_MESSAGE),
    hoursPerDay: z
      .string(HOURS_MESSAGE)
      .regex(/^\d{1,2}(\.\d{1,2})?$/, HOURS_MESSAGE)
      .transform((value) => new Prisma.Decimal(value))
      .refine((hours) => hours.gt(0) && hours.lte(24), HOURS_MESSAGE),
  },
  'Dados inválidos.',
);

export class RatePlanRequest {
  @ApiProperty({ enum: SelfEmployedKind, enumName: 'SelfEmployedKind' })
  workAs!: SelfEmployedKind;

  @ApiProperty({ example: '3000.00', description: 'Quanto quer que sobre por mês' })
  desiredPay!: string;

  @ApiProperty({ example: '200.00', description: 'Material, transporte, aluguel do espaço' })
  workExpenses!: string;

  @ApiProperty({ example: 22 })
  daysPerMonth!: number;

  @ApiProperty({ example: '7.5' })
  hoursPerDay!: string;
}

class RuleSource {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  url!: string;
}

class HourlyRateResult {
  @ApiProperty({ example: '363.64', description: 'Para um mês parado por ano, com um terço' })
  vacation!: string;

  @ApiProperty({ example: '272.73' })
  thirteenth!: string;

  @ApiProperty({ example: '93.15', description: 'Só do MEI' })
  das!: string;

  @ApiProperty({ example: '0.00', description: 'Só de quem trabalha com CPF' })
  socialSecurity!: string;

  @ApiProperty({ example: '0.00', description: 'Só de quem trabalha com CPF' })
  incomeTax!: string;

  @ApiProperty({ example: '3929.52', description: 'Quanto cobrar por mês trabalhado' })
  total!: string;

  @ApiProperty({ example: '165', description: 'Horas por mês' })
  hours!: string;

  @ApiProperty()
  daily!: string;

  @ApiProperty({ example: '23.82', description: 'Quanto cobrar por hora' })
  hourly!: string;

  @ApiProperty({ example: '18.18', description: 'Quanto da hora sobra para a pessoa' })
  payPerHour!: string;

  @ApiProperty({ example: '11' })
  contributionPercent!: string;

  @ApiProperty({ description: 'A empresa desconta o INSS do pagamento' })
  withheld!: boolean;

  @ApiProperty({ example: '93.15', description: 'O DAS que pagaria sendo MEI' })
  meiDas!: string;

  @ApiProperty({ example: '110000.00' })
  meiAnnualLimit!: string;

  @ApiProperty({ description: 'Cobrar isso em 11 meses passa do limite do MEI' })
  isAboveMeiLimit!: boolean;

  @ApiProperty({ example: 2026, description: 'Ano do teto do INSS e da tabela do IR usados' })
  tablesYear!: number;

  @ApiProperty({ type: [RuleSource] })
  sources!: RuleSource[];
}

export class HourlyRateResponse {
  @ApiProperty({ type: RatePlanRequest, nullable: true, description: 'Nulo antes de informar' })
  plan!: RatePlanRequest | null;

  @ApiProperty({ type: HourlyRateResult, nullable: true })
  result!: HourlyRateResult | null;
}
