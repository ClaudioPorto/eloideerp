import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { FinancialCategoryKind } from '../../../generated/prisma/enums.ts';

export const searchTextSchema = z
  .string('Diga o que procurar.')
  .trim()
  .min(2, 'Digite pelo menos duas letras.')
  .max(100, 'Digite no máximo 100 letras.');

export class FoundResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['ENTRY', 'TITLE'], description: 'Já pago ou recebido, ou com vencimento' })
  type!: 'ENTRY' | 'TITLE';

  @ApiProperty({ enum: FinancialCategoryKind })
  kind!: FinancialCategoryKind;

  @ApiProperty()
  description!: string;

  @ApiProperty({ example: '1234.56' })
  amount!: string;

  @ApiProperty({ example: '2026-12-26', description: 'Do pagamento ou do vencimento' })
  date!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Cliente ou fornecedor' })
  contact!: string | null;

  @ApiProperty({ description: 'Estornado ou cancelado' })
  cancelled!: boolean;
}
