import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { MeiObligation } from '../../../generated/prisma/enums.ts';
import { todayInBrazil } from '../../../shared/time/civil-date.ts';
import { obligationKey } from './obligation.ts';
import {
  OBLIGATION_STATUSES,
  type ObligationMark,
  type ObligationStatus,
} from './obligations.service.ts';

const INVALID_DATE = 'Informe o dia do pagamento ou da entrega, até hoje.';

export const obligationSchema: z.ZodType<MeiObligation> = z.enum(
  MeiObligation,
  'Obrigação inválida.',
);

export const periodSchema: z.ZodType<string> = z
  .string('Período inválido.')
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-01$/, 'Informe o primeiro dia do período, como 2026-12-01.');

const doneOnSchema = z.iso
  .date(INVALID_DATE)
  .refine((date) => date >= '2000-01-01' && date <= todayInBrazil(), INVALID_DATE)
  .nullable();

export const markSchema: z.ZodType<{ doneOn: string | null }> = z.object(
  { doneOn: doneOnSchema },
  'Dados inválidos.',
);

const ITEMS_MESSAGE = 'Escolha de 1 a 500 obrigações, sem repetir.';

export const markManySchema: z.ZodType<{ items: ObligationMark[] }> = z.object(
  {
    items: z
      .array(
        z.object(
          { obligation: obligationSchema, period: periodSchema, doneOn: doneOnSchema },
          'Dados inválidos.',
        ),
        ITEMS_MESSAGE,
      )
      .min(1, ITEMS_MESSAGE)
      .max(500, ITEMS_MESSAGE)
      .refine((items) => new Set(items.map(obligationKey)).size === items.length, ITEMS_MESSAGE),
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

export class ObligationMarkRequest extends MarkRequest {
  @ApiProperty({ enum: MeiObligation })
  obligation!: MeiObligation;

  @ApiProperty({ format: 'date', description: 'Primeiro dia do mês (DAS) ou do ano (DASN-Simei)' })
  period!: string;
}

export class MarkManyRequest {
  @ApiProperty({ type: [ObligationMarkRequest], minItems: 1, maxItems: 500 })
  items!: ObligationMarkRequest[];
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
