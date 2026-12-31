import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ReserveKind } from '../../../generated/prisma/enums.ts';
import { positiveOrZeroMoneySchema } from '../../../shared/money/money.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { OwnerRequest, ownerSchema } from '../../financial/index.ts';
import type { OwnerPayData, ReserveUse } from './owner-pay.service.ts';

const DAYS_MESSAGE = 'Informe quantos dias trabalha por mês, de 1 a 31.';
const PAY_DAY_MESSAGE = 'Informe o dia do pagamento, de 1 a 28.';
const AMOUNT_MESSAGE = 'Informe um valor maior que zero, em reais.';
const DATE_MESSAGE = 'Informe a data, até hoje.';

/** O salário do dono e os dias de trabalho, que valem para a empresa toda. */
export const salaryFields = {
  monthlyIncome: positiveOrZeroMoneySchema('Informe quanto quer ganhar por mês, em reais.'),
  daysPerMonth: z.int(DAYS_MESSAGE).min(1, DAYS_MESSAGE).max(31, DAYS_MESSAGE),
};

export const ownerPaySchema: z.ZodType<OwnerPayData> = z.object(
  {
    ...salaryFields,
    payDay: z.int(PAY_DAY_MESSAGE).min(1, PAY_DAY_MESSAGE).max(28, PAY_DAY_MESSAGE),
    owner: ownerSchema,
  },
  'Dados inválidos.',
);

export const reserveUseSchema: z.ZodType<ReserveUse> = z.object(
  {
    id: z.uuid('Identificador inválido.').toLowerCase(),
    kind: z.enum(ReserveKind, 'Encargo inválido.'),
    amount: positiveOrZeroMoneySchema(AMOUNT_MESSAGE).refine(
      (value) => value.gt(0),
      AMOUNT_MESSAGE,
    ),
    date: z.iso.date(DATE_MESSAGE).refine((date) => date <= todayInBrazil(), DATE_MESSAGE),
    accountId: z.uuid('Conta inválida.').nullable(),
  },
  'Dados inválidos.',
);

const MONEY = { example: '272.73', description: 'Para separar em cada mês' };

export class SalaryChargesResponse {
  @ApiProperty(MONEY)
  thirteenth!: string;

  @ApiProperty({ ...MONEY, description: 'O mês parado e mais um terço, por mês' })
  vacation!: string;

  @ApiProperty({ type: String, nullable: true, example: '92.15', description: 'Nulo fora do MEI' })
  das!: string | null;

  @ApiProperty({ ...MONEY, description: 'Só os encargos, sem o salário' })
  total!: string;
}

export class SalaryResponse extends SalaryChargesResponse {
  @ApiProperty({ example: '3000.00', description: 'Do cadastro da empresa' })
  salary!: string;
}

export class GoalChargesResponse extends SalaryChargesResponse {
  @ApiProperty({ description: 'Se o DAS já é uma conta fixa: aí, ele não entra de novo na meta' })
  isDasInBills!: boolean;
}

const KIND = { enum: ReserveKind, enumName: 'ReserveKind' };

export class OwnerPayRequest {
  @ApiProperty({ example: '3000.00', description: 'Salário do dono, além das contas' })
  monthlyIncome!: string;

  @ApiProperty({ minimum: 1, maximum: 31 })
  daysPerMonth!: number;

  @ApiProperty({ minimum: 1, maximum: 28, description: 'Dia do mês em que o dono recebe' })
  payDay!: number;

  @ApiProperty({ type: OwnerRequest })
  owner!: OwnerRequest;
}

export class ReserveUseRequest {
  @ApiProperty({ format: 'uuid', description: 'Gerado por quem envia. É também o da despesa' })
  id!: string;

  @ApiProperty(KIND)
  kind!: ReserveKind;

  @ApiProperty({ example: '92.15' })
  amount!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Conta de onde o pagamento saiu. Nulo só devolve o valor ao dinheiro disponível',
  })
  accountId!: string | null;
}

class OwnerResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'CPF' })
  document!: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Motorista' })
  specialty!: string | null;
}

class SalaryTitleResponse {
  @ApiProperty({ format: 'uuid', description: 'Conta fixa que cria o valor a pagar de cada mês' })
  id!: string;

  @ApiProperty({ format: 'date', description: 'Primeiro pagamento ainda sem valor a pagar' })
  nextDate!: string;
}

class NextReserveResponse {
  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ example: '728.52' })
  amount!: string;
}

class ReserveResponse {
  @ApiProperty(KIND)
  kind!: ReserveKind;

  @ApiProperty({ example: '272.73' })
  amount!: string;
}

class ReserveMovementResponse extends ReserveResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '-92.15', description: 'Negativo quando saiu da reserva' })
  declare amount: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Despesa paga' })
  entryId!: string | null;

  @ApiProperty({ description: 'A despesa foi estornada, e o valor voltou para a reserva' })
  undone!: boolean;
}

export class OwnerPayResponse {
  @ApiProperty({ description: 'Só o dono de um MEI entra como colaborador' })
  isMei!: boolean;

  @ApiProperty({ type: OwnerResponse, nullable: true })
  owner!: OwnerResponse | null;

  @ApiProperty({ type: String, nullable: true, example: '3000.00' })
  salary!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  daysPerMonth!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  payDay!: number | null;

  @ApiProperty({ type: GoalChargesResponse, nullable: true })
  charges!: GoalChargesResponse | null;

  @ApiProperty({ type: SalaryTitleResponse, nullable: true })
  salaryTitle!: SalaryTitleResponse | null;

  @ApiProperty({ type: NextReserveResponse, nullable: true })
  nextReserve!: NextReserveResponse | null;

  @ApiProperty({ type: [ReserveResponse] })
  reserves!: ReserveResponse[];

  @ApiProperty({ example: '728.52', description: 'Quanto do saldo das contas não está disponível' })
  reserved!: string;

  @ApiProperty({ type: [ReserveMovementResponse], description: 'Os 50 mais recentes' })
  movements!: ReserveMovementResponse[];
}
