import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { MeiObligation } from '../../../generated/prisma/enums.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { OBLIGATION_STATUSES, type ObligationStatus } from './obligations.service.ts';

const INVALID_DATE = 'Informe o dia do pagamento ou da entrega, até hoje.';

export const obligationSchema: z.ZodType<MeiObligation> = z.enum(
  MeiObligation,
  'Obrigação inválida.',
);

export const periodSchema: z.ZodType<string> = z
  .string('Período inválido.')
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-01$/, 'Informe o primeiro dia do período, como 2026-12-01.');

export const markSchema: z.ZodType<{ doneOn: string | null }> = z.object(
  {
    doneOn: z.iso
      .date(INVALID_DATE)
      .refine((date) => date >= '2000-01-01' && date <= todayInBrazil(), INVALID_DATE)
      .nullable(),
  },
  'Dados inválidos.',
);

export class MarkRequest {
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Dia em que foi paga ou entregue. Nulo desfaz o registro',
  })
  doneOn!: string | null;
}

export class ObligationResponse {
  @ApiProperty({ enum: MeiObligation })
  obligation!: MeiObligation;

  @ApiProperty({ format: 'date', description: 'Primeiro dia do mês (DAS) ou do ano (DASN-Simei)' })
  period!: string;

  @ApiProperty({ format: 'date', description: 'Não considera feriados nem prorrogações' })
  dueDate!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  doneOn!: string | null;

  @ApiProperty({ enum: OBLIGATION_STATUSES })
  status!: ObligationStatus;

  @ApiProperty()
  sourceName!: string;

  @ApiProperty({ format: 'uri' })
  sourceUrl!: string;
}
