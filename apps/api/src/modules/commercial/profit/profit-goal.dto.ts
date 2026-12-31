import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client.ts';
import { PROFIT_PERCENT_API, profitPercentSchema } from './profit-percent.ts';
import type { ProfitGoalData } from './profit-goal.service.ts';

const HOURS_MESSAGE = 'Informe quantas horas trabalha por dia, maior que zero e até 24.';

export const profitGoalSchema: z.ZodType<ProfitGoalData> = z.object(
  {
    profitPercent: profitPercentSchema,
    hoursPerDay: z
      .string(HOURS_MESSAGE)
      .regex(/^\d{1,2}(\.\d{1,2})?$/, HOURS_MESSAGE)
      .transform((value) => new Prisma.Decimal(value))
      .refine((hours) => hours.gt(0) && hours.lte(24), HOURS_MESSAGE)
      .nullable()
      .optional(),
  },
  'Dados inválidos.',
);

const HOURS = {
  type: String,
  nullable: true,
  example: '8',
  description: 'Horas de trabalho por dia. Texto, com ponto e até duas casas decimais',
};
const COST = (description: string) => ({
  type: String,
  nullable: true,
  example: '0.672',
  description: `${description}. Texto, com até seis casas decimais`,
});
const MONEY = (description: string) => ({
  type: String,
  nullable: true,
  example: '150.00',
  description: `${description}. Texto, com ponto e duas casas decimais`,
});

export class ProfitGoalRequest {
  @ApiProperty(PROFIT_PERCENT_API)
  profitPercent!: string;

  @ApiProperty({ ...HOURS, required: false, description: 'Sem ele, as horas não mudam' })
  hoursPerDay?: string | null;
}

class CompanyCostsResponse {
  @ApiProperty({ example: '1000.00', description: 'Contas fixas de despesa' })
  bills!: string;

  @ApiProperty({ ...MONEY('Salário do dono'), description: 'Nulo se já está em um veículo' })
  salary!: string | null;

  @ApiProperty({ example: '722.42', description: 'Encargos do salário e DAS' })
  charges!: string;

  @ApiProperty({ example: '4722.42' })
  total!: string;
}

class KilometerGoalResponse {
  @ApiProperty({ format: 'uuid', description: 'Do veículo' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  isMain!: boolean;

  @ApiProperty(COST('Custo do veículo por km. Nulo se falta o combustível'))
  vehicleCostPerKm!: string | null;

  @ApiProperty(COST('Parte de cada km nas contas da empresa. Nulo se faltam os km'))
  companyCostPerKm!: string | null;

  @ApiProperty(COST('Os dois custos somados'))
  costPerKm!: string | null;

  @ApiProperty(COST('Quanto faturar para pagar tudo: o custo sem a perda de valor'))
  billsPerKm!: string | null;

  @ApiProperty(COST('Lucro desejado em cada km'))
  profitPerKm!: string | null;

  @ApiProperty(COST('Objetivo por km: custo mais lucro'))
  pricePerKm!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Km de um dia de trabalho' })
  kilometersPerDay!: number | null;

  @ApiProperty(MONEY('Custo de um dia de trabalho'))
  costPerDay!: string | null;

  @ApiProperty(MONEY('Quanto ganhar por dia'))
  perDay!: string | null;

  @ApiProperty(MONEY('Quanto ganhar por hora'))
  perHour!: string | null;

  @ApiProperty(MONEY('Quanto ganhar por minuto'))
  perMinute!: string | null;
}

class ProductGoalResponse {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty(PROFIT_PERCENT_API)
  profitPercent!: string;

  @ApiProperty({ description: 'Se o lucro é só deste item, no lugar do da empresa' })
  isOwn!: boolean;

  @ApiProperty(COST('Custo de cada unidade. Nulo se falta algum'))
  cost!: string | null;

  @ApiProperty({ description: 'Se é uma viagem, com o custo por km do veículo principal' })
  isFromVehicle!: boolean;

  @ApiProperty(MONEY('Preço que dá o lucro desejado'))
  price!: string | null;
}

export class ProfitGoalResponse {
  @ApiProperty({ ...PROFIT_PERCENT_API, nullable: true })
  profitPercent!: string | null;

  @ApiProperty(HOURS)
  hoursPerDay!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Do cadastro do salário' })
  daysPerMonth!: number | null;

  @ApiProperty({ description: 'Se o custo de algum veículo já tem o salário do dono' })
  isSalaryInVehicle!: boolean;

  @ApiProperty({ type: CompanyCostsResponse, description: 'Por mês, fora do custo dos veículos' })
  companyCosts!: CompanyCostsResponse;

  @ApiProperty({ type: [KilometerGoalResponse], description: 'O principal vem primeiro' })
  vehicles!: KilometerGoalResponse[];

  @ApiProperty({ type: [ProductGoalResponse], description: 'O que é vendido e tem lucro desejado' })
  products!: ProductGoalResponse[];
}
