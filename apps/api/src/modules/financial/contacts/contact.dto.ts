import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { lineSchema } from '../../../shared/http/line-schema.ts';
import type { ContactChange, ContactCreation } from './contacts.service.ts';
import { parseDocument } from './document.ts';

const MAX_NAME = 120;
const MAX_EMAIL = 254;

/** Texto que pode ficar vazio. `parse` devolve o que gravar, ou `null` se for inválido. */
const optionalText = (message: string, parse: (value: string) => string | null) =>
  z
    .string(message)
    .trim()
    .nullable()
    .transform((value, context) => {
      if (!value) return null;
      const parsed = parse(value);
      if (parsed === null) context.addIssue({ code: 'custom', message });
      return parsed;
    });

/** Com DDD e sem o código do país. */
function parsePhone(value: string): string | null {
  const digits = value.replace(/^\+55|[\s().-]/g, '');
  return /^\d{10,11}$/.test(digits) ? digits : null;
}

function parseEmail(value: string): string | null {
  return value.length <= MAX_EMAIL && z.email().safeParse(value).success ? value : null;
}

const name = lineSchema(MAX_NAME, `Informe o nome, com até ${MAX_NAME} caracteres.`);
const document = optionalText('CPF ou CNPJ inválido. Confira os caracteres.', parseDocument);
const email = optionalText('E-mail inválido.', parseEmail);
const phone = optionalText('Telefone inválido. Informe com o DDD.', parsePhone);

export const newContactSchema: z.ZodType<ContactCreation> = z.object(
  {
    id: z.uuid('Identificador inválido.').optional(),
    name,
    document: document.default(null),
    email: email.default(null),
    phone: phone.default(null),
  },
  'Dados inválidos.',
);

export const contactChangeSchema: z.ZodType<ContactChange> = z
  .object(
    {
      name: name.optional(),
      document: document.optional(),
      email: email.optional(),
      phone: phone.optional(),
      archived: z.boolean('Informe se está arquivado.').optional(),
    },
    'Dados inválidos.',
  )
  .refine(
    (change) => Object.values(change).some((value) => value !== undefined),
    'Informe o que mudar.',
  );

const DOCUMENT = {
  type: String,
  nullable: true,
  required: false,
  example: '52998224725',
  description: 'CPF ou CNPJ, com ou sem pontuação. O CNPJ pode ter letras',
};
const EMAIL = { type: String, nullable: true, required: false, maxLength: MAX_EMAIL };
const PHONE = {
  type: String,
  nullable: true,
  required: false,
  example: '11987654321',
  description: 'Com DDD',
};

export class NewContactRequest {
  @ApiProperty({
    format: 'uuid',
    required: false,
    description: 'Gerado por quem envia: repetir o pedido com o mesmo `id` não duplica',
  })
  id?: string;

  @ApiProperty({ maxLength: MAX_NAME })
  name!: string;

  @ApiProperty(DOCUMENT)
  document?: string | null;

  @ApiProperty(EMAIL)
  email?: string | null;

  @ApiProperty(PHONE)
  phone?: string | null;
}

/** Só muda o que vier. Texto vazio ou nulo apaga o documento, o e-mail ou o telefone. */
export class ContactChangeRequest {
  @ApiProperty({ maxLength: MAX_NAME, required: false })
  name?: string;

  @ApiProperty(DOCUMENT)
  document?: string | null;

  @ApiProperty(EMAIL)
  email?: string | null;

  @ApiProperty(PHONE)
  phone?: string | null;

  @ApiProperty({ required: false, description: 'Falso reativa' })
  archived?: boolean;
}

export class ContactResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'CPF ou CNPJ, sem pontuação' })
  document!: string | null;

  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Só números, com DDD' })
  phone!: string | null;

  @ApiProperty()
  archived!: boolean;
}
