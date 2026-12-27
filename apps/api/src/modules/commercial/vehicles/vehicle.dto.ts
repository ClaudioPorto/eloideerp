import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductUnit, VehicleFuel, VehicleLogKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { newPurchaseSchema, PurchaseRequest } from '../../financial/index.ts';
import { QUANTITY_API, quantitySchema } from '../quantity.ts';
import type { FixedCosts, PartStatus } from './vehicle-costs.ts';
import type { NewLog, NewPart, NewVehicle, PartChange, VehicleChange } from './vehicles.service.ts';

const MAX_NAME = 60;
const MAX_KM = 9_999_999;

const id = z.uuid('Identificador inválido.').toLowerCase();
const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const kilometers = (message: string, least = 0) =>
  z.int(message).min(least, message).max(MAX_KM, message);
const odometer = kilometers('Informe o km do painel, sem casas decimais.');
const installedAtKm = kilometers('Informe com quantos km foi a última troca, sem casas decimais.');

const PLATE_MESSAGE = 'Informe a placa como ABC1D23 ou ABC-1234, ou deixe em branco.';
const vehicleFields = {
  name,
  plate: z
    .string(PLATE_MESSAGE)
    .transform((plate) => plate.replaceAll(/[\s-]/g, '').toUpperCase())
    .refine((plate) => /^([A-Z]{3}\d[A-Z\d]\d{2})?$/.test(plate), PLATE_MESSAGE)
    .transform((plate) => plate || null)
    .nullable(),
  fuel: z.enum(VehicleFuel, 'Escolha o combustível.'),
  consumption: quantitySchema(
    'Informe quantos km o veículo faz por litro, ou deixe em branco.',
  ).nullable(),
  fuelPrice: quantitySchema('Informe o preço do litro em reais, ou deixe em branco.').nullable(),
};

export const newVehicleSchema: z.ZodType<NewVehicle> = z.object(
  {
    ...vehicleFields,
    id,
    odometer,
    plate: vehicleFields.plate.default(null),
    consumption: vehicleFields.consumption.default(null),
    fuelPrice: vehicleFields.fuelPrice.default(null),
  },
  'Dados inválidos.',
);

const yearly = (what: string) =>
  positiveOrZeroMoneySchema(`Informe ${what} em reais, ou deixe em branco.`)
    .nullable()
    .default(null);
const YEARS_MESSAGE = 'Informe por quantos anos pretende usar o veículo, de 1 a 50.';

const fixedCostsSchema: z.ZodType<FixedCosts> = z
  .object(
    {
      insurance: yearly('o seguro do ano'),
      vehicleTax: yearly('o IPVA do ano'),
      licensing: yearly('o licenciamento do ano'),
      otherYearly: yearly('os outros gastos do ano'),
      purchasePrice: yearly('quanto pagou no veículo'),
      resalePrice: yearly('por quanto espera vender o veículo'),
      yearsOfUse: z
        .int(YEARS_MESSAGE)
        .min(1, YEARS_MESSAGE)
        .max(50, YEARS_MESSAGE)
        .nullable()
        .default(null),
      yearlyKm: kilometers('Informe quantos km roda por ano, sem casas decimais.', 1),
    },
    'Dados inválidos.',
  )
  .superRefine((data, context) => {
    const costs = { ...data, yearlyKm: null };
    const { purchasePrice, resalePrice, yearsOfUse } = costs;
    const missing = [purchasePrice, resalePrice, yearsOfUse].filter((value) => value === null);
    const refuse = (message: string) => context.addIssue({ code: 'custom', message });
    if (missing.length === 3 && Object.values(costs).every((value) => value === null)) {
      refuse('Informe pelo menos um custo do ano.');
    } else if (missing.length === 1 || missing.length === 2) {
      refuse(
        'Para a desvalorização, informe quanto pagou, por quanto espera vender e em quantos anos.',
      );
    } else if (purchasePrice && resalePrice && resalePrice.gt(purchasePrice)) {
      refuse('O valor de venda não pode passar do valor de compra.');
    }
  });

const archived = z.boolean('Informe se está arquivado.').optional();
const hasChange = (data: object) => Object.values(data).some((value) => value !== undefined);

export const vehicleChangeSchema: z.ZodType<VehicleChange> = z
  .object(
    {
      ...z.object(vehicleFields).partial().shape,
      isMain: z.literal(true, 'Escolha outro veículo como principal.').optional(),
      fixedCosts: fixedCostsSchema.nullable().optional(),
      archived,
    },
    'Dados inválidos.',
  )
  .refine(hasChange, 'Informe o que mudar.');

const partFields = {
  name,
  productId: z.uuid('Escolha o produto.').toLowerCase().nullable(),
  quantity: quantitySchema('Informe quantos o veículo usa ao mesmo tempo, maior que zero.'),
  unitCost: positiveOrZeroMoneySchema('Informe quanto custa cada um, em reais.'),
  lifespanKm: kilometers('Informe quantos km dura, sem casas decimais.', 1),
};

export const newPartSchema: z.ZodType<NewPart> = z.object(
  {
    ...partFields,
    id,
    productId: partFields.productId.default(null),
    installedAtKm: installedAtKm.optional(),
  },
  'Dados inválidos.',
);

export const partChangeSchema: z.ZodType<PartChange> = z
  .object(
    {
      ...z.object(partFields).partial().shape,
      installedAtKm: installedAtKm.optional(),
      archived,
    },
    'Dados inválidos.',
  )
  .refine(hasChange, 'Informe o que mudar.');

const DATE_MESSAGE = 'Informe a data, até hoje.';
const logFields = {
  id,
  odometer,
  date: z.iso
    .date(DATE_MESSAGE)
    .refine((date) => date >= '2000-01-01' && date <= todayInBrazil(), DATE_MESSAGE),
};
const expense = newPurchaseSchema.nullable().default(null);

export const newLogSchema: z.ZodType<NewLog> = z.discriminatedUnion(
  'kind',
  [
    z.object({ ...logFields, kind: z.literal('READING') }),
    z
      .object({
        ...logFields,
        kind: z.literal('REFUEL'),
        liters: quantitySchema('Informe quantos litros, maior que zero e com até três casas.'),
        amount: positiveOrZeroMoneySchema('Informe quanto pagou, em reais.').refine(
          (amount) => amount.gt(0),
          'Informe quanto pagou, em reais.',
        ),
        expense,
      })
      .refine(({ amount, expense }) => !expense || expense.amount.equals(amount), {
        message: 'A despesa precisa ter o valor do abastecimento.',
        when: ({ issues }) => issues.length === 0,
      }),
    z.object({
      ...logFields,
      kind: z.literal('REPLACEMENT'),
      partId: z.uuid('Escolha o que foi trocado.').toLowerCase(),
      unitCost: partFields.unitCost.optional(),
      expense,
    }),
  ],
  'Escolha o que registrar.',
);

const ODOMETER = { example: 52_300, description: 'Km do painel' };
const PLATE = { type: String, nullable: true, example: 'ABC1D23' };
const FUEL = { enum: VehicleFuel, enumName: 'VehicleFuel' };
const CONSUMPTION = {
  type: String,
  nullable: true,
  example: '12.5',
  description: 'Km por litro. No gás, por metro cúbico; no elétrico, por kWh',
};
const FUEL_PRICE = {
  type: String,
  nullable: true,
  example: '6.199',
  description: 'Do litro, com até três casas. Vale até o primeiro abastecimento',
};

export class NewVehicleRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ ...PLATE, required: false })
  plate?: string | null;

  @ApiProperty(FUEL)
  fuel!: VehicleFuel;

  @ApiProperty({ ...CONSUMPTION, required: false })
  consumption?: string | null;

  @ApiProperty({ ...FUEL_PRICE, required: false })
  fuelPrice?: string | null;

  @ApiProperty(ODOMETER)
  odometer!: number;
}

const YEARLY = { type: String, nullable: true, example: '2400.00', description: 'Por ano' };

class FixedCostsRequest {
  @ApiProperty({ ...YEARLY, required: false })
  insurance?: string | null;

  @ApiProperty({ ...YEARLY, required: false, description: 'IPVA por ano' })
  vehicleTax?: string | null;

  @ApiProperty({ ...YEARLY, required: false })
  licensing?: string | null;

  @ApiProperty({ ...YEARLY, required: false, description: 'Outros gastos por ano' })
  otherYearly?: string | null;

  @ApiProperty({ ...YEARLY, required: false, description: 'Vem com a venda e os anos de uso' })
  purchasePrice?: string | null;

  @ApiProperty({ ...YEARLY, required: false, description: 'Por quanto espera vender' })
  resalePrice?: string | null;

  @ApiProperty({ type: Number, nullable: true, required: false, example: 5 })
  yearsOfUse?: number | null;

  @ApiProperty({ example: 20_000, description: 'Estimativa, até haver três meses anotados' })
  yearlyKm!: number;
}

export class VehicleChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ ...PLATE, required: false })
  plate?: string | null;

  @ApiProperty({ ...FUEL, required: false })
  fuel?: VehicleFuel;

  @ApiProperty({ ...CONSUMPTION, required: false })
  consumption?: string | null;

  @ApiProperty({ ...FUEL_PRICE, required: false })
  fuelPrice?: string | null;

  @ApiProperty({ enum: [true], required: false, description: 'O anterior deixa de ser' })
  isMain?: true;

  @ApiProperty({
    type: FixedCostsRequest,
    nullable: true,
    required: false,
    description: 'Substitui todos de uma vez. Nulo os tira do custo por km',
  })
  fixedCosts?: FixedCostsRequest | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

const LIFESPAN = { example: 50_000, description: 'Quantos km dura' };
const INSTALLED = { example: 48_000, description: 'Km da última troca' };
const PART_QUANTITY = { ...QUANTITY_API, example: '4', description: 'Em uso ao mesmo tempo' };
const PART_COST = { example: '400.00', description: 'De cada um' };
const PRODUCT_ID = {
  type: String,
  format: 'uuid',
  nullable: true,
  description: 'Produto que a troca tira do estoque',
};

export class PartChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ ...PRODUCT_ID, required: false })
  productId?: string | null;

  @ApiProperty({ ...PART_QUANTITY, required: false })
  quantity?: string;

  @ApiProperty({ ...PART_COST, required: false })
  unitCost?: string;

  @ApiProperty({ ...LIFESPAN, required: false })
  lifespanKm?: number;

  @ApiProperty({ ...INSTALLED, required: false })
  installedAtKm?: number;

  @ApiProperty({ required: false, description: 'O item sai do veículo e do custo por km' })
  archived?: boolean;
}

export class NewPartRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ ...PRODUCT_ID, required: false })
  productId?: string | null;

  @ApiProperty(PART_QUANTITY)
  quantity!: string;

  @ApiProperty(PART_COST)
  unitCost!: string;

  @ApiProperty(LIFESPAN)
  lifespanKm!: number;

  @ApiProperty({ ...INSTALLED, required: false })
  installedAtKm?: number;
}

export class NewLogRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia' })
  id!: string;

  @ApiProperty({ enum: VehicleLogKind, enumName: 'VehicleLogKind' })
  kind!: VehicleLogKind;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty(ODOMETER)
  odometer!: number;

  @ApiProperty({ ...QUANTITY_API, required: false, description: 'Só no abastecimento' })
  liters?: string;

  @ApiProperty({ example: '250.00', required: false, description: 'Só no abastecimento' })
  amount?: string;

  @ApiProperty({ format: 'uuid', required: false, description: 'Só na troca' })
  partId?: string;

  @ApiProperty({ ...PART_COST, required: false, description: 'Só na troca, se mudou' })
  unitCost?: string;

  @ApiProperty({
    type: PurchaseRequest,
    nullable: true,
    required: false,
    description: 'Despesa a registrar no Financeiro',
  })
  expense?: PurchaseRequest | null;
}

const PER_KM = {
  type: String,
  nullable: true,
  example: '0.672',
  description: 'Em reais, com até seis casas decimais',
};

class LastReading {
  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty(ODOMETER)
  odometer!: number;
}

class FuelUseResponse {
  @ApiProperty(CONSUMPTION)
  consumption!: string | null;

  @ApiProperty({ ...PER_KM, example: '6.25' })
  price!: string | null;

  @ApiProperty(PER_KM)
  costPerKm!: string | null;

  @ApiProperty({ description: 'Se veio dos abastecimentos, e não do cadastro' })
  isMeasured!: boolean;
}

class PartProduct {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ProductUnit, enumName: 'ProductUnit' })
  unit!: ProductUnit;
}

class VehiclePartResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: PartProduct, nullable: true })
  product!: PartProduct | null;

  @ApiProperty(PART_QUANTITY)
  quantity!: string;

  @ApiProperty(PART_COST)
  unitCost!: string;

  @ApiProperty(LIFESPAN)
  lifespanKm!: number;

  @ApiProperty(INSTALLED)
  installedAtKm!: number;

  @ApiProperty({ description: 'Se o km da última troca veio de uma troca registrada' })
  replaced!: boolean;

  @ApiProperty({ ...PER_KM, nullable: false, example: '0.032' })
  costPerKm!: string;

  @ApiProperty({ example: 45_700, description: 'Negativo se já passou da hora' })
  remainingKm!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'No ritmo atual' })
  daysLeft!: number | null;

  @ApiProperty({ enum: ['OK', 'SOON', 'DUE'] })
  status!: PartStatus;
}

class FixedCostsResponse {
  @ApiProperty(YEARLY)
  insurance!: string | null;

  @ApiProperty({ ...YEARLY, description: 'IPVA por ano' })
  vehicleTax!: string | null;

  @ApiProperty(YEARLY)
  licensing!: string | null;

  @ApiProperty({ ...YEARLY, description: 'Outros gastos por ano' })
  otherYearly!: string | null;

  @ApiProperty({ ...YEARLY, description: 'Quanto pagou no veículo' })
  purchasePrice!: string | null;

  @ApiProperty({ ...YEARLY, description: 'Por quanto espera vender' })
  resalePrice!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 5 })
  yearsOfUse!: number | null;

  @ApiProperty({ example: 20_000, description: 'O que a pessoa informou' })
  yearlyKm!: number;

  @ApiProperty({ ...YEARLY, description: 'Compra menos venda, dividido pelos anos de uso' })
  yearlyDepreciation!: string | null;

  @ApiProperty({ example: '6000.00', description: 'Tudo somado' })
  perYear!: string;

  @ApiProperty({ example: 20_000, description: 'Km por ano em uso na conta' })
  kilometers!: number;

  @ApiProperty({ description: 'Se os km vieram dos registros, e não do que foi informado' })
  isMeasured!: boolean;

  @ApiProperty({ ...PER_KM, nullable: false, example: '0.3' })
  costPerKm!: string;
}

export class VehicleResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty(PLATE)
  plate!: string | null;

  @ApiProperty(FUEL)
  fuel!: VehicleFuel;

  @ApiProperty(CONSUMPTION)
  consumption!: string | null;

  @ApiProperty(FUEL_PRICE)
  fuelPrice!: string | null;

  @ApiProperty({ description: 'Já vem escolhido nas viagens. Só um em cada empresa' })
  isMain!: boolean;

  @ApiProperty()
  archived!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ ...ODOMETER, description: 'Último km anotado mais as viagens vendidas depois' })
  odometer!: number;

  @ApiProperty({ type: LastReading })
  lastReading!: LastReading;

  @ApiProperty({ format: 'date', description: 'Desde quando se conta o que rodou' })
  since!: string;

  @ApiProperty({ description: 'Quanto rodou desde então' })
  kilometers!: number;

  @ApiProperty({ description: 'Quanto disso foi em viagens vendidas' })
  soldKilometers!: number;

  @ApiProperty({ type: FuelUseResponse })
  fuelUse!: FuelUseResponse;

  @ApiProperty({ type: [VehiclePartResponse] })
  parts!: VehiclePartResponse[];

  @ApiProperty({ type: FixedCostsResponse, nullable: true, description: 'Rodando ou não' })
  fixedCosts!: FixedCostsResponse | null;

  @ApiProperty({ ...PER_KM, description: 'Combustível e desgaste. Nulo se falta o combustível' })
  variableCostPerKm!: string | null;

  @ApiProperty({ ...PER_KM, description: 'Variável mais fixo. Nulo se falta o combustível' })
  costPerKm!: string | null;
}

class LogPart {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class LogExpense {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se já paga' })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se a pagar' })
  titleId!: string | null;
}

export class VehicleLogResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: VehicleLogKind, enumName: 'VehicleLogKind' })
  kind!: VehicleLogKind;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty(ODOMETER)
  odometer!: number;

  @ApiProperty({ type: String, nullable: true })
  liters!: string | null;

  @ApiProperty({ type: String, nullable: true })
  amount!: string | null;

  @ApiProperty({ type: LogPart, nullable: true })
  part!: LogPart | null;

  @ApiProperty({ type: LogExpense, nullable: true })
  expense!: LogExpense | null;
}
