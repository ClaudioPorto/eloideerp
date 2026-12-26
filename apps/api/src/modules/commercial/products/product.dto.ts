import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ProductKind } from '../../../generated/prisma/enums.ts';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import { moneySchema } from '../../../shared/money/money.ts';
import type { ProductChange, ProductCreation } from './products.service.ts';

/** O mesmo limite da descrição de um item do orçamento, que recebe o nome. */
const MAX_NAME = 140;
const PRICE_MESSAGE = 'Informe o preço em reais, com até duas casas decimais, ou deixe em branco.';

const kind = z.enum(ProductKind, 'Escolha entre produto e serviço.');
const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const price = moneySchema(PRICE_MESSAGE)
  .refine((amount) => amount.gte(0), PRICE_MESSAGE)
  .nullable();

export const newProductSchema: z.ZodType<ProductCreation> = z.object(
  {
    id: z.uuid('Identificador inválido.').optional(),
    kind,
    name,
    price: price.default(null),
  },
  'Dados inválidos.',
);

export const productChangeSchema: z.ZodType<ProductChange> = z
  .object(
    {
      kind: kind.optional(),
      name: name.optional(),
      price: price.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

const KIND = { enum: ProductKind, enumName: 'ProductKind' };
const PRICE = {
  type: String,
  nullable: true,
  example: '45.90',
  description: 'Texto, com ponto e até duas casas decimais. Nulo se muda a cada venda',
};

export class NewProductRequest {
  @ApiProperty({
    format: 'uuid',
    required: false,
    description: 'Gerado por quem envia: repetir o pedido com o mesmo `id` não duplica',
  })
  id?: string;

  @ApiProperty(KIND)
  kind!: ProductKind;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;
}

/** Só muda o que vier. Preço nulo apaga o que havia. */
export class ProductChangeRequest {
  @ApiProperty({ ...KIND, required: false })
  kind?: ProductKind;

  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty({ ...PRICE, required: false })
  price?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

export class ProductResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty(KIND)
  kind!: ProductKind;

  @ApiProperty()
  name!: string;

  @ApiProperty(PRICE)
  price!: string | null;

  @ApiProperty()
  archived!: boolean;
}
