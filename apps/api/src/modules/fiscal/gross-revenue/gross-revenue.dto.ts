import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { RevenueActivity } from '../../../generated/prisma/enums.ts';
import type { Classification } from './gross-revenue.service.ts';

const INVALID_YEAR = 'Informe o ano com quatro dígitos, entre 2000 e 2099.';

export const yearQuerySchema: z.ZodType<number> = z
  .string(INVALID_YEAR)
  .regex(/^20\d{2}$/, INVALID_YEAR)
  .transform(Number);

export const classificationSchema: z.ZodType<Classification> = z.object(
  {
    fromYear: z.int(INVALID_YEAR).min(2000, INVALID_YEAR).max(2099, INVALID_YEAR),
    activity: z.enum(RevenueActivity, 'Escolha como a categoria conta na receita bruta.'),
  },
  'Dados inválidos.',
);

export class ClassificationRequest {
  @ApiProperty({ example: 2026, description: 'Vale deste ano em diante' })
  fromYear!: number;

  @ApiProperty({ enum: RevenueActivity })
  activity!: RevenueActivity;
}

class RevenueAmountsResponse {
  @ApiProperty({ example: '1000.00' })
  commerce!: string;

  @ApiProperty({ example: '0.00' })
  industry!: string;

  @ApiProperty({ example: '250.00' })
  service!: string;

  @ApiProperty({ example: '1250.00', description: 'Comércio, indústria e serviços' })
  total!: string;

  @ApiProperty({
    example: '90.00',
    description: 'Receita de categorias sem classificação, fora do total',
  })
  pending!: string;
}

class MonthRevenueResponse extends RevenueAmountsResponse {
  @ApiProperty({ example: '2026-12' })
  month!: string;
}

class RevenueCategoryResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  archived!: boolean;

  @ApiProperty({ enum: RevenueActivity, nullable: true, type: String })
  activity!: RevenueActivity | null;

  @ApiProperty({ example: '1250.00', description: 'Receita da categoria no ano' })
  amount!: string;
}

export class GrossRevenueResponse extends RevenueAmountsResponse {
  @ApiProperty({ type: [MonthRevenueResponse], description: 'Os doze meses do ano' })
  months!: MonthRevenueResponse[];

  @ApiProperty({
    type: [RevenueCategoryResponse],
    description: 'Categorias de receita ativas e as arquivadas com receita no ano',
  })
  categories!: RevenueCategoryResponse[];
}
