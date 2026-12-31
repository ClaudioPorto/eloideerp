import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { VehicleFuel } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema, positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { newSaleSchema, SaleRequest } from '../../financial/index.ts';
import { QUANTITY_API, quantitySchema } from '../quantity.ts';
import { SalaryChargesResponse } from '../owner-pay/owner-pay.dto.ts';
import type { GoalData } from './driver-goal.service.ts';
import type { NewShift, NewTrip, ShiftClosing } from './driver-shifts.service.ts';

const MAX_KM = 9_999_999;
/** O relógio do celular pode estar um pouco adiantado. */
const CLOCK_SKEW = 5 * 60 * 1000;

const id = z.uuid('Identificador inválido.').toLowerCase();

const instant = (message: string) =>
  lineSchema(40, message)
    .pipe(z.iso.datetime({ offset: true, error: message }))
    .transform((text) => new Date(text))
    .refine(
      (date) => date.getUTCFullYear() >= 2000 && date.getTime() <= Date.now() + CLOCK_SKEW,
      message,
    );

const ODOMETER_MESSAGE = 'Informe o km do painel, sem casas decimais.';
const fuel = z.enum(VehicleFuel, 'Escolha o combustível.').optional();
const odometer = z.int(ODOMETER_MESSAGE).min(0, ODOMETER_MESSAGE).max(MAX_KM, ODOMETER_MESSAGE);

export const newShiftSchema: z.ZodType<NewShift> = z.object(
  {
    id,
    vehicleId: z.uuid('Escolha o veículo.').toLowerCase().optional(),
    fuel,
    startedAt: instant('Informe quando o turno começou, até agora.'),
    odometer,
  },
  'Dados inválidos.',
);

const AMOUNT_MESSAGE = 'Informe quanto recebeu, em reais.';

export const newTripSchema: z.ZodType<NewTrip> = z.object(
  {
    id,
    occurredAt: instant('Informe quando foi a corrida, até agora.'),
    amount: moneySchema(AMOUNT_MESSAGE).refine((amount) => amount.gt(0), AMOUNT_MESSAGE),
    kilometers: quantitySchema('Informe quantos km rodou, com até três casas decimais.'),
    endOdometer: odometer.nullable().default(null),
  },
  'Dados inválidos.',
);

export const shiftClosingSchema: z.ZodType<ShiftClosing> = z.object(
  {
    id,
    endedAt: instant('Informe quando o turno terminou, até agora.'),
    odometer,
    fuel,
    income: newSaleSchema.nullable().default(null),
  },
  'Dados inválidos.',
);

const DAYS_MESSAGE = 'Informe quantos dias trabalha por mês, de 1 a 31.';

export const goalSchema: z.ZodType<GoalData> = z.object(
  {
    monthlyIncome: positiveOrZeroMoneySchema('Informe quanto quer ganhar por mês, em reais.'),
    daysPerMonth: z.int(DAYS_MESSAGE).min(1, DAYS_MESSAGE).max(31, DAYS_MESSAGE),
  },
  'Dados inválidos.',
);

const INSTANT = { format: 'date-time', example: '2026-12-29T18:00:00Z' };
const MONEY = { example: '50.50', description: 'Texto, com ponto e duas casas decimais' };
const FUEL = { enum: VehicleFuel, enumName: 'VehicleFuel' };
const UNKNOWN = 'Nulo se falta o consumo ou o preço do combustível do veículo';
const optional = (description: string) => ({
  type: String,
  nullable: true,
  example: '21.00',
  description: `${description}. ${UNKNOWN}`,
});

export class NewShiftRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty({ format: 'uuid', required: false, description: 'Sem ele, é o principal' })
  vehicleId?: string;

  @ApiProperty({ ...FUEL, required: false, description: 'Sem ele, é o mais usado do veículo' })
  fuel?: VehicleFuel;

  @ApiProperty(INSTANT)
  startedAt!: string;

  @ApiProperty({ example: 52_300, description: 'Km do painel na saída' })
  odometer!: number;
}

export class NewTripRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty(INSTANT)
  occurredAt!: string;

  @ApiProperty({ ...MONEY, description: 'Quanto a pessoa recebe pela corrida' })
  amount!: string;

  @ApiProperty(QUANTITY_API)
  kilometers!: string;

  @ApiProperty({
    ...{ type: Number, nullable: true, required: false, example: 52_312 },
    description: 'Km do painel no fim da corrida, para sugerir o começo da próxima',
  })
  endOdometer?: number | null;
}

export class ShiftClosingRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia. É o do km da volta' })
  id!: string;

  @ApiProperty(INSTANT)
  endedAt!: string;

  @ApiProperty({ example: 52_430, description: 'Km do painel na volta' })
  odometer!: number;

  @ApiProperty({
    ...{ ...FUEL, required: false },
    description: 'O que mais se usou, se não foi o da abertura',
  })
  fuel?: VehicleFuel;

  @ApiProperty({
    type: SaleRequest,
    nullable: true,
    required: false,
    description: 'Receita do turno inteiro. Só fica de fora se não houve corrida',
  })
  income?: SaleRequest | null;
}

export class GoalRequest {
  @ApiProperty({ ...MONEY, description: 'Salário do dono, além das contas' })
  monthlyIncome!: string;

  @ApiProperty({ minimum: 1, maximum: 31 })
  daysPerMonth!: number;
}

class VehicleBillResponse {
  @ApiProperty({ example: 'Gol branco' })
  vehicle!: string;

  @ApiProperty({ example: 'Seguro' })
  name!: string;

  @ApiProperty({ ...MONEY, description: 'Um doze avos do ano' })
  amount!: string;
}

class GoalChargesResponse extends SalaryChargesResponse {
  @ApiProperty({ description: 'Se o DAS já é uma conta fixa: aí, ele não entra de novo na meta' })
  isDasInBills!: boolean;
}

class DrivingDayResponse {
  @ApiProperty({ example: 150, description: 'Km de um dia do veículo principal' })
  kilometers!: number;

  @ApiProperty({ ...MONEY, description: 'Combustível e desgaste desses km' })
  cost!: string;

  @ApiProperty({ ...MONEY, description: 'Quanto fazer em corridas: a meta mais o custo' })
  revenue!: string;
}

export class GoalResponse {
  @ApiProperty({ type: String, nullable: true, description: 'Nulo se ainda não há meta' })
  monthlyIncome!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  daysPerMonth!: number | null;

  @ApiProperty({
    ...MONEY,
    description: 'Contas fixas, custos do ano dos veículos por mês e encargos do salário',
  })
  monthlyBills!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Quanto precisa sobrar por dia só para as contas',
  })
  dailyMinimum!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Quanto precisa sobrar por dia: (contas + ganho) ÷ dias de trabalho',
  })
  dailyTarget!: string | null;

  @ApiProperty({
    ...MONEY,
    description: 'Contas do mês que não mudam com o salário: fixas, do veículo e o DAS, se é MEI',
  })
  fixedBills!: string;

  @ApiProperty({ ...MONEY, description: 'Só as contas fixas de despesa' })
  recurringBills!: string;

  @ApiProperty({ type: [VehicleBillResponse] })
  vehicleBills!: VehicleBillResponse[];

  @ApiProperty({ type: GoalChargesResponse, nullable: true, description: 'Nulo sem o salário' })
  charges!: GoalChargesResponse | null;

  @ApiProperty({
    ...{ type: DrivingDayResponse, nullable: true },
    description: 'Nulo sem a meta, os km do dia ou o custo do combustível',
  })
  driving!: DrivingDayResponse | null;
}

class ShiftVehicleResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class TripResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(INSTANT)
  occurredAt!: string;

  @ApiProperty(MONEY)
  amount!: string;

  @ApiProperty(QUANTITY_API)
  kilometers!: string;

  @ApiProperty({ type: Number, nullable: true, description: 'Km do painel no fim' })
  endOdometer!: number | null;

  @ApiProperty(optional('Custo dos km da corrida'))
  cost!: string | null;

  @ApiProperty(optional('Valor menos o custo'))
  profit!: string | null;
}

class ShiftSaleResponse {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  titleId!: string | null;
}

const STATUSES = ['OPEN', 'CLOSED', 'CANCELLED'] as const;

export class ShiftResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: STATUSES })
  status!: (typeof STATUSES)[number];

  @ApiProperty({ type: ShiftVehicleResponse })
  vehicle!: ShiftVehicleResponse;

  @ApiProperty({
    ...{ ...FUEL, type: String, nullable: true },
    description: 'O que vale no custo. Nulo em turnos antigos: era o mais usado do veículo',
  })
  fuel!: VehicleFuel | null;

  @ApiProperty(INSTANT)
  startedAt!: string;

  @ApiProperty({ ...INSTANT, type: String, nullable: true })
  endedAt!: string | null;

  @ApiProperty()
  startOdometer!: number;

  @ApiProperty({ type: Number, nullable: true })
  endOdometer!: number | null;

  @ApiProperty({ type: [TripResponse] })
  trips!: TripResponse[];

  @ApiProperty({ ...MONEY, description: 'Soma das corridas' })
  revenue!: string;

  @ApiProperty({
    ...QUANTITY_API,
    description: 'Do painel. Com o turno aberto, só os das corridas',
  })
  kilometers!: string;

  @ApiProperty(QUANTITY_API)
  tripKilometers!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Km sem passageiro. Nulo se aberto' })
  emptyKilometers!: string | null;

  @ApiProperty(optional('Custo de cada km. Fechado, é o do dia do fechamento'))
  costPerKm!: string | null;

  @ApiProperty(optional('Custo de todos os km'))
  cost!: string | null;

  @ApiProperty(optional('Receita menos o custo'))
  profit!: string | null;

  @ApiProperty(optional('Receita menos combustível e desgaste, para comparar com a meta do dia'))
  leftover!: string | null;

  @ApiProperty({ type: ShiftSaleResponse, nullable: true, description: 'Receita no Financeiro' })
  sale!: ShiftSaleResponse | null;
}
