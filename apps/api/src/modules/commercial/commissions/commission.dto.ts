import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { newPurchaseSchema, PurchaseRequest } from '../../financial/index.ts';
import type { NewCommissionPayment } from './commissions.service.ts';

const MAX_SERVICES = 1000;
const SERVICES_MESSAGE = `Escolha de 1 a ${MAX_SERVICES} serviços, sem repetir.`;

export const newCommissionPaymentSchema: z.ZodType<NewCommissionPayment> = z.object(
  {
    id: z.uuid('Identificador inválido.'),
    appointmentIds: z
      .array(z.uuid(SERVICES_MESSAGE).toLowerCase(), SERVICES_MESSAGE)
      .min(1, SERVICES_MESSAGE)
      .max(MAX_SERVICES, SERVICES_MESSAGE)
      .refine((ids) => new Set(ids).size === ids.length, SERVICES_MESSAGE),
    expense: newPurchaseSchema,
  },
  'Dados inválidos.',
);

/** O `id` é gerado por quem envia: repetir o pedido com o mesmo `id` não paga duas vezes. */
export class NewCommissionPaymentRequest {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: [String], format: 'uuid', description: 'Agendamentos concluídos' })
  appointmentIds!: string[];

  @ApiProperty({ type: PurchaseRequest, description: '`amount` é a soma das comissões' })
  expense!: PurchaseRequest;
}

class CommissionExpense {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se já foi paga' })
  entryId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Se é a pagar' })
  titleId!: string | null;
}

export class CommissionPaymentResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Quantos serviços o pagamento incluiu' })
  services!: number;

  @ApiProperty({ example: '320.00' })
  amount!: string;

  @ApiProperty({ type: CommissionExpense })
  expense!: CommissionExpense;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ description: 'Desfeito: os serviços voltaram a esperar pagamento' })
  cancelled!: boolean;
}

class CommissionContact {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class PendingCommission {
  @ApiProperty({ format: 'uuid', description: 'O do agendamento' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ format: 'date' })
  date!: string;

  @ApiProperty({ type: CommissionContact, nullable: true })
  contact!: CommissionContact | null;

  @ApiProperty({ example: '80.00', description: 'Valor do serviço' })
  amount!: string;

  @ApiProperty({ example: '40', description: 'Percentual de quando o serviço foi concluído' })
  rate!: string;

  @ApiProperty({ example: '32.00' })
  commission!: string;
}

export class CommissionsResponse {
  @ApiProperty({ type: [PendingCommission], description: 'Do mais antigo para o mais novo' })
  pending!: PendingCommission[];

  @ApiProperty({ example: '320.00', description: 'Soma das comissões que falta pagar' })
  total!: string;

  @ApiProperty({ description: 'Serviços concluídos sem valor: ficam fora da soma' })
  withoutAmount!: number;

  @ApiProperty({ type: [CommissionPaymentResponse], description: 'Os últimos, com os desfeitos' })
  payments!: CommissionPaymentResponse[];
}
